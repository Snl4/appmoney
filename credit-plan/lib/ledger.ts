import { incomeOccurrences, planStartDate } from "./calc";
import { addMonths, dayOfDate, daysInMonth } from "./dates";
import type { Candidate, PlanInput } from "./types";

export type LedgerKind = "income" | "payment" | "extra" | "closure";

export interface LedgerSource {
  label: string;
  amount: number;
}

export interface LedgerEvent {
  date: string;
  kind: LedgerKind;
  title: string;
  detail: string;
  amount: number;
  balanceAfter: number;
  sources: LedgerSource[];
}

export interface LedgerGap {
  date: string;
  short: number;
  until: string | null;
}

export interface MonthLedger {
  month: string;
  startDay: string;
  opening: number;
  openingLabel: string;
  incomeTotal: number;
  envelope: { total: number; sources: LedgerSource[] };
  events: LedgerEvent[];
  endCash: number;
  buffer: number;
  reserve: number;
  gaps: LedgerGap[];
  minCash: { date: string; amount: number };
}

interface Raw {
  date: string;
  kind: LedgerKind;
  title: string;
  detail: string;
  amount: number;
  order: number;
}

const dayNum = (iso: string) => dayOfDate(iso);

export function buildLedger(input: PlanInput, plan: Candidate, monthIdx: number): MonthLedger | null {
  const row = plan.months[monthIdx];
  if (!row) return null;
  const startDay = monthIdx === 0 ? planStartDate(input.settings) : `${row.month}-01`;
  const month = row.month;
  const dim = daysInMonth(month);
  const lastDay = `${month}-${String(dim).padStart(2, "0")}`;
  const name = (id: string) => input.credits.find((c) => c.id === id)?.name.trim() || "Кредит";
  const prev = monthIdx > 0 ? plan.months[monthIdx - 1] : null;
  const opening = prev ? prev.bufferEnd + prev.sinkEnd + prev.potEnd : Math.max(0, input.settings.cashOnHand) + Math.max(0, input.settings.bufferNow);
  const openingLabel = prev ? "Залишок з попереднього місяця" : "Наявні кошти та подушка";

  const incomes = incomeOccurrences(input, month).filter((o) => o.date >= startDay);
  const incomeDates = incomes.map((o) => o.date);
  const lastIncome = incomeDates.length ? incomeDates[incomeDates.length - 1] : null;

  const fixed: Raw[] = [];
  const extras: (Raw & { lineDate: string })[] = [];
  for (const p of row.payments) {
    const t = name(p.creditId);
    if (p.mandatoryClose) {
      fixed.push({ date: p.date, kind: "closure", title: t, detail: "обов'язкове повне закриття" + (p.fromReserve ? ` (в т.ч. з резерву ${Math.round(p.fromReserve)} ₴)` : ""), amount: p.minPaid, order: 2 });
      continue;
    }
    if (p.minPaid > 0) fixed.push({ date: p.date, kind: "payment", title: t, detail: p.closed && p.extraPaid === 0 ? "останній платіж" : "платіж за графіком", amount: p.minPaid, order: 2 });
    if (p.extraPaid > 0) {
      const closes = p.closed;
      extras.push({
        date: p.date,
        lineDate: p.date,
        kind: closes ? "closure" : "extra",
        title: t,
        detail: closes ? (p.minPaid > 0 ? "повне закриття залишку" : "повне закриття кредиту") : "дострокова частина",
        amount: p.extraPaid,
        order: 3,
      });
    }
  }

  const span = monthIdx === 0 ? dim - dayNum(startDay) + 1 : dim;
  const envTotal = row.living + row.travel;
  const accrued = (d: string) => (envTotal * Math.min(span, Math.max(0, dayNum(d) - dayNum(startDay)))) / span;

  const simulate = (events: Raw[]) => {
    const all = [...events, ...incomes.map((o) => ({ date: o.date, kind: "income" as const, title: o.name || "Надходження", detail: "надходження", amount: o.amount, order: 1 }))];
    all.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
    let cash = opening;
    let minCash = { date: startDay, amount: Number.POSITIVE_INFINITY };
    let drawn = 0;
    for (const e of all) {
      const acc = accrued(e.date);
      cash -= acc - drawn;
      drawn = acc;
      cash += e.kind === "income" ? e.amount : -e.amount;
      if (e.kind !== "income" && cash < minCash.amount) minCash = { date: e.date, amount: cash };
    }
    return { minCash: minCash.amount, all };
  };

  const placed: Raw[] = [...fixed];
  const sortedExtras = [...extras].sort((a, b) => b.amount - a.amount);
  for (const e of sortedExtras) {
    const minDate = e.lineDate > startDay ? e.lineDate : startDay;
    const pool = Array.from(new Set([startDay, ...incomeDates, e.lineDate, lastDay]))
      .filter((d) => d >= minDate && d <= lastDay)
      .sort();
    const preferred = lastIncome && lastIncome >= minDate ? lastIncome : minDate;
    const order = Array.from(new Set([preferred, ...[...pool].reverse()]));
    let chosen: string | null = null;
    for (const d of order) {
      if (simulate([...placed, { ...e, date: d }]).minCash >= -0.5) {
        chosen = d;
        break;
      }
    }
    placed.push({ date: chosen ?? preferred, kind: e.kind, title: e.title, detail: e.detail, amount: e.amount, order: e.order });
  }

  const { all } = simulate(placed);

  const batches: { label: string; left: number }[] = [{ label: openingLabel, left: opening }];
  const take = (amount: number): LedgerSource[] => {
    const out: LedgerSource[] = [];
    let need = amount;
    for (const b of batches) {
      if (need <= 0.005) break;
      const use = Math.min(b.left, need);
      if (use > 0.005) {
        b.left -= use;
        need -= use;
        out.push({ label: b.label, amount: Math.round(use) });
      }
    }
    if (need > 0.5) out.push({ label: "не вистачає коштів", amount: Math.round(need) });
    return out;
  };

  let cash = opening;
  let drawn = 0;
  const envSources = new Map<string, number>();
  const events: LedgerEvent[] = [];
  const gaps: LedgerGap[] = [];
  let minCash = { date: startDay, amount: Number.POSITIVE_INFINITY };
  for (const e of all) {
    const acc = accrued(e.date);
    const draw = acc - drawn;
    if (draw > 0.005) {
      for (const s of take(draw)) envSources.set(s.label, (envSources.get(s.label) ?? 0) + s.amount);
      cash -= draw;
      drawn = acc;
    }
    let sources: LedgerSource[] = [];
    if (e.kind === "income") {
      cash += e.amount;
      const label = `${String(dayNum(e.date)).padStart(2, "0")}.${month.slice(5, 7)} (${Math.round(e.amount).toLocaleString("uk-UA")} ₴)`;
      batches.push({ label, left: e.amount });
    } else {
      cash -= e.amount;
      sources = take(e.amount);
      if (cash < minCash.amount) minCash = { date: e.date, amount: cash };
      if (cash < -0.5) {
        const next = incomeDates.find((d) => d > e.date) ?? null;
        gaps.push({ date: e.date, short: Math.round(-cash), until: next });
      }
    }
    events.push({ date: e.date, kind: e.kind, title: e.title, detail: e.detail, amount: e.amount, balanceAfter: Math.round(cash), sources });
  }
  const tail = envTotal - drawn;
  if (tail > 0.005) {
    for (const s of take(tail)) envSources.set(s.label, (envSources.get(s.label) ?? 0) + s.amount);
    cash -= tail;
  }

  return {
    month,
    startDay,
    opening: Math.round(opening),
    openingLabel,
    incomeTotal: incomes.reduce((s, o) => s + o.amount, 0),
    envelope: { total: Math.round(envTotal), sources: Array.from(envSources, ([label, amount]) => ({ label, amount })) },
    events,
    endCash: Math.round(cash),
    buffer: Math.round(row.bufferEnd),
    reserve: Math.round(row.sinkEnd + row.potEnd),
    gaps,
    minCash: { date: minCash.date, amount: Math.round(Number.isFinite(minCash.amount) ? minCash.amount : opening) },
  };
}

export function ledgerNextMonth(month: string): string {
  return addMonths(month, 1);
}
