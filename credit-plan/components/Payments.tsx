"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatDate } from "@/lib/dates";
import { uah, uid } from "@/lib/format";
import { creditStatus, todayISO } from "@/lib/payments";
import type { PlanInput } from "@/lib/types";
import { NumField, TrashIcon } from "./ui";

type Update = (fn: (i: PlanInput) => PlanInput) => void;
type Kind = "partial" | "full";

export function PaymentsStep({ input, update }: { input: PlanInput; update: Update }) {
  const statuses = useMemo(() => input.credits.map((c) => creditStatus(c, input.payments)), [input.credits, input.payments]);
  const open = statuses.filter((s) => s.current > 0.005);
  const [creditId, setCreditId] = useState<string>("");
  const [kind, setKind] = useState<Kind>("partial");
  const [amount, setAmount] = useState(0);
  const [touched, setTouched] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const selected = statuses.find((s) => s.credit.id === creditId) ?? open[0] ?? null;
  const remaining = selected?.current ?? 0;
  const fullOnly = Boolean(selected?.credit.fullPayoffOnly);

  useEffect(() => {
    if (!open.some((s) => s.credit.id === creditId) && open[0]) setCreditId(open[0].credit.id);
  }, [open, creditId]);

  useEffect(() => {
    if (fullOnly && kind !== "full") setKind("full");
  }, [fullOnly, kind]);

  useEffect(() => {
    if (kind === "full" && !touched) setAmount(Math.round(remaining * 100) / 100);
  }, [kind, remaining, touched, creditId]);

  const pick = (id: string, k: Kind) => {
    setCreditId(id);
    setKind(k);
    setTouched(false);
    setAmount(0);
    setMsg(null);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const save = () => {
    if (!selected) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setMsg({ ok: false, text: "Вкажіть дату платежу." });
    const isFull = fullOnly || kind === "full" || amount >= remaining - 0.005;
    if (!isFull && amount <= 0) return setMsg({ ok: false, text: "Вкажіть суму платежу." });
    const finalAmount = isFull && amount <= 0 ? remaining : amount;
    const rec = { id: uid(), creditId: selected.credit.id, date, amount: finalAmount, kind: (isFull ? "full" : "partial") as Kind };
    update((i) => ({ ...i, payments: [...i.payments, rec] }));
    setMsg({
      ok: true,
      text: isFull
        ? `Кредит «${selected.credit.name}» погашено повністю ${formatDate(date)}.`
        : `Записано платіж ${uah(finalAmount)} за ${formatDate(date)}. Залишок: ${uah(Math.max(0, remaining - finalAmount))}.`,
    });
    setTouched(false);
    setAmount(0);
  };

  const remove = (id: string) => update((i) => ({ ...i, payments: i.payments.filter((p) => p.id !== id) }));
  const journal = [...input.payments].sort((a, b) => b.date.localeCompare(a.date));
  const nameOf = (id: string) => input.credits.find((c) => c.id === id)?.name || "Кредит";
  const asFull = kind === "partial" && selected && amount >= remaining - 0.005 && amount > 0;

  return (
    <section className="panel" aria-labelledby="t-pay">
      <div className="panel-title">
        <h3 id="t-pay">Платежі</h3>
        <span>внести суму та дату</span>
      </div>
      <p className="panel-sub">Частковий платіж зменшує залишок боргу; повне погашення закриває кредит. План одразу перераховується від нового залишку.</p>

      {input.credits.length === 0 ? (
        <div className="empty">
          <p>Спершу додайте кредит на кроці «Кредити».</p>
        </div>
      ) : open.length === 0 ? (
        <div className="banner info">Усі кредити погашено. Можна додати новий на кроці «Кредити».</div>
      ) : (
        <div className="quick" ref={formRef}>
          <div className="field">
            <label htmlFor="qc">Кредит</label>
            <div className="input-wrap">
              <select id="qc" value={selected?.credit.id ?? ""} onChange={(e) => pick(e.target.value, kind)}>
                {open.map((s) => (
                  <option key={s.credit.id} value={s.credit.id}>
                    {s.credit.name || "Кредит"} — залишок {uah(s.current)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Тип</label>
            <div className="seg" role="group" aria-label="Тип платежу">
              <button type="button" aria-pressed={kind === "partial"} disabled={fullOnly} title={fullOnly ? "Цей кредит закривається лише повністю" : undefined} onClick={() => { setKind("partial"); setTouched(false); setAmount(0); }}>
                Частковий платіж
              </button>
              <button type="button" aria-pressed={kind === "full"} onClick={() => { setKind("full"); setTouched(false); }}>
                Повне погашення
              </button>
            </div>
          </div>
          {fullOnly && (
            <div className="quick-note">Цей кредит закривається лише повністю — часткові платежі недоступні.</div>
          )}
          <NumField
            label={kind === "full" ? "Сума погашення" : "Сума платежу"}
            value={amount}
            decimals
            onChange={(n) => { setAmount(n); setTouched(true); }}
            hint={kind === "full" ? `Залишок боргу: ${uah(remaining)} (можна змінити, якщо банк порахував інакше)` : `Залишок боргу: ${uah(remaining)}`}
          />
          <div className="field">
            <label htmlFor="qd">Дата</label>
            <div className="input-wrap">
              <input id="qd" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          <div className="quick-actions">
            <button className="btn" onClick={save}>
              {kind === "full" ? "Записати повне погашення" : "Записати платіж"}
            </button>
            {asFull && <span className="muted">Сума покриває весь залишок — буде записано як повне погашення.</span>}
            {msg && (
              <span role="status" className={msg.ok ? "ok-msg" : "err-msg"}>
                {msg.text}
              </span>
            )}
          </div>
        </div>
      )}

      {statuses.length > 0 && (
        <>
          <div className="section-label">Стан кредитів</div>
          <div className="rows">
            {statuses.map((s) => {
              const done = s.current <= 0.005;
              const pct = s.initial > 0 ? Math.min(100, Math.round(((s.initial - s.current) / s.initial) * 100)) : 100;
              return (
                <div className="row" key={s.credit.id}>
                  <div className="status-head">
                    <div>
                      <strong className="display">{s.credit.name || "Кредит"}</strong>
                      {s.credit.fullPayoffOnly && <span className="tag" style={{ marginLeft: 10 }}>лише повне закриття</span>}
                      <div className="muted" style={{ fontSize: 14 }}>
                        {done
                          ? `Погашено${s.paidOffDate ? ` ${formatDate(s.paidOffDate)}` : ""}`
                          : `Початковий залишок ${uah(s.initial)} · сплачено ${uah(s.paidTotal)}`}
                      </div>
                    </div>
                    <div className="status-right">
                      {done ? <span className="tag good">погашено</span> : <strong className="display">{uah(s.current)}</strong>}
                    </div>
                  </div>
                  <div className="bar" aria-hidden>
                    <i style={{ width: `${pct}%` }} />
                  </div>
                  {!done && (
                    <div className="add-row" style={{ marginTop: 14 }}>
                      {!s.credit.fullPayoffOnly && (
                        <button className="btn ghost small" onClick={() => pick(s.credit.id, "partial")}>
                          + Платіж
                        </button>
                      )}
                      <button className="btn ghost small" onClick={() => pick(s.credit.id, "full")}>
                        Погасити повністю
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="section-label">Журнал платежів</div>
      {journal.length === 0 ? (
        <div className="empty">
          <p>Платежів поки немає. Внесені платежі з&apos;являться тут і збережуться в браузері.</p>
        </div>
      ) : (
        <ul className="list">
          {journal.map((p) => (
            <li key={p.id}>
              <span className="when">{formatDate(p.date)}</span>
              <span className="what">
                <strong>{nameOf(p.creditId)}</strong>
                <span>{p.kind === "full" ? "повне погашення" : "частковий платіж"}</span>
              </span>
              <span className="amt">{uah(p.amount)}</span>
              <button className="icon-btn" onClick={() => remove(p.id)} aria-label="Видалити запис" title="Видалити запис (залишок відновиться)">
                <TrashIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
