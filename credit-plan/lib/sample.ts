import { addDaysISO, addMonths, currentMonth } from "./dates";
import { todayISO } from "./payments";

function nextDue(day: number): string {
  const now = new Date();
  let y = now.getFullYear();
  let m = now.getMonth();
  if (day < now.getDate()) m += 1;
  const d = new Date(y, m, 1);
  y = d.getFullYear();
  m = d.getMonth();
  const last = new Date(y, m + 1, 0).getDate();
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}
import type { PlanInput } from "./types";

export function sampleInput(): PlanInput {
  const start = currentMonth();
  const today = todayISO();
  return {
    settings: {
      cashOnHand: 25000,
      bufferNow: 15000,
      bufferTarget: 40000,
      goal: "interest",
      startMonth: start,
    },
    incomes: [
      { id: "i1", name: "Зарплата", amount: 52000, month: today.slice(0, 7), date: today, repeat: "monthly" },
      { id: "i2", name: "Підробіток", amount: 10000, month: addDaysISO(today, 3).slice(0, 7), date: addDaysISO(today, 3), repeat: "monthly" },
      { id: "i3", name: "Премія", amount: 15000, month: addMonths(start, 2), date: `${addMonths(start, 2)}-15`, repeat: "once" },
    ],
    credits: [
      { id: "c1", name: "Кредитна картка", balance: 48000, apr: 42, minPayment: 2400, dueDay: 5, dueDate: nextDue(5), prepayFeePct: 0, fullPayoffOnly: false },
      { id: "c2", name: "Споживчий кредит", balance: 135000, apr: 28, minPayment: 6200, dueDay: 15, dueDate: nextDue(15), prepayFeePct: 1, fullPayoffOnly: false },
      { id: "c3", name: "Розстрочка на техніку", balance: 21000, apr: 0, minPayment: 3500, dueDay: 20, dueDate: nextDue(20), prepayFeePct: 0, fullPayoffOnly: false },
      { id: "c4", name: "Автокредит", balance: 320000, apr: 17, minPayment: 9800, dueDay: 25, dueDate: nextDue(25), prepayFeePct: 2, fullPayoffOnly: false },
    ],
    living: [
      { id: "l1", name: "Оренда та комуналка", amount: 14000 },
      { id: "l2", name: "Продукти", amount: 9000 },
      { id: "l3", name: "Транспорт і зв'язок", amount: 3500 },
      { id: "l4", name: "Інше щоденне", amount: 4500 },
    ],
    payments: [{ id: "p1", creditId: "c1", date: todayISO(), amount: 3000, kind: "partial" }],
    travel: [
      { id: "t1", name: "Відпустка в Карпатах", amount: 18000, month: addMonths(start, 3), repeat: "once" },
      { id: "t2", name: "Паливо на поїздки до родини", amount: 2500, month: start, repeat: "monthly" },
    ],
  };
}

export function emptyInput(): PlanInput {
  return {
    settings: {
      cashOnHand: 0,
      bufferNow: 0,
      bufferTarget: 0,
      goal: "interest",
      startMonth: currentMonth(),
    },
    incomes: [],
    credits: [],
    living: [],
    travel: [],
    payments: [],
  };
}
