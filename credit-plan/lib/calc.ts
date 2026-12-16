import { addMonths, currentMonth, dayOfDate, daysInMonth, dueDate, monthDiff } from "./dates";
import { todayISO } from "./payments";
import type {
  BufferMode,
  Candidate,
  Credit,
  EarlyPayoffScenario,
  MonthRow,
  Order,
  PaymentLine,
  PlanInput,
  Settings,
  SimResult,
  Strategy,
  Warning,
} from "./types";

export const MAX_MONTHS = 120;
const MIN_VIEW_MONTHS = 12;
const WINDOW = 24;
const LOOKAHEAD = 12;

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? n : 0);

export function livingTotal(input: PlanInput): number {
  return input.living.reduce((s, l) => s + Math.max(0, num(l.amount)), 0);
}

export function travelInMonth(input: PlanInput, month: string): number {
  let total = 0;
  for (const t of input.travel) {
    const amount = Math.max(0, num(t.amount));
    if (t.repeat === "monthly") {
      if (monthDiff(t.month, month) >= 0) total += amount;
    } else if (t.month === month) {
      total += amount;
    }
  }
  return total;
}

export function planStartDate(settings: Settings): string {
  const sm = settings.startMonth || currentMonth();
  if (settings.startDate && settings.startDate.slice(0, 7) === sm) return settings.startDate;
  if (!settings.startDate && sm <= currentMonth()) return todayISO();
  if (sm === currentMonth()) return todayISO();
  return `${sm}-01`;
}

export interface IncomeOccurrence {
  id: string;
  name: string;
  amount: number;
  date: string;
}

