"use client";

import { incomeInMonth, livingTotal, planStartDate, recurringIncome, totalMinPayments } from "@/lib/calc";
import { creditStatus } from "@/lib/payments";
import { addMonths, currentMonth, formatDate, monthName } from "@/lib/dates";
import { uah, uid } from "@/lib/format";
import type { Credit, Goal, IncomeItem, LivingItem, PlanInput, TravelItem } from "@/lib/types";
import { DateField, NumField, TextField, TrashIcon } from "./ui";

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
      <p className="panel-sub">Усі надходження, наявні кошти та подушка безпеки — основа, від якої рахується кожен місяць плану.</p>
      <IncomePanel input={input} update={update} />
      <div className="section-label">Наявні кошти та подушка</div>
      <div className="fields">
        <NumField label="Вільні кошти зараз" value={s.cashOnHand} onChange={(n) => set({ cashOnHand: n })} hint="Можна одразу спрямувати в борги" />
        <NumField label="Поточна подушка безпеки" value={s.bufferNow} onChange={(n) => set({ bufferNow: n })} hint="Резерв, який не чіпаємо без потреби" />
        <NumField label="Цільова подушка" value={s.bufferTarget} onChange={(n) => set({ bufferTarget: n })} hint="До якої суми її варто довести" />
        <DateField
          label="Початок плану (з якого дня)"
          value={planStartDate(s)}
          onChange={(v) => v && set({ startDate: v, startMonth: v.slice(0, 7) })}
          hint="Платежі й надходження до цього дня вважаємо вже зробленими"
        />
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
        { id: uid(), name: `Кредит ${i.credits.length + 1}`, balance: 0, apr: 0, minPayment: 0, dueDay: 10, prepayFeePct: 0, fullPayoffOnly: false },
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
            <label className="check">
              <input type="checkbox" checked={c.fullPayoffOnly} onChange={(e) => setCredit(c.id, { fullPayoffOnly: e.target.checked })} />
              <span>
                <b>Лише повне закриття</b> — без щомісячних платежів
                <small>Кредит не має графіка платежів: план збиратиме гроші й закриє його одним платежем. Якщо вказати дату — закриття стає обов'язковим на цю дату.</small>
              </span>
            </label>
            <div className="row-fields">
              <NumField
                label={input.payments.some((p) => p.creditId === c.id) ? "Початковий залишок" : "Залишок боргу"}
                value={c.balance}
                onChange={(n) => setCredit(c.id, { balance: n })}
                hint={input.payments.some((p) => p.creditId === c.id) ? `Зараз після платежів: ${uah(creditStatus(c, input.payments).current)}` : undefined}
              />
              <NumField label="Ставка річних" unit="%" decimals value={c.apr} max={500} onChange={(n) => setCredit(c.id, { apr: n })} />
              {!c.fullPayoffOnly && <NumField label="Мін. платіж / міс" value={c.minPayment} onChange={(n) => setCredit(c.id, { minPayment: n })} />}
              <DateField
                label={c.fullPayoffOnly ? "Закрити до (дата, за бажанням)" : "Найближчий платіж (дата)"}
                value={c.dueDate ?? ""}
                onChange={(v) => setCredit(c.id, v ? { dueDate: v, dueDay: Math.max(1, Math.min(31, Number(v.slice(8, 10)) || c.dueDay)) } : { dueDate: undefined })}
                hint={
                  c.fullPayoffOnly
                    ? c.dueDate
                      ? "Закриття на цю дату обов'язкове: його не можна перенести, план рахує його як обов'язковий платіж"
                      : "Без дати план закриє кредит, щойно назбирає суму"
                    : c.dueDate
                      ? `Далі платіж щомісяця ${c.dueDate.slice(8, 10)}-го числа`
                      : `Не вказано — платіж щомісяця ${c.dueDay}-го числа`
                }
              />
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
          Лишається після життя <b>{uah(recurringIncome(input) - livingTotal(input))}</b>
        </span>
      </div>
    </section>
  );
}

