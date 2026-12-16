import { generateText, Output } from "ai";
import { z } from "zod";
import { baselineMinimum, buildCandidates, earlyPayoffScenarios, planStartDate, validate } from "@/lib/calc";
import { localRecommendation } from "@/lib/explain";
import { applyPayments } from "@/lib/payments";
import { requestSchema } from "@/lib/schema";
import type { Candidate, PlanInput, Recommendation } from "@/lib/types";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const MAX_BODY = 40_000;
const WINDOW_MS = 10 * 60_000;
const PER_IP = 6;
const GLOBAL_PER_HOUR = 300;

const hits = new Map<string, number[]>();
let globalHits: number[] = [];

function limited(ip: string): boolean {
  const now = Date.now();
  globalHits = globalHits.filter((t) => now - t < 3_600_000);
  if (globalHits.length >= GLOBAL_PER_HOUR) return true;
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= PER_IP) {
    hits.set(ip, arr);
    return true;
  }
  arr.push(now);
  hits.set(ip, arr);
  globalHits.push(now);
  if (hits.size > 5000) hits.clear();
  return false;
}

function compact(c: Candidate, input: PlanInput) {
  const first = c.months[0];
  return {
    id: c.strategy.id,
    name: c.label,
    totalInterestAndFees: Math.round(c.totalInterest + c.totalFees),
    debtFreeInMonths: c.debtFreeIndex === null ? null : c.debtFreeIndex + 1,
    shortfallMonths: c.shortfallMonths,
    bufferAfter24Months: Math.round(c.months[Math.min(23, c.months.length - 1)]?.bufferEnd ?? 0),
    firstMonthExtraPayments: Math.round(first?.extraTotal ?? 0),
    firstMonthToBuffer: Math.round(first?.toBuffer ?? 0),
    closeMonthByCredit: Object.fromEntries(
      input.credits.filter((x) => x.balance > 0).map((x) => [x.name || x.id, c.closeIndex[x.id] === null ? null : (c.closeIndex[x.id] as number) + 1]),
    ),
  };
}

const outputSchema = z.object({
  chosenId: z.string(),
  headline: z.string().max(220),
  explanation: z.string().max(1800),
  risks: z.array(z.string().max(300)).max(5),
  tips: z.array(z.string().max(300)).max(5),
});

export async function POST(req: Request) {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY) return Response.json({ error: "Забагато даних." }, { status: 413 });

  let parsed;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return Response.json({ error: "Забагато даних." }, { status: 413 });
    parsed = requestSchema.safeParse(JSON.parse(text));
  } catch {
    return Response.json({ error: "Некоректний запит." }, { status: 400 });
  }
  if (!parsed.success) return Response.json({ error: "Некоректні дані." }, { status: 400 });

  const { inputHash } = parsed.data;
  const input = applyPayments(parsed.data.input);
  const candidates = buildCandidates(input);
  const fallback = (note: string): Recommendation => localRecommendation(input, candidates, inputHash, note);

  const hasKey = Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN);
  if (!hasKey) {
    return Response.json({ recommendation: fallback("Ключ AI не налаштовано — використано локальний оптимізатор (запасний режим).") });
  }

  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (limited(ip)) {
    return Response.json({ recommendation: fallback("Ліміт AI-запитів вичерпано — показано локальний оптимізатор.") });
  }

  const feasible = candidates.filter((c) => !c.stuck && c.shortfallMonths === 0);
  const shortlist = (feasible.length ? feasible : candidates).slice(0, 5);
  const baseline = baselineMinimum(candidates);
  if (baseline && !shortlist.includes(baseline)) shortlist.push(baseline);
  const ids = shortlist.map((c) => c.strategy.id);
  const best = candidates[0];

  const payload = {
    goal: input.settings.goal,
    incomes: input.incomes.map((i) => ({ name: i.name, amount: i.amount, date: i.date ?? `${i.month}-28`, repeat: i.repeat })),
    planStartDate: planStartDate(input.settings),
    cashOnHand: input.settings.cashOnHand,
    buffer: { now: input.settings.bufferNow, target: input.settings.bufferTarget },
    livingPerMonth: input.living.reduce((s, l) => s + l.amount, 0),
    travel: input.travel.map((t) => ({ name: t.name, amount: t.amount, month: t.month, repeat: t.repeat })),
    credits: input.credits.map((c) => ({
      name: c.name,
      balance: c.balance,
      aprPercent: c.apr,
      minPayment: c.minPayment,
      dueDay: c.dueDay,
      prepayFeePercent: c.prepayFeePct,
      fullPayoffOnly: c.fullPayoffOnly,
      dueDate: c.dueDate ?? null,
    })),
    warnings: validate(input).map((w) => w.text),
    candidates: shortlist.map((c) => compact(c, input)),
    earlyPayoff: earlyPayoffScenarios(input, best).map((s) => ({
      credit: s.creditName,
      cost: Math.round(s.cost),
      netSaving: Math.round(s.netSaving),
      affordableNow: s.affordableNow,
    })),
    optimizerPick: best.strategy.id,
  };

  const model = process.env.AI_MODEL || "anthropic/claude-haiku-4.5";
  try {
    const { output } = await generateText({
      model,
      output: Output.object({ schema: outputSchema }),
      maxOutputTokens: 1400,
      abortSignal: AbortSignal.timeout(40_000),
      system:
        "Ти — фінансовий планувальник кредитів для українського користувача. Усі суми в гривнях (₴). " +
        "Нижче — вхідні дані та кілька вже пораховані детермінованим калькулятором кандидатів-планів. " +
        "Ти НЕ рахуєш числа сам: обери один candidate id зі списку, що найкраще відповідає меті користувача (goal: interest = мінімум відсотків, cash = швидше звільнити щомісячні платежі, buffer = зберегти подушку), " +
        "враховуючи ризики (нестача коштів, подорожі, комісії за дострокове погашення, подушка). Кредити з fullPayoffOnly=true не мають щомісячних платежів: їх можна лише закрити повністю; якщо задано dueDate, закриття в цю дату ОБОВ'ЯЗКОВЕ, його не можна переносити чи відкладати — ніколи не радь переносити обов'язкові платежі й закриття, лише збільшити доходи або скоротити витрати чи поїздки. Надходження та платежі мають точні дати: план рахується по днях (дати надходжень, початок плану planStartDate). Не вигадуй цифр, яких немає у даних. " +
        "Відповідай українською, просто й конкретно, без води. explanation — 2–3 короткі абзаци (чому саме цей план, що робити першим, коли кредити закриються). " +
        "risks — до 4 коротких ризиків, tips — до 4 практичних порад. Це не індивідуальна фінансова консультація.",
      prompt: JSON.stringify(payload),
    });
    const chosen = ids.includes(output.chosenId) ? output.chosenId : best.strategy.id;
    const rec: Recommendation = {
      source: "ai",
      model,
      chosenId: chosen,
      headline: output.headline,
      explanation: output.explanation,
      risks: output.risks,
      tips: output.tips,
      generatedAt: new Date().toISOString(),
      inputHash,
    };
    return Response.json({ recommendation: rec });
  } catch {
    return Response.json({ recommendation: fallback("AI тимчасово недоступний — показано локальний оптимізатор.") });
  }
}