export function incomeOccurrences(input: PlanInput, month: string): IncomeOccurrence[] {
  const out: IncomeOccurrence[] = [];
  for (const i of input.incomes ?? []) {
    const amount = Math.max(0, num(i.amount));
    if (amount <= 0) continue;
    const base = i.date ?? `${i.month}-28`;
    const day = dayOfDate(base);
    const active = i.repeat === "monthly" ? monthDiff(i.month, month) >= 0 : i.month === month;
    if (active) out.push({ id: i.id, name: i.name, amount, date: dueDate(month, day) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function incomeInMonth(input: PlanInput, month: string, fromDate?: string): number {
  return incomeOccurrences(input, month)
    .filter((o) => !fromDate || o.date >= fromDate)
    .reduce((s, o) => s + o.amount, 0);
}

export function recurringIncome(input: PlanInput): number {
  return (input.incomes ?? []).reduce((s, i) => s + (i.repeat === "monthly" ? Math.max(0, num(i.amount)) : 0), 0);
}

export function totalDebt(credits: Credit[]): number {
  return credits.reduce((s, c) => s + Math.max(0, num(c.balance)), 0);
}

export function totalMinPayments(credits: Credit[]): number {
  return credits.reduce((s, c) => s + (c.balance > 0 && !c.fullPayoffOnly ? Math.max(0, num(c.minPayment)) : 0), 0);
}

function orderCredits(order: Order, open: Credit[], balances: Record<string, number>): Credit[] {
  const list = [...open];
  switch (order) {
    case "avalanche":
      return list.sort((a, b) => b.apr - a.apr || balances[a.id] - balances[b.id]);
    case "snowball":
      return list.sort((a, b) => balances[a.id] - balances[b.id] || b.apr - a.apr);
    case "cashflow":
      return list.sort(
        (a, b) =>
          b.minPayment / Math.max(1, balances[b.id]) - a.minPayment / Math.max(1, balances[a.id]) ||
          b.apr - a.apr,
      );
    default:
      return list;
  }
}

export function simulate(input: PlanInput, strategy: Strategy): SimResult {
  const { settings } = input;
  const startDay = planStartDate(settings);
  const start = startDay.slice(0, 7);
  const credits = input.credits.filter((c) => num(c.balance) > 0);
  const dueMonthIdx = (c: Credit) => (c.dueDate ? Math.max(0, monthDiff(start, c.dueDate.slice(0, 7))) : 0);
  const payDay = (c: Credit) => (c.dueDate ? Number(c.dueDate.slice(8, 10)) : c.dueDay);
  const balances: Record<string, number> = {};
  const closeIndex: Record<string, number | null> = {};
  for (const c of input.credits) {
    balances[c.id] = Math.max(0, num(c.balance));
    closeIndex[c.id] = num(c.balance) > 0 ? null : 0;
  }

  const living = livingTotal(input);
  const recurringMinAt = (k: number) =>
    credits.reduce((sum, c) => (!c.fullPayoffOnly && dueMonthIdx(c) <= k ? sum + Math.max(0, num(c.minPayment)) : sum), 0);
  const travelCache: number[] = [];
  const incomeCache: number[] = [];
  const travelAt = (t: number) => (travelCache[t] ??= travelInMonth(input, addMonths(start, t)));
  const incomeAt = (t: number) =>
    (incomeCache[t] ??= incomeInMonth(input, addMonths(start, t), t === 0 ? startDay : undefined));
  const firstDayCache: Record<number, number | null> = {};
  const firstIncomeDay = (k: number): number | null => {
    if (k in firstDayCache) return firstDayCache[k];
    const days = incomeOccurrences(input, addMonths(start, k)).map((o) => dayOfDate(o.date));
    return (firstDayCache[k] = days.length ? Math.min(...days) : null);
  };
  const bridgeShare = (c: Credit, k: number) =>
    !c.fullPayoffOnly && dueMonthIdx(c) <= k && payDay(c) < (firstIncomeDay(k) ?? 99) ? Math.max(0, num(c.minPayment)) : 0;
  const bridgeNeed = (k: number) => {
    const cutoff = firstIncomeDay(k) ?? 99;
    const dim = daysInMonth(addMonths(start, k));
    const frac = Math.min(dim, cutoff - 1) / dim;
    return credits.reduce((sum, c) => (balances[c.id] > 0.005 ? sum + bridgeShare(c, k) : sum), 0) + (living + travelAt(k)) * frac;
  };
  let cash = Math.max(0, num(settings.cashOnHand));
  let buffer = Math.max(0, num(settings.bufferNow));
  let sink = 0;
  let bridge = 0;
  const pots: Record<string, number> = {};
  const target = Math.max(0, num(settings.bufferTarget));

  const months: MonthRow[] = [];
  let totalInterest = 0;
  let totalFees = 0;
  let totalPaid = 0;
  let shortfallTotal = 0;
  let shortfallMonths = 0;
  let bufferGap = 0;
  let obligations24 = 0;
  let debtFreeIndex: number | null = credits.length === 0 ? 0 : null;

  for (let t = 0; t < MAX_MONTHS; t++) {
    const debtStart = Object.values(balances).reduce((s, v) => s + v, 0);
    if (debtStart <= 0.005 && t >= MIN_VIEW_MONTHS) break;

    const month = addMonths(start, t);
    const travel = travelAt(t);
    const income = incomeAt(t);
    const payments: PaymentLine[] = [];
    const accrued: Record<string, number> = {};
    let interestTotal = 0;
    let minTotal = 0;
    let potReleased = 0;

    for (const c of credits) {
      const bal = balances[c.id];
      if (bal <= 0.005) continue;
      const interest = r2((bal * Math.max(0, num(c.apr))) / 1200);
      accrued[c.id] = interest;
      const mandatoryClose = Boolean(c.fullPayoffOnly && c.dueDate && t >= dueMonthIdx(c));
      if (mandatoryClose) {
        const owed = bal + interest;
        const gross = owed * (1 + Math.max(0, num(c.prepayFeePct)) / 100);
        const fromReserve = Math.min(pots[c.id] ?? 0, gross);
        pots[c.id] = 0;
        minTotal += gross - fromReserve;
        potReleased += fromReserve;
        interestTotal += interest;
        payments.push({
          creditId: c.id,
          date: (() => {
            const d = c.dueDate && t === dueMonthIdx(c) ? c.dueDate : dueDate(month, payDay(c));
            return t === 0 && d < startDay ? startDay : d;
          })(),
          interest,
          principal: 0,
          minPaid: r2(gross),
          extraPaid: 0,
          fee: r2(gross - owed),
          balanceAfter: 0,
          closed: false,
          fromReserve: r2(fromReserve),
          mandatoryClose: true,
        });
        continue;
      }
      const passed = t === 0 && dueDate(month, payDay(c)) < startDay;
      const due = c.fullPayoffOnly || t < dueMonthIdx(c) || passed ? 0 : Math.min(Math.max(0, num(c.minPayment)), bal + interest);
      minTotal += due;
      interestTotal += interest;
      payments.push({
        creditId: c.id,
        date: dueDate(month, payDay(c)),
        interest,
        principal: 0,
        minPaid: r2(due),
        extraPaid: 0,
        fee: 0,
        balanceAfter: bal + interest - due,
        closed: false,
      });
    }

    const inflow = income + (t === 0 ? cash : 0);
    const available = inflow - living - travel - minTotal;
    let shortfall = 0;
    let surplus = 0;
    if (available < 0) {
      const need = -available;
      const fromSink = Math.min(sink, need);
      sink -= fromSink;
      const fromBridge = Math.min(bridge, need - fromSink);
      bridge -= fromBridge;
      const fromBuffer = Math.min(buffer, need - fromSink - fromBridge);
      buffer -= fromBuffer;
      shortfall = r2(need - fromSink - fromBridge - fromBuffer);
    } else {
      surplus = available;
    }

    const potAdds: Record<string, number> = {};
    let toPot = 0;
    for (const c of credits) {
      if (!c.fullPayoffOnly || !c.dueDate || surplus <= 0) continue;
      const open = balances[c.id] + (accrued[c.id] ?? 0);
      if (open <= 0.005) continue;
      if (t >= dueMonthIdx(c)) continue;
      const left = dueMonthIdx(c) - t;
      const feeRate = Math.max(0, num(c.prepayFeePct)) / 100;
      const growth = Math.pow(1 + Math.max(0, num(c.apr)) / 1200, left - 1);
      const need = Math.max(0, open * (1 + feeRate) * growth - (pots[c.id] ?? 0));
      const add = Math.min(surplus, need / left);
      if (add <= 0) continue;
      surplus -= add;
      pots[c.id] = (pots[c.id] ?? 0) + add;
      potAdds[c.id] = (potAdds[c.id] ?? 0) + add;
      toPot += add;
    }

    let toSink = 0;
    if (strategy.order !== "minimum") {
      const bridgeTarget = Math.ceil(bridgeNeed(t + 1));
      if (bridge > bridgeTarget) {
        surplus += bridge - bridgeTarget;
        bridge = bridgeTarget;
      } else if (surplus > 0 && bridge < bridgeTarget) {
        const add = Math.min(surplus, bridgeTarget - bridge);
        surplus -= add;
        bridge += add;
        toSink += add;
      }
      let run = 0;
      let worst = 0;
      for (let j = 1; j <= LOOKAHEAD; j++) {
        run += incomeAt(t + j) - living - travelAt(t + j) - recurringMinAt(t + j);
        worst = Math.min(worst, run);
      }
      const sinkTarget = Math.ceil(-worst);
      if (sink > sinkTarget) {
        surplus += sink - sinkTarget;
        sink = sinkTarget;
      } else if (surplus > 0 && sink < sinkTarget) {
        const add = Math.min(surplus, sinkTarget - sink);
        toSink += add;
        surplus -= add;
        sink += add;
      }
    }

    let toBuffer = 0;
    if (surplus > 0 && strategy.order !== "minimum") {
      const gap = Math.max(0, target - buffer);
      if (strategy.bufferMode === "first") toBuffer = Math.min(surplus, gap);
      else if (strategy.bufferMode === "half") toBuffer = Math.min(surplus * 0.5, gap);
    }
    let extraBudget = Math.floor(surplus - toBuffer);

    const openNow = credits.filter((c) => balances[c.id] + (accrued[c.id] ?? 0) > 0.005);
    const afterMin: Record<string, number> = {};
    for (const p of payments) afterMin[p.creditId] = Math.max(0, p.balanceAfter);
    const candidates = strategy.order === "minimum" ? openNow.filter((c) => c.fullPayoffOnly) : openNow;
    const ordered = orderCredits(strategy.order === "minimum" ? "avalanche" : strategy.order, candidates, afterMin);
    let extraTotal = 0;
    if (strategy.order === "cashflow" && extraBudget >= 1) {
      const opts = ordered
        .filter((c) => !c.fullPayoffOnly)
        .map((c) => {
          const p = payments.find((x) => x.creditId === c.id)!;
          const remaining = Math.max(0, p.balanceAfter);
          const gross = remaining * (1 + Math.max(0, num(c.prepayFeePct)) / 100);
          const save = bridgeShare(c, t + 1);
          return { c, p, remaining, gross, eff: gross - save, value: Math.max(0, num(c.minPayment)) };
        })
        .filter((o) => o.remaining > 0.005)
        .sort((a, b) => b.value / Math.max(1, b.eff) - a.value / Math.max(1, a.eff))
        .slice(0, 14);
      let bestMask = 0;
      let bestVal = -1;
      let bestCost = Infinity;
      for (let mask = 1; mask < 1 << opts.length; mask++) {
        let eff = 0;
        let val = 0;
        for (let i = 0; i < opts.length; i++) if (mask & (1 << i)) {
          eff += opts[i].eff;
          val += opts[i].value;
        }
        if (eff > extraBudget + 0.005) continue;
        if (val > bestVal + 1e-9 || (Math.abs(val - bestVal) < 1e-9 && eff < bestCost)) {
          bestMask = mask;
          bestVal = val;
          bestCost = eff;
        }
      }
      for (let i = 0; i < opts.length; i++) {
        if (!(bestMask & (1 << i))) continue;
        const o = opts[i];
        o.p.extraPaid = r2(o.gross);
        o.p.fee = r2(o.gross - o.remaining);
        o.p.balanceAfter = 0;
        extraBudget -= o.gross;
        extraTotal += o.gross;
      }
      if (extraBudget < 0) {
        bridge = Math.max(0, bridge + extraBudget);
        extraBudget = 0;
      }
    }
    for (const c of ordered) {
      const p = payments.find((x) => x.creditId === c.id)!;
      const remaining = Math.max(0, p.balanceAfter);
      if (remaining <= 0.005) continue;
      if (strategy.order === "cashflow" && !c.fullPayoffOnly) continue;
      const feeRate = Math.max(0, num(c.prepayFeePct)) / 100;
      const maxGross = remaining * (1 + feeRate);
      if (c.fullPayoffOnly) {
        const pot = pots[c.id] ?? 0;
        if (pot + extraBudget >= maxGross - 1) {
          const fromBudget = Math.max(0, maxGross - pot);
          p.extraPaid = r2(maxGross);
          p.fee = r2(maxGross - remaining);
          p.balanceAfter = 0;
          p.fromReserve = r2(Math.min(pot, maxGross));
          extraBudget -= fromBudget;
          extraTotal += fromBudget;
          potReleased += Math.min(pot, maxGross);
          pots[c.id] = 0;
        } else if (extraBudget >= 1) {
          pots[c.id] = pot + extraBudget;
          potAdds[c.id] = (potAdds[c.id] ?? 0) + extraBudget;
          toPot += extraBudget;
          extraBudget = 0;
        }
        continue;
      }
      if (extraBudget < 1) continue;
      const gross = Math.min(extraBudget, maxGross);
      const principal = gross / (1 + feeRate);
      p.extraPaid = r2(gross);
      p.fee = r2(gross - principal);
      p.balanceAfter = Math.max(0, remaining - principal);
      extraBudget -= gross;
      extraTotal += gross;
    }

    const leftover = Math.max(0, extraBudget) + (surplus - toBuffer - Math.floor(surplus - toBuffer));
    buffer += toBuffer + leftover;

    let fees = 0;
    for (const p of payments) {
      p.principal = r2(p.minPaid + p.extraPaid - p.fee - p.interest);
      balances[p.creditId] = p.balanceAfter < 0.005 ? 0 : r2(p.balanceAfter);
      p.balanceAfter = balances[p.creditId];
      if (p.balanceAfter === 0) {
        p.closed = true;
        if (closeIndex[p.creditId] === null) closeIndex[p.creditId] = t;
      }
      fees += p.fee;
    }
    payments.sort((a, b) => a.date.localeCompare(b.date));

    const debtEnd = Object.values(balances).reduce((s, v) => s + v, 0);
    if (debtEnd <= 0.005 && debtFreeIndex === null) debtFreeIndex = t;

    totalInterest += interestTotal;
    totalFees += fees;
    totalPaid += minTotal + extraTotal + potReleased;
    if (shortfall > 0) {
      shortfallTotal += shortfall;
      shortfallMonths++;
    }
    if (t < WINDOW) {
      bufferGap += Math.max(0, target - buffer);
      obligations24 += minTotal;
    }

    months.push({
      index: t,
      month,
      income: t === 0 ? inflow : income,
      living,
      travel,
      minTotal: r2(minTotal),
      extraTotal: r2(extraTotal),
      interest: r2(interestTotal),
      toBuffer: r2(toBuffer + leftover),
      toSink: r2(toSink),
      sinkEnd: r2(sink + bridge),
      toPot: r2(toPot),
      potEnd: r2(Object.values(pots).reduce((a, b) => a + b, 0)),
      potAdds,
      shortfall,
      debtEnd: r2(debtEnd),
      bufferEnd: r2(buffer),
      leftover: r2(leftover),
      payments,
    });
    cash = 0;
    if (debtEnd <= 0.005 && t >= MIN_VIEW_MONTHS - 1) break;
  }

  const stuck = debtFreeIndex === null;
  const result: SimResult = {
    strategy,
    months,
    totalInterest: r2(totalInterest),
    totalFees: r2(totalFees),
    totalPaid: r2(totalPaid),
    debtFreeIndex,
    closeIndex,
    shortfallTotal: r2(shortfallTotal),
    shortfallMonths,
    bufferGap: r2(bufferGap),
    obligations24: r2(obligations24),
    endBuffer: r2(buffer),
    stuck,
    score: 0,
  };
  result.score = scoreOf(result, input.settings.goal);
  return result;
}

function scoreOf(r: SimResult, goal: PlanInput["settings"]["goal"]): number {
  const cost = r.totalInterest + r.totalFees;
  const stuckPenalty = r.stuck ? 1e9 : 0;
  const shortfallPenalty = r.shortfallTotal * 5 + r.shortfallMonths * 1000;
  let base: number;
  switch (goal) {
    case "buffer":
      base = r.bufferGap * 0.12 + cost * 0.4;
      break;
    case "cash":
      base = r.obligations24 * 0.18 + cost * 0.5 + r.bufferGap * 0.1;
      break;
    default:
      base = cost + r.bufferGap * 0.004;
  }
  return base + stuckPenalty + shortfallPenalty;
}

const ORDER_LABEL: Record<Order, string> = {
  avalanche: "Лавина (найвища ставка першою)",
  snowball: "Сніжок (найменший залишок першим)",
  cashflow: "Звільнення платежу (найбільший платіж на гривню боргу)",
  minimum: "Лише обов'язкові платежі",
};
const ORDER_SHORT: Record<Order, string> = {
  avalanche: "Лавина",
  snowball: "Сніжок",
  cashflow: "Вільний платіж",
  minimum: "Мінімум",
};
const MODE_LABEL: Record<BufferMode, string> = {
  first: "спершу подушка",
  half: "подушка наполовину",
  none: "все в борг",
};

export function strategyLabel(s: Strategy): string {
  if (s.order === "minimum") return ORDER_LABEL.minimum;
  return `${ORDER_LABEL[s.order]} · ${MODE_LABEL[s.bufferMode]}`;
}

export function strategyShort(s: Strategy): string {
  if (s.order === "minimum") return ORDER_SHORT.minimum;
  return `${ORDER_SHORT[s.order]} · ${MODE_LABEL[s.bufferMode]}`;
}

export function allStrategies(): Strategy[] {
  const orders: Order[] = ["avalanche", "snowball", "cashflow"];
  const modes: BufferMode[] = ["first", "half", "none"];
  const list: Strategy[] = [{ id: "minimum", order: "minimum", bufferMode: "none" }];
  for (const order of orders) for (const bufferMode of modes) list.push({ id: `${order}:${bufferMode}`, order, bufferMode });
  return list;
}

export function buildCandidates(input: PlanInput): Candidate[] {
  const sims = allStrategies().map((s) => simulate(input, s));
  sims.sort((a, b) => a.score - b.score);
  return sims.map((s, i) => ({
    ...s,
    rank: i + 1,
    label: strategyLabel(s.strategy),
    short: strategyShort(s.strategy),
  }));
}

export function baselineMinimum(candidates: Candidate[]): Candidate | undefined {
  return candidates.find((c) => c.strategy.order === "minimum");
}

export function creditInterestIfMinimum(c: Credit): number {
  let bal = Math.max(0, num(c.balance));
  const rate = Math.max(0, num(c.apr)) / 1200;
  const min = Math.max(0, num(c.minPayment));
  let total = 0;
  for (let i = 0; i < MAX_MONTHS && bal > 0.005; i++) {
    const interest = bal * rate;
    if (min <= interest && min < bal + interest) return total + interest * (MAX_MONTHS - i);
    total += interest;
    bal = Math.max(0, bal + interest - Math.min(min, bal + interest));
  }
  return total;
}

export function earlyPayoffScenarios(input: PlanInput, best: Candidate): EarlyPayoffScenario[] {
  const funds = Math.max(0, num(input.settings.cashOnHand)) + Math.max(0, num(input.settings.bufferNow));
  return input.credits
    .filter((c) => num(c.balance) > 0)
    .map((c) => {
      const fee = r2((Math.max(0, c.balance) * Math.max(0, num(c.prepayFeePct))) / 100);
      const cost = r2(c.balance + fee);
      const remainingInterest = r2(
        c.fullPayoffOnly
          ? best.months.reduce((sum, m) => sum + (m.payments.find((x) => x.creditId === c.id)?.interest ?? 0), 0)
          : creditInterestIfMinimum(c),
      );
      const cashUsed = Math.min(cost, Math.max(0, num(input.settings.cashOnHand)));
      const bufferUsed = Math.min(Math.max(0, cost - cashUsed), Math.max(0, num(input.settings.bufferNow)));
      const affordable = cost <= funds + 0.001;
      const after: PlanInput = {
        ...input,
        credits: input.credits.filter((x) => x.id !== c.id),
        travel: affordable
          ? input.travel
          : [
              ...input.travel,
              {
                id: "_payoff",
                name: "Дострокове погашення",
                amount: cost - funds,
                month: input.settings.startMonth || currentMonth(),
                repeat: "once" as const,
              },
            ],
        settings: {
          ...input.settings,
          cashOnHand: Math.max(0, num(input.settings.cashOnHand) - cashUsed),
          bufferNow: Math.max(0, num(input.settings.bufferNow) - bufferUsed),
        },
      };
      const sim = simulate(after, best.strategy);
      const baselineCost = best.totalInterest + best.totalFees;
      const scenarioCost = sim.totalInterest + sim.totalFees + fee;
      return {
        creditId: c.id,
        creditName: c.name,
        cost,
        fee,
        remainingInterestIfMinimum: remainingInterest,
        interestSaved: remainingInterest,
        netSaving: r2(baselineCost - scenarioCost),
        freedPerMonth: c.fullPayoffOnly ? 0 : Math.max(0, num(c.minPayment)),
        affordableNow: affordable,
        feasible: sim.shortfallTotal === 0,
        missing: affordable ? 0 : r2(cost - funds),
        debtFreeIndexAfter: sim.debtFreeIndex,
        planCloseIndex: best.closeIndex[c.id] ?? null,
      };
    })
    .sort((a, b) => b.netSaving / Math.max(1, b.cost) - a.netSaving / Math.max(1, a.cost));
}

export function validate(input: PlanInput): Warning[] {
  const w: Warning[] = [];
  const { settings, credits } = input;
  const living = livingTotal(input);
  const mins = totalMinPayments(credits);
  const income = recurringIncome(input);
  const anyIncome = (input.incomes ?? []).some((i) => i.amount > 0);
  if (!anyIncome) w.push({ level: "danger", text: "Додайте хоча б одне надходження коштів — без доходу план неможливий." });
  else if (income <= 0) w.push({ level: "warn", text: "Немає щомісячного доходу — план спирається лише на разові надходження." });
  if (income > 0 && income - living < mins) {
    w.push({
      level: "danger",
      text: `Дохід мінус життєві витрати (${Math.round(income - living)} ₴) менший за обов'язкові платежі (${Math.round(mins)} ₴). Потрібно скоротити витрати або домовитися з банком про реструктуризацію.`,
    });
  }
  for (const c of credits) {
    if (c.balance > 0 && !c.fullPayoffOnly && c.minPayment <= 0) {
      w.push({
        level: "warn",
        text: `У кредиту «${c.name.trim() || "кредит"}» не вказано мінімальний платіж — за графіком він не закриється. Вкажіть платіж або позначте «Лише повне закриття».`,
      });
    } else if (c.balance > 0 && !c.fullPayoffOnly && c.minPayment <= (c.balance * c.apr) / 1200) {
      w.push({
        level: "warn",
        text: `Мінімальний платіж за «${c.name || "кредит"}» не покриває щомісячних відсотків — без додаткових внесків борг не зменшується.`,
      });
    }
  }
  return w;
}

export function hasPlanData(input: PlanInput): boolean {
  return input.credits.some((c) => c.balance > 0) || (input.incomes ?? []).some((i) => i.amount > 0);
}

export function planSignature(input: PlanInput): string {
  const s = JSON.stringify([
    "algo-4",
    input.settings,
    (input.incomes ?? []).map((i) => [i.name, i.amount, i.month, i.repeat, i.date ?? ""]),
    input.credits.map((c) => [c.name, c.balance, c.apr, c.minPayment, c.dueDay, c.prepayFeePct, c.fullPayoffOnly ? 1 : 0]),
    input.living.map((l) => [l.name, l.amount]),
    input.travel.map((t) => [t.name, t.amount, t.month, t.repeat]),
    (input.payments ?? []).map((p) => [p.creditId, p.date, p.amount, p.kind]),
  ]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
