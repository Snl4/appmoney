import { baselineMinimum, earlyPayoffScenarios, planStartDate, totalDebt, validate } from "./calc";
import { addMonths, formatDate, formatDayMonth, monthDiff, monthName, monthNameGen } from "./dates";
import { monthsText, uah } from "./format";
import { todayISO } from "./payments";
import type { Candidate, PlanInput, Recommendation } from "./types";

export interface PlanStep {
  date: string;
  when?: string;
  title: string;
  detail: string;
  amount: number;
  reserve?: boolean;
}

export function firstMonthSteps(input: PlanInput, plan: Candidate, monthIndex = 0): PlanStep[] {
  const row = plan.months[monthIndex];
  if (!row) return [];
  const name = (id: string) => input.credits.find((c) => c.id === id)?.name.trim() || "Кредит";
  const today = todayISO();
  const reserve: PlanStep[] = Object.entries(row.potAdds)
    .filter(([, v]) => v > 0)
    .map(([id, v]) => {
      const c = input.credits.find((x) => x.id === id);
      return {
        date: `${row.month}-01`,
        when: "резерв",
        title: name(id),
        amount: v,
        reserve: true,
        detail: c?.dueDate
          ? `збираємо гроші, щоб закрити кредит до ${formatDate(c.dueDate)} — закриття не переноситься`
          : "збираємо гроші на повне закриття — платежів за графіком немає",
      };
    });
  const lines: PlanStep[] = row.payments
    .filter((p) => p.minPaid + p.extraPaid > 0)
    .map((p) => {
      const amount = p.minPaid + p.extraPaid;
      let detail: string;
      if (p.mandatoryClose) {
        detail = `обов'язкове повне закриття до цієї дати${p.fromReserve ? ` (з резерву ${uah(p.fromReserve)})` : ""}`;
      } else if (p.extraPaid > 0) {
        detail = p.minPaid > 0
          ? `обов'язковий ${uah(p.minPaid)} + дострокова частина ${uah(p.extraPaid)}${p.closed ? " — кредит закривається" : ""}`
          : p.closed
            ? "повне закриття одним платежем — кредит закривається"
            : "дострокова частина (до першого планового платежу)";
      } else {
        detail = `обов'язковий платіж${p.closed ? " — останній" : ""}`;
      }
      if (monthIndex === 0 && p.date < today && !p.mandatoryClose) detail += " · дата вже минула — якщо сплачено, внесіть у «Платежі»";
      return { date: p.date, title: name(p.creditId), amount, detail };
    });
  return [...lines, ...reserve];
}

export function closingTimeline(input: PlanInput, plan: Candidate) {
  return input.credits
    .filter((c) => c.balance > 0)
    .map((c) => ({ id: c.id, name: c.name || "Кредит", index: plan.closeIndex[c.id] ?? null }))
    .sort((a, b) => (a.index ?? 999) - (b.index ?? 999));
}