function IncomePanel({ input, update }: { input: PlanInput; update: Update }) {
  const startDay = planStartDate(input.settings);
  const setItem = (id: string, patch: Partial<IncomeItem>) =>
    update((i) => ({ ...i, incomes: i.incomes.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const setDate = (id: string, date: string) => {
    if (!date) return;
    setItem(id, { date, month: date.slice(0, 7), dateApprox: false });
  };
  const add = (repeat: IncomeItem["repeat"]) =>
    update((i) => {
      const d = planStartDate(i.settings);
      return {
        ...i,
        incomes: [
          ...i.incomes,
          { id: uid(), name: repeat === "monthly" ? "Зарплата" : "Разове надходження", amount: 0, month: d.slice(0, 7), date: d, repeat },
        ],
      };
    });
  const remove = (id: string) => update((i) => ({ ...i, incomes: i.incomes.filter((x) => x.id !== id) }));
  const monthly = recurringIncome(input);
  const once = input.incomes.filter((x) => x.repeat === "once").reduce((s, x) => s + x.amount, 0);
  const startMonth = startDay.slice(0, 7);
  return (
    <div className="income-panel" aria-labelledby="t-income">
      <div className="section-label" id="t-income" style={{ marginTop: 6 }}>
        Отримаю кошти
      </div>
      <p className="muted" style={{ margin: "-6px 0 16px", maxWidth: 680 }}>
        Додайте кожне надходження з точною датою — план розкладе платежі за днями. <b>Щомісяця</b> — повторюється цього числа кожного місяця, починаючи з обраної дати;{" "}
        <b>Одноразово</b> — лише в цей день. Надходження до дати початку плану вважаємо вже отриманими (вони мають бути у «Вільних коштах зараз»).
      </p>
      <div className="rows">
        {input.incomes.map((x) => (
          <div className="row" key={x.id}>
            <div className="row-head">
              <TextField value={x.name} onChange={(v) => setItem(x.id, { name: v })} placeholder="Джерело (зарплата, премія…)" />
              <button className="icon-btn" onClick={() => remove(x.id)} aria-label={`Видалити ${x.name}`}>
                <TrashIcon />
              </button>
            </div>
            <div className="row-fields">
              <NumField label="Сума" value={x.amount} onChange={(n) => setItem(x.id, { amount: n })} />
              <DateField
                label={x.repeat === "monthly" ? "Перше надходження (дата)" : "Дата надходження"}
                value={x.date ?? `${x.month}-28`}
                onChange={(v) => setDate(x.id, v)}
                hint={
                  x.dateApprox
                    ? "Дату перенесено зі старих даних орієнтовно — уточніть"
                    : x.repeat === "monthly"
                      ? `Далі щомісяця ${Number((x.date ?? `${x.month}-28`).slice(8, 10))}-го числа`
                      : undefined
                }
              />
              <div className="field">
                <label>Як часто</label>
                <div className="seg" role="group" aria-label="Як часто">
                  <button type="button" aria-pressed={x.repeat === "monthly"} onClick={() => setItem(x.id, { repeat: "monthly" })}>
                    Щомісяця
                  </button>
                  <button type="button" aria-pressed={x.repeat === "once"} onClick={() => setItem(x.id, { repeat: "once" })}>
                    Одноразово
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      {input.incomes.length === 0 && (
        <div className="empty">
          <p>Поки що жодного надходження. Додайте дохід, щоб план мав на що спиратися.</p>
        </div>
      )}
      <div className="add-row">
        <button className="btn ghost" onClick={() => add("monthly")}>
          + Щомісячний дохід (зарплата)
        </button>
        <button className="btn ghost" onClick={() => add("once")}>
          + Разове надходження на дату
        </button>
      </div>
      {input.incomes.length > 0 && (
        <div className="totalbar">
          <span>
            Щомісяця <b>{uah(monthly)}</b>
          </span>
          {once > 0 && (
            <span>
              Разових <b>{uah(once)}</b>
            </span>
          )}
          <span>
            Від {formatDate(startDay)} до кінця місяця <b>{uah(incomeInMonth(input, startMonth, startDay))}</b>
          </span>
        </div>
      )}
    </div>
  );
}
