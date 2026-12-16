"use client";

import { useState } from "react";
import { baselineMinimum, earlyPayoffScenarios, planStartDate, totalDebt, validate } from "@/lib/calc";
import { buildLedger } from "@/lib/ledger";
import { addMonths, formatDate, formatDayMonth, monthName } from "@/lib/dates";
import { closingTimeline, firstMonthSteps } from "@/lib/explain";
import { monthsText, uah } from "@/lib/format";
import type { Candidate, PlanInput, Recommendation } from "@/lib/types";
import { ALLOC_COLORS, AllocationChart, DebtChart } from "./Charts";

type Tab = "cal" | "pay" | "money" | "early" | "compare";

export function Result({
  input,
  candidates,
  rec,
  loading,
  stale,
  plan,
  onSelect,
  onRefresh,
}: {
  input: PlanInput;
  candidates: Candidate[];
  rec: Recommendation | null;
  loading: boolean;
  stale: boolean;
  plan: Candidate;
  onSelect: (id: string | null) => void;
  onRefresh: () => void;
}) {
  const [tab, setTab] = useState<Tab>("cal");
  const [calIdx, setCalIdx] = useState(0);
  const [monthIdx, setMonthIdx] = useState(0);
  const base = baselineMinimum(candidates)!;
  const warnings = validate(input);
  const debt = totalDebt(input.credits);
  const planCost = plan.totalInterest + plan.totalFees;
  const baseCost = base.totalInterest + base.totalFees;
  const saved = Math.max(0, baseCost - planCost);
  const row0 = plan.months[0];
  const recommended = rec ? candidates.find((c) => c.strategy.id === rec.chosenId) : candidates[0];
  const differs = recommended && plan.strategy.id !== recommended.strategy.id;
  const start = planStartDate(input.settings).slice(0, 7);
  const paragraphs = (rec?.explanation ?? "").split(/\n{2,}/).filter(Boolean);
  const steps = firstMonthSteps(input, plan, monthIdx);
  const stepsTotal = steps.filter((x) => !x.reserve).reduce((s, x) => s + x.amount, 0);
  const reserveTotal = steps.filter((x) => x.reserve).reduce((s, x) => s + x.amount, 0);
  const closing = closingTimeline(input, plan);
  const scen = earlyPayoffScenarios(input, plan);
  const hasDebt = debt > 0;
  const ledgers = [0, 1, 2].map((i) => buildLedger(input, plan, i)).filter(Boolean) as NonNullable<ReturnType<typeof buildLedger>>[];
  const ledger = buildLedger(input, plan, Math.min(calIdx, plan.months.length - 1));
  const gapWarnings = ledgers.flatMap((l) =>
    l.gaps.slice(0, 1).map((g) => `Касовий розрив ${formatDate(g.date)}: бракує ${uah(g.short)}${g.until ? ` до надходження ${formatDate(g.until)}` : ""}. Платежі за датами не покриті наявними коштами.`),
  );

  return (
    <section className="panel" aria-labelledby="t-plan">
      <div className="panel-title">
        <h3 id="t-plan">План</h3>
        <span>рекомендація та розрахунок</span>
      </div>

      {(warnings.length > 0 || gapWarnings.length > 0) && (
        <div className="warnings" role="alert">
          {warnings.map((w, i) => (
            <div key={i} className={`warn ${w.level}`}>
              {w.text}
            </div>
          ))}
          {gapWarnings.map((t, i) => (
            <div key={`g${i}`} className="warn danger">
              {t}
            </div>
          ))}
        </div>
      )}

      <div className="reco">
        {rec ? (
          <>
            <span className={`badge ${rec.source === "ai" ? "ai" : "local"}`}>
              {rec.source === "ai" ? `AI-рекомендація · ${rec.model ?? ""}` : "Локальний оптимізатор · запасний режим"}
            </span>
            <h3>{rec.headline}</h3>
            <div className="explain">
              {paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            {rec.note && <div className="banner" style={{ marginTop: 12 }}>{rec.note}</div>}
          </>
        ) : (
          <h3>Рахуємо план…</h3>
        )}
        <div className="reco-meta">
          {loading && (
            <>
              <i className="spin" /> AI аналізує варіанти…
            </>
          )}
          {!loading && (
            <button className="btn ghost small" onClick={onRefresh}>
              Оновити рекомендацію
            </button>
          )}
          {stale && !loading && <span>Дані змінилися після останньої рекомендації.</span>}
          {rec && <span>Розраховано: {new Date(rec.generatedAt).toLocaleString("uk-UA", { dateStyle: "medium", timeStyle: "short" })}</span>}
        </div>
        {differs && (
          <div className="banner info" style={{ marginTop: 16 }}>
            <span>
              Ви переглядаєте інший сценарій: «{plan.short}». Рекомендований — «{recommended!.short}».
            </span>
            <button className="btn ghost small" onClick={() => onSelect(null)}>
              Повернути рекомендований
            </button>
          </div>
        )}
      </div>

      <div className="kpis">
        <div className="kpi">
          <small>Вільні від боргів</small>
          <strong>{hasDebt ? (plan.debtFreeIndex === null ? "понад 10 років" : monthName(addMonths(start, plan.debtFreeIndex))) : "—"}</strong>
          {hasDebt && plan.debtFreeIndex !== null && <em>за {monthsText(plan.debtFreeIndex + 1)}</em>}
        </div>
        <div className="kpi">
          <small>Відсотки та комісії</small>
          <strong>{uah(planCost)}</strong>
          {hasDebt && (
            <em className={saved > 0 || planCost <= 0 ? "" : "bad"}>
              {planCost <= 0 && baseCost <= 0
                ? "ставки 0% — відсотків немає"
                : saved > 0
                  ? `на ${uah(saved)} менше, ніж за мінімальними платежами`
                  : "як і за мінімальними платежами"}
            </em>
          )}
        </div>
        <div className="kpi">
          <small>У кредити в перший місяць</small>
          <strong>{uah((row0?.minTotal ?? 0) + (row0?.extraTotal ?? 0))}</strong>
          <em>з них достроково {uah(row0?.extraTotal ?? 0)}</em>
        </div>
        <div className="kpi">
          <small>Подушка через 12 міс.</small>
          <strong>{uah(plan.months[Math.min(11, plan.months.length - 1)]?.bufferEnd ?? 0)}</strong>
          <em className={plan.shortfallMonths ? "bad" : ""}>
            {plan.shortfallMonths ? `бракує коштів у ${plan.shortfallMonths} міс.` : `ціль ${uah(input.settings.bufferTarget)}`}
          </em>
        </div>
      </div>

      {hasDebt && (
        <>
          <h4 className="sub-h">Залишок боргу</h4>
          <DebtChart plan={plan.months} baseline={base.months} startDebt={debt} />
          <div className="legend">
            <span>
              <i style={{ background: "#cff56a" }} />
              Цей план
            </span>
            <span>
              <i style={{ background: "#ff7a63" }} />
              Лише обов&apos;язкові платежі
            </span>
          </div>
        </>
      )}

      <div className="tabs" role="tablist">
        {(
          [
            ["cal", "Календар грошей"],
            ["pay", "Графік платежів"],
            ["money", "Гроші по місяцях"],
            ["early", "Дострокове погашення"],
            ["compare", "Порівняння сценаріїв"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" className="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "cal" && ledger && (
        <div>
          <div className="month-picker">
            <label htmlFor="cm" className="muted">
              Місяць:
            </label>
            <select id="cm" value={Math.min(calIdx, plan.months.length - 1)} onChange={(e) => setCalIdx(Number(e.target.value))}>
              {plan.months.slice(0, 24).map((m) => (
                <option key={m.month} value={m.index}>
                  {monthName(m.month)}
                </option>
              ))}
            </select>
            <span className="muted">
              Початок: {formatDate(ledger.startDay)} · залишок {uah(ledger.opening)}
            </span>
          </div>
          <div className="cal-summary">
            <span>
              Надходження <b>{uah(ledger.incomeTotal)}</b>
            </span>
            <span>
              Життя та дорога <b>{uah(ledger.envelope.total)}</b>
            </span>
            <span>
              Наприкінці місяця <b>{uah(ledger.endCash)}</b> <small>(подушка {uah(ledger.buffer)} · резерв {uah(ledger.reserve)})</small>
            </span>
            <span>
              Найменший залишок <b>{uah(ledger.minCash.amount)}</b> <small>({formatDayMonth(ledger.minCash.date)})</small>
            </span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Дата</th>
                  <th>Подія</th>
                  <th className="num">Сума</th>
                  <th>З якого надходження</th>
                  <th className="num">Залишок</th>
                </tr>
              </thead>
              <tbody>
                {ledger.events.map((e, i) => (
                  <tr key={i} className={e.kind === "income" ? "sel" : ""}>
                    <td style={{ whiteSpace: "nowrap" }}>{formatDayMonth(e.date)}</td>
                    <td>
                      <strong>{e.title}</strong>
                      <div className="muted" style={{ fontSize: 13 }}>
                        {e.detail}
                      </div>
                    </td>
                    <td className="num" style={{ color: e.kind === "income" ? "var(--lime)" : undefined, whiteSpace: "nowrap" }}>
                      {e.kind === "income" ? "+" : "−"}
                      {uah(e.amount)}
                    </td>
                    <td style={{ fontSize: 13 }} className="muted">
                      {e.sources.map((s) => `${s.label}: ${uah(s.amount)}`).join("; ") || "—"}
                    </td>
                    <td className="num" style={{ color: e.balanceAfter < 0 ? "var(--coral)" : undefined }}>
                      {uah(e.balanceAfter)}
                    </td>
                  </tr>
                ))}
                {ledger.envelope.total > 0 && (
                  <tr>
                    <td>протягом місяця</td>
                    <td>
                      <strong>Життя та дорога</strong>
                      <div className="muted" style={{ fontSize: 13 }}>
                        витрачається рівномірно по днях
                      </div>
                    </td>
                    <td className="num">−{uah(ledger.envelope.total)}</td>
                    <td style={{ fontSize: 13 }} className="muted">
                      {ledger.envelope.sources.map((s) => `${s.label}: ${uah(s.amount)}`).join("; ") || "—"}
                    </td>
                    <td className="num">{uah(ledger.endCash)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 14 }}>
            Платежі беруться з найстарішого надходження (за датою). Дострокові внески й закриття призначаються на день, коли гроші вже надійшли і залишок не йде в мінус.
          </p>
        </div>
      )}

      {tab === "pay" && (
        <div className="cols">
          <div>
            <div className="month-picker">
              <label htmlFor="mp" className="muted">
                Місяць:
              </label>
              <select id="mp" value={monthIdx} onChange={(e) => setMonthIdx(Number(e.target.value))}>
                {plan.months.slice(0, 36).map((m) => (
                  <option key={m.month} value={m.index}>
                    {monthName(m.month)}
                  </option>
                ))}
              </select>
              <span className="muted">
                Платежі за кредитами: {uah(stepsTotal)}
                {reserveTotal > 0 ? ` · у резерв на закриття: ${uah(reserveTotal)}` : ""}
              </span>
            </div>
            {steps.length === 0 ? (
              <div className="empty">
                <p>У цьому місяці платежів за кредитами немає.</p>
              </div>
            ) : (
              <ul className="list">
                {steps.map((s, i) => (
                  <li key={i}>
                    <span className="when">{s.when ?? formatDayMonth(s.date)}</span>
                    <span className="what">
                      <strong>{s.title}</strong>
                      <span>{s.detail}</span>
                    </span>
                    <span className="amt">{uah(s.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            {plan.months[monthIdx] && (
              <p className="muted" style={{ marginTop: 14, fontSize: 14 }}>
                Цього місяця також: життя {uah(plan.months[monthIdx].living)}, дорога {uah(plan.months[monthIdx].travel)}, у подушку та резерв {uah(plan.months[monthIdx].toBuffer + plan.months[monthIdx].toSink + plan.months[monthIdx].toPot)}.
              </p>
            )}
          </div>
          <div>
            {closing.length > 0 && (
              <>
                <h4 className="sub-h">Коли закриється кожен кредит</h4>
                <ul className="list" style={{ marginBottom: 28 }}>
                  {closing.map((c) => (
                    <li key={c.id}>
                      <span className="what">
                        <strong>{c.name}</strong>
                      </span>
                      <span className="amt">{c.index === null ? "понад 10 років" : monthName(addMonths(start, c.index))}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {rec && rec.risks.length > 0 && (
              <>
                <h4 className="sub-h">На що звернути увагу</h4>
                <ul className="bullets risk" style={{ marginBottom: 24 }}>
                  {rec.risks.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </>
            )}
            {rec && rec.tips.length > 0 && (
              <>
                <h4 className="sub-h">Поради</h4>
                <ul className="bullets tip">
                  {rec.tips.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      {tab === "money" && (
        <div>
          <AllocationChart rows={plan.months} />
          <div className="legend">
            <span><i style={{ background: ALLOC_COLORS.living }} />Життя</span>
            <span><i style={{ background: ALLOC_COLORS.travel }} />Дорога</span>
            <span><i style={{ background: ALLOC_COLORS.min }} />Обов&apos;язкові платежі</span>
            <span><i style={{ background: ALLOC_COLORS.extra }} />Дострокові внески</span>
            <span><i style={{ background: ALLOC_COLORS.buffer }} />Подушка</span>
            <span><i style={{ background: ALLOC_COLORS.sink }} />Резерв на заплановані витрати</span>
          </div>
          <div className="table-wrap" style={{ marginTop: 26 }}>
            <table>
              <thead>
                <tr>
                  <th>Місяць</th>
                  <th className="num">Життя</th>
                  <th className="num">Дорога</th>
                  <th className="num">Обов&apos;язкові</th>
                  <th className="num">Дострокові</th>
                  <th className="num">Подушка і резерв</th>
                  <th className="num">Борг після</th>
                </tr>
              </thead>
              <tbody>
                {plan.months.slice(0, 24).map((m) => (
                  <tr key={m.month}>
                    <td>
                      {monthName(m.month)}
                      {m.shortfall > 0 && <span className="tag bad" style={{ marginLeft: 8 }}>бракує {uah(m.shortfall)}</span>}
                    </td>
                    <td className="num">{uah(m.living)}</td>
                    <td className="num">{uah(m.travel)}</td>
                    <td className="num">{uah(m.minTotal)}</td>
                    <td className="num">{uah(m.extraTotal)}</td>
                    <td className="num">{uah(m.toBuffer + m.toSink + m.toPot)}</td>
                    <td className="num">{uah(m.debtEnd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "early" && (
        <div>
          {scen.length === 0 ? (
            <div className="empty">
              <p>Додайте кредити, щоб побачити сценарії повного дострокового погашення.</p>
            </div>
          ) : (
            <>
              <p className="muted" style={{ maxWidth: 720, marginTop: 0 }}>
                Що буде, якщо погасити кредит повністю вже на початку плану: з наявних вільних коштів і подушки. «Економія» — порівняно з обраним планом.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Кредит</th>
                      <th className="num">Сума погашення</th>
                      <th className="num">Відсотки без погашення</th>
                      <th className="num">Звільниться / міс</th>
                      <th className="num">Економія</th>
                      <th>Висновок</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scen.map((s) => (
                      <tr key={s.creditId}>
                        <td>
                          <strong>{s.creditName}</strong>
                          {s.fee > 0 && <div className="muted" style={{ fontSize: 13 }}>комісія {uah(s.fee)}</div>}
                        </td>
                        <td className="num">{uah(s.cost)}</td>
                        <td className="num">{uah(s.remainingInterestIfMinimum)}</td>
                        <td className="num">{uah(s.freedPerMonth)}</td>
                        <td className="num">{s.feasible ? uah(s.netSaving) : "—"}</td>
                        <td>
                          {!s.feasible ? (
                            <span className="tag bad">не вистачає коштів</span>
                          ) : s.netSaving <= 0 ? (
                            <span className="tag">не вигідно зараз</span>
                          ) : s.affordableNow ? (
                            <span className="tag good">вигідно, є кошти</span>
                          ) : (
                            <span className="tag good">вигідно, бракує {uah(s.missing)} зараз</span>
                          )}
                          {s.planCloseIndex !== null && (
                            <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                              за планом закриється: {monthName(addMonths(start, s.planCloseIndex))}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted" style={{ fontSize: 14 }}>
                Повне погашення всіх кредитів одразу потребує {uah(debt + input.credits.reduce((s, c) => s + (c.balance * c.prepayFeePct) / 100, 0))}; за планом ви дійдете до цього{" "}
                {plan.debtFreeIndex === null ? "не раніше ніж через 10 років" : `до ${formatDate(plan.months[plan.debtFreeIndex].payments.at(-1)?.date ?? `${plan.months[plan.debtFreeIndex].month}-28`)}`}.
              </p>
            </>
          )}
        </div>
      )}

      {tab === "compare" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Сценарій</th>
                <th className="num">Відсотки + комісії</th>
                <th className="num">Без боргів через</th>
                <th className="num">Подушка (24 міс.)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => {
                const sel = c.strategy.id === plan.strategy.id;
                return (
                  <tr key={c.strategy.id} className={`click ${sel ? "sel" : ""}`} onClick={() => onSelect(c.strategy.id)}>
                    <td>
                      {c.label}
                      {rec && c.strategy.id === rec.chosenId && <span className="tag good" style={{ marginLeft: 8 }}>рекомендовано</span>}
                      {c.shortfallMonths > 0 && <span className="tag bad" style={{ marginLeft: 8 }}>бракує коштів</span>}
                    </td>
                    <td className="num">{uah(c.totalInterest + c.totalFees)}</td>
                    <td className="num">{c.debtFreeIndex === null ? "> 10 років" : monthsText(c.debtFreeIndex + 1)}</td>
                    <td className="num">{uah(c.months[Math.min(23, c.months.length - 1)]?.bufferEnd ?? 0)}</td>
                    <td>{sel ? <span className="tag good">показано</span> : <span className="tag">показати</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: 14 }}>
            Натисніть рядок, щоб переглянути платежі й графіки іншого сценарію.
          </p>
        </div>
      )}
    </section>
  );
}