export function localRecommendation(
  input: PlanInput,
  candidates: Candidate[],
  inputHash: string,
  note?: string,
): Recommendation {
  const best = candidates[0];
  const base = baselineMinimum(candidates);
  const start = planStartDate(input.settings).slice(0, 7);
  const freeAt = best.debtFreeIndex;
  const saved = base ? Math.max(0, base.totalInterest + base.totalFees - best.totalInterest - best.totalFees) : 0;
  const goalText =
    input.settings.goal === "interest"
      ? "мінімізувати відсотки"
      : input.settings.goal === "cash"
        ? "швидше звільнити щомісячний грошовий потік"
        : "зберегти фінансову подушку";

  let headline: string;
  if (best.stuck) {
    headline = "За такого бюджету борг не вдається закрити за 10 років — потрібні зміни.";
  } else if (input.credits.every((c) => c.balance <= 0)) {
    headline = "Активних кредитів немає — зосередьтеся на подушці та витратах.";
  } else {
    headline = `Закрити всі кредити за ${monthsText((freeAt ?? 0) + 1)} (до кінця ${monthNameGen(addMonths(start, freeAt ?? 0))}), заощадивши ${uah(saved)} на відсотках.`;
  }

  const paragraphs: string[] = [];
  paragraphs.push(
    `Ваша мета — ${goalText}. Оптимізатор порахував ${candidates.length} сценаріїв (різні порядки погашення та частка коштів на подушку) і обрав «${best.short}».`,
  );
  const order = best.strategy.order;
  if (order === "avalanche") {
    const top = [...input.credits].filter((c) => c.balance > 0).sort((a, b) => b.apr - a.apr)[0];
    if (top) paragraphs.push(`Усі вільні гроші спершу йдуть у кредит із найвищою ставкою — «${top.name || "кредит"}» (${top.apr}% річних): так кожна додаткова гривня економить найбільше відсотків.`);
  } else if (order === "snowball") {
    paragraphs.push("Спершу закривається кредит із найменшим залишком — це швидко прибирає окремі платежі й дає відчутний прогрес.");
  } else if (order === "cashflow") {
    paragraphs.push("Спершу закриваються кредити, які «з'їдають» найбільше щомісячного платежу відносно боргу, — так вільні кошти з'являються найшвидше.");
  } else {
    paragraphs.push("Вільних коштів недостатньо для дострокових внесків — план складається з обов'язкових платежів.");
  }
  const bufferNote =
    best.strategy.bufferMode === "first"
      ? "Спочатку добудовується подушка до цільової суми, і лише потім гроші йдуть на дострокове погашення."
      : best.strategy.bufferMode === "half"
        ? "Половина вільних коштів відкладається в подушку, друга половина іде на борг."
        : "Усі вільні кошти йдуть на борг; подушка лишається на поточному рівні.";
  if (best.strategy.order !== "minimum") paragraphs.push(bufferNote);
  if (base && saved > 0) {
    paragraphs.push(
      `Порівняно з лише обов'язковими платежами: економія ${uah(saved)}, вільний від боргів стан — на ${Math.max(0, (base.debtFreeIndex ?? 120) - (freeAt ?? 0))} міс. швидше.`,
    );
  }

  const risks: string[] = validate(input).map((w) => w.text);
  if (best.shortfallMonths > 0) {
    const m = best.months.find((x) => x.shortfall > 0);
    risks.push(
      `Не вистачає ${uah(best.shortfallTotal)} на обов'язкові платежі${m ? ` (вже у місяці «${monthName(m.month)}»: ${uah(m.shortfall)})` : ""} навіть після використання подушки. Обов'язкові платежі та закриття кредитів до дати не переносяться — потрібні додаткові надходження або менші витрати${m && m.travel > 0 ? `; можна зменшити поїздки (${uah(m.travel)} у цьому місяці)` : ""}.`,
    );
  }
  const tightTravel = best.months.find(
    (m) => m.travel > 0 && m.extraTotal === 0 && m.shortfall === 0 && m.index < 24 && (m.index === 0 ? totalDebt(input.credits) : best.months[m.index - 1].debtEnd) > 0,
  );
  if (tightTravel) risks.push(`Місяць «${monthName(tightTravel.month)}»: витрати на подорожі забирають весь вільний залишок — дострокових внесків не буде.`);
  if (input.credits.some((c) => c.prepayFeePct > 0 && c.balance > 0)) {
    risks.push("Деякі кредити мають комісію за дострокове погашення — вона вже врахована в розрахунку.");
  }
  if (best.strategy.bufferMode === "none" && input.settings.bufferTarget > input.settings.bufferNow) {
    risks.push(`Поки борги не закриті, подушка залишається нижчою за ціль (${uah(input.settings.bufferNow)} з ${uah(input.settings.bufferTarget)}) — оберіть мету «Зберегти подушку», якщо це важливо.`);
  }

  const tips: string[] = [];
  if (best.strategy.order !== "minimum" && best.months.some((m) => m.toSink > 0)) {
    tips.push("План заздалегідь резервує гроші на заплановані поїздки, щоб великі витрати не зривали платежі за кредитами й не з'їдали подушку.");
  }
  const scen = earlyPayoffScenarios(input, best);
  const good = scen.find((s) => s.affordableNow && s.netSaving > 500);
  if (good) tips.push(`Є сенс погасити «${good.creditName}» достроково вже зараз: ${uah(good.cost)} дадуть економію близько ${uah(good.netSaving)}.`);
  const zero = input.credits.find((c) => c.apr === 0 && c.balance > 0);
  if (zero) tips.push(`«${zero.name || "Кредит"}» без відсотків — не поспішайте його гасити достроково, спершу закривайте дорожчі.`);
  const fullOnlyCredits = input.credits.filter((c) => c.fullPayoffOnly && c.balance > 0);
  for (const c of fullOnlyCredits) {
    const idx = best.closeIndex[c.id];
    if (c.dueDate) {
      const dl = Math.max(0, monthDiff(start, c.dueDate.slice(0, 7)));
      if (idx === null || idx === undefined || idx > dl) {
        risks.push(`Кредит «${c.name || "Кредит"}» не вдається закрити до ${formatDate(c.dueDate)} за такого бюджету — збільште доходи, скоротіть витрати або зсуньте дату.`);
      }
    }
    tips.push(
      `«${c.name || "Кредит"}» закривається лише повністю, без платежів за графіком: ${c.dueDate ? `обов'язково закривається ${formatDate(c.dueDate)}` : "план збирає на нього гроші"}${idx !== null && idx !== undefined ? ` і закриє його у ${monthName(addMonths(start, idx))}` : ", але за такого бюджету закрити його не вдається"}.`,
    );
  }
  tips.push("Оновлюйте залишки після кожного платежу — план перераховується миттєво.");

  return {
    source: "local",
    chosenId: best.strategy.id,
    headline,
    explanation: paragraphs.join("\n\n"),
    risks,
    tips,
    generatedAt: new Date().toISOString(),
    inputHash,
    note,
  };
}

export function stepDateLabel(date: string) {
  return formatDayMonth(date);
}
