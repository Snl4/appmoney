"use client";

import { livingTotal, totalMinPayments } from "@/lib/calc";
import { creditStatus } from "@/lib/payments";
import { addMonths, currentMonth, monthName } from "@/lib/dates";
import { uah, uid } from "@/lib/format";
import type { Credit, Goal, LivingItem, PlanInput, TravelItem } from "@/lib/types";
import { NumField, TextField, TrashIcon } from "./ui";

type Update = (fn: (i: PlanInput) => PlanInput) => void;

const GOALS: { id: Goal; title: string; text: string }[] = [
  { id: "interest", title: "Менше відсотків", text: "Максимально швидко гасити найдорожчі борги, щоб переплатити якнайменше." },
  { id: "cash", title: "Вільні гроші раніше", text: "Першими закривати кредити, що забирають найбільше щомісячного платежу." },
  { id: "buffer", title: "Зберегти подушку", text: "Спершу фінансова безпека, потім дострокові внески." },
];

export function MoneyStep({ input, update }: { input: PlanInput; update: Update }) {
  const s = input.settings;
  const set = (patch: Partial<PlanInput["settings"]>) => update((i) => ({ ...i, settings: { ...i.settings, ...patch } }));
  return (
    <section className="panel" aria-labelledby="t-money">
      <div className="panel-title">
        <h3 id="t-money">Гроші</h3>
        <span>скільки ви маєте</span>
      </div>
      <p className="panel-sub">Місячний дохід, наявні кошти та подушка безпеки — основа, від якої рахується кожен місяць плану.</p>
      <div className="fields">
        <NumField label="Дохід на місяць (на руки)" value={s.monthlyIncome} onChange={(n) => set({ monthlyIncome: n })} />
        <NumField label="Вільні кошти зараз" value={s.cashOnHand} onChange={(n) => set({ cashOnHand: n })} hint="Можна одразу спрямувати в борги" />
        <NumField label="Поточна подушка безпеки" value={s.bufferNow} onChange={(n) => set({ bufferNow: n })} hint="Резерв, який не чіпаємо без потреби" />
        <NumField label="Цільова подушка" value={s.bufferTarget} onChange={(n) => set({ bufferTarget: n })} hint="До якої суми її варто довести" />
        <div className="field">
          <label htmlFor="start">Початок плану</label>
          <div className="input-wrap">
            <input id="start" type="month" value={s.startMonth} onChange={(e) => e.target.value && set({ startMonth: e.target.value })} />
          </div>
          <span className="hint">Перший місяць розрахунку: {monthName(s.startMonth)}</span>
        </div>
      </div>

      <div className="section-label">Чого ви хочете найбільше</div>
      <div className="goal-grid" role="group" aria-label="Мета">
        {GOALS.map((g) => (
          <button key={g.id} className="goal" aria-pressed={s.goal === g.id} onClick={() => set({ goal: g.id })}>
            <strong>{g.title}</strong>
            <span>{g.text}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function CreditsStep({ input, update }: { input: PlanInput; update: Update }) {
  const setCredit = (id: string, patch: Partial<Credit>) =>
    update((i) => ({ ...i, credits: i.credits.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const add = () =>
    update((i) => ({
      ...i,
      credits: [
        ...i.credits,
        { id: uid(), name: `Кредит ${i.credits.length + 1}`, balance: 0, apr: 0, minPayment: 0, dueDay: 10, prepayFeePct: 0 },
      ],
    }));
  const remove = (id: string) =>
    update((i) => ({ ...i, credits: i.credits.filter((c) => c.id !== id), payments: i.payments.filter((p) => p.creditId !== id) }));
  return (
    <section className="panel" aria-labelledby="t-credits">
      <div className="panel-title">
        <h3 id="t-credits">Кредити</h3>
        <span>що і коли платити</span>
      </div>
      <p className="panel-sub">Залишок боргу, річна ставка, обов&apos;язковий платіж і день місяця, коли він списується. Комісію за дострокове погашення вкажіть, якщо банк її бере.</p>
      <div className="rows">
        {input.credits.map((c) => (
          <div className="row" key={c.id}>
            <div className="row-head">
              <TextField value={c.name} onChange={(v) => setCredit(c.id, { name: v })} placeholder="Назва кредиту" />
              <button className="icon-btn" onClick={() => remove(c.id)} aria-label={`Видалити ${c.name}`}>
                <TrashIcon />
              </button>
            </div>
            <div className="row-fields">
              <NumField
                label={input.payments.some((p) => p.creditId === c.id) ? "Початковий залишок" : "Залишок боргу"}
                value={c.balance}
                onChange={(n) => setCredit(c.id, { balance: n })}
                hint={input.payments.some((p) => p.creditId === c.id) ? `Зараз після платежів: ${uah(creditStatus(c, input.payments).current)}` : undefined}
              />
              <NumField label="Ставка річних" unit="%" decimals value={c.apr} max={500} onChange={(n) => setCredit(c.id, { apr: n })} />
              <NumField label="Мін. платіж / міс" value={c.minPayment} onChange={(n) => setCredit(c.id, { minPayment: n })} />
              <NumField label="День платежу" unit="число" min={1} max={31} value={c.dueDay} onChange={(n) => setCredit(c.id, { dueDay: Math.max(1, Math.round(n)) })} />
              <NumField label="Комісія за дострокове" unit="%" decimals max={30} value={c.prepayFeePct} onChange={(n) => setCredit(c.id, { prepayFeePct: n })} />
            </div>
          </div>
        ))}
      </div>
      {input.credits.length === 0 && (
        <div className="empty">
          <p>Додайте кредити, картки чи розстрочки — по одному рядку на кожен.</p>
        </div>
      )}
      <div className="add-row">
        <button className="btn ghost" onClick={add}>
          + Додати кредит
        </button>
      </div>
      {input.credits.length > 0 && (
        <div className="totalbar">
          <span>
            Загальний борг <b>{uah(input.credits.reduce((sum, c) => sum + creditStatus(c, input.payments).current, 0))}</b>
          </span>
          <span>
            Обов&apos;язкові платежі <b>{uah(totalMinPayments(input.credits))}</b> / міс
          </span>
        </div>
      )}
    </section>
  );
}

export function TravelStep({ input, update }: { input: PlanInput; update: Update }) {
  const setItem = (id: string, patch: Partial<TravelItem>) =>
    update((i) => ({ ...i, travel: i.travel.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  const add = (repeat: TravelItem["repeat"]) =>
    update((i) => ({
      ...i,
      travel: [
        ...i.travel,
        {
          id: uid(),
          name: repeat === "monthly" ? "Щомісячні поїздки" : "Поїздка",
          amount: 0,
          month: repeat === "monthly" ? i.settings.startMonth || currentMonth() : addMonths(i.settings.startMonth || currentMonth(), 2),
          repeat,
        },
      ],
    }));
  const remove = (id: string) => update((i) => ({ ...i, travel: i.travel.filter((t) => t.id !== id) }));
  return (
    <section className="panel" aria-labelledby="t-travel">
      <div className="panel-title">
        <h3 id="t-travel">Дорога</h3>
        <span>подорожі та поїздки</span>
      </div>
      <p className="panel-sub">Відпустки, квитки, пальне, проїзд. Разові витрати прив&apos;язуються до місяця, щомісячні діють від обраного місяця.</p>
      <div className="rows">
        {input.travel.map((t) => (
          <div className="row" key={t.id}>
            <div className="row-head">
              <TextField value={t.name} onChange={(v) => setItem(t.id, { name: v })} placeholder="Куди / на що" />
              <button className="icon-btn" onClick={() => remove(t.id)} aria-label={`Видалити ${t.name}`}>
                <TrashIcon />
              </button>
            </div>
            <div className="row-fields">
              <NumField label={t.repeat === "monthly" ? "Сума щомісяця" : "Сума"} value={t.amount} onChange={(n) => setItem(t.id, { amount: n })} />
              <div className="field">
                <label>{t.repeat === "monthly" ? "Починаючи з" : "Місяць"}</label>
                <div className="input-wrap">
                  <input type="month" value={t.month} onChange={(e) => e.target.value && setItem(t.id, { month: e.target.value })} />
                </div>
              </div>
              <div className="field">
                <label>Повторюваність</label>
                <div className="input-wrap">
                  <select value={t.repeat} onChange={(e) => setItem(t.id, { repeat: e.target.value as TravelItem["repeat"] })}>
                    <option value="once">Одноразово</option>
                    <option value="monthly">Щомісяця</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      {input.travel.length === 0 && (
        <div className="empty">
          <p>Поїздок не заплановано. Додайте відпустку чи регулярні витрати на дорогу.</p>
        </div>
      )}
      <div className="add-row">
        <button className="btn ghost" onClick={() => add("once")}>
          + Разова поїздка
        </button>
        <button className="btn ghost" onClick={() => add("monthly")}>
          + Щомісячна дорога
        </button>
      </div>
    </section>
  );
}

export function LivingStep({ input, update }: { input: PlanInput; update: Update }) {
  const setItem = (id: string, patch: Partial<LivingItem>) =>
    update((i) => ({ ...i, living: i.living.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  const add = (name = "") => update((i) => ({ ...i, living: [...i.living, { id: uid(), name, amount: 0 }] }));
  const remove = (id: string) => update((i) => ({ ...i, living: i.living.filter((l) => l.id !== id) }));
  const presets = ["Житло та комуналка", "Продукти", "Транспорт", "Зв'язок", "Здоров'я", "Діти"];
  const unused = presets.filter((p) => !input.living.some((l) => l.name === p));
  return (
    <section className="panel" aria-labelledby="t-living">
      <div className="panel-title">
        <h3 id="t-living">Життя</h3>
        <span>щомісячні витрати</span>
      </div>
      <p className="panel-sub">Усе, без чого місяць не обходиться. Ці гроші план резервує першими — до кредитів.</p>
      <div className="rows">
        {input.living.map((l) => (
          <div className="row" key={l.id}>
            <div className="row-head" style={{ marginBottom: 0 }}>
              <TextField value={l.name} onChange={(v) => setItem(l.id, { name: v })} placeholder="Стаття витрат" />
              <div style={{ width: 190, flex: "none" }}>
                <NumField label="" value={l.amount} onChange={(n) => setItem(l.id, { amount: n })} unit="₴ / міс" />
              </div>
              <button className="icon-btn" onClick={() => remove(l.id)} aria-label={`Видалити ${l.name}`}>
                <TrashIcon />
              </button>
            </div>
          </div>
        ))}
      </div>
      {input.living.length === 0 && (
        <div className="empty">
          <p>Додайте статті витрат — або оберіть із підказок нижче.</p>
        </div>
      )}
      <div className="add-row">
        {unused.slice(0, 4).map((p) => (
          <button key={p} className="btn ghost small" onClick={() => add(p)}>
            + {p}
          </button>
        ))}
        <button className="btn ghost small" onClick={() => add("")}>
          + Інше
        </button>
      </div>
      <div className="totalbar">
        <span>
          Разом на життя <b>{uah(livingTotal(input))}</b> / міс
        </span>
        <span>
          Лишається після життя <b>{uah(input.settings.monthlyIncome - livingTotal(input))}</b>
        </span>
      </div>
    </section>
  );
}
