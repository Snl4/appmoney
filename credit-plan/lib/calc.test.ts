import test from "node:test";
import assert from "node:assert/strict";
import { buildCandidates, simulate, validate, earlyPayoffScenarios } from "./calc";
import { sampleInput as rawSample } from "./sample";

function sampleInput() {
  const i = rawSample();
  i.settings.startDate = `${i.settings.startMonth}-01`;
  i.incomes = i.incomes.map((x) => ({ ...x, date: `${x.month}-${x.repeat === "monthly" ? "05" : "15"}`, month: x.month.slice(0, 7) }));
  return i;
}

test("avalanche beats minimum on interest", () => {
  const input = sampleInput();
  const c = buildCandidates(input);
  const min = c.find((x) => x.strategy.order === "minimum")!;
  const best = c[0];
  assert.ok(best.totalInterest < min.totalInterest);
  assert.equal(best.shortfallTotal, 0);
  assert.notEqual(best.debtFreeIndex, null);
  console.log(c.map((x) => `${x.short} int=${Math.round(x.totalInterest)} free=${x.debtFreeIndex} score=${Math.round(x.score)}`).join("\n"));
});

test("balance conserved: payments reduce debt", () => {
  const input = sampleInput();
  const r = simulate(input, { id: "a", order: "avalanche", bufferMode: "none" });
  const principal = r.months.flatMap((m) => m.payments).reduce((s, p) => s + p.principal, 0);
  const debt = input.credits.reduce((s, c) => s + c.balance, 0);
  assert.ok(Math.abs(principal - debt) < 1, `principal ${principal} vs debt ${debt}`);
});

test("early payoff scenarios", () => {
  const input = sampleInput();
  const best = buildCandidates(input)[0];
  const s = earlyPayoffScenarios(input, best);
  assert.equal(s.length, input.credits.length);
  console.log(s.map((x) => `${x.creditName} cost=${x.cost} net=${x.netSaving} aff=${x.affordableNow}`).join("\n"));
});

test("warnings when income too low", () => {
  const input = sampleInput();
  input.incomes = [{ id: "x", name: "x", amount: 20000, month: input.settings.startMonth, repeat: "monthly" }];
  assert.ok(validate(input).some((w) => w.level === "danger"));
});

test("sinking fund prevents buffer drain in travel month", () => {
  const input = sampleInput();
  const best = buildCandidates(input)[0];
  const travelRow = best.months.find((m) => m.travel >= 18000)!;
  assert.equal(travelRow.shortfall, 0);
  const prev = best.months[travelRow.index - 1];
  assert.ok(travelRow.bufferEnd >= prev.bufferEnd - 1, "buffer should not be drained");
});

import { applyPayments, creditStatus } from "./payments";

test("partial and full payments change balances", () => {
  const input = sampleInput();
  input.payments = [
    { id: "a", creditId: "c1", date: "2026-12-01", amount: 8000, kind: "partial" },
    { id: "b", creditId: "c3", date: "2026-12-02", amount: 21000, kind: "full" },
  ];
  const eff = applyPayments(input);
  assert.equal(eff.credits.find((c) => c.id === "c1")!.balance, 40000);
  assert.equal(eff.credits.find((c) => c.id === "c3")!.balance, 0);
  const st = creditStatus(input.credits[2], input.payments);
  assert.equal(st.paidOffDate, "2026-12-02");
  const best = buildCandidates(eff)[0];
  assert.equal(best.closeIndex["c3"], 0);
});

import { incomeInMonth, recurringIncome } from "./calc";
import { addMonths } from "./dates";

test("multiple income sources: monthly + one-off", () => {
  const input = sampleInput();
  const start = input.settings.startMonth;
  assert.equal(recurringIncome(input), 62000);
  assert.equal(incomeInMonth(input, start), 62000);
  assert.equal(incomeInMonth(input, addMonths(start, 2)), 77000);
  const base = buildCandidates(input)[0];
  input.incomes = input.incomes.filter((i) => i.repeat === "monthly");
  const noBonus = buildCandidates(input)[0];
  assert.ok(base.totalInterest <= noBonus.totalInterest);
});

test("full-payoff-only credit: no scheduled payments, saves up and closes in one go", () => {
  const input = sampleInput();
  input.credits.push({ id: "fp", name: "Позика від друга", balance: 50000, apr: 0, minPayment: 5000, dueDay: 10, prepayFeePct: 0, fullPayoffOnly: true });
  const cands = buildCandidates(input);
  for (const c of cands) {
    for (const m of c.months) {
      const line = m.payments.find((p) => p.creditId === "fp");
      if (line && !line.closed) assert.equal(line.minPaid, 0);
    }
  }
  const best = cands[0];
  const idx = best.closeIndex["fp"];
  assert.notEqual(idx, null);
  const closing = best.months[idx as number].payments.find((p) => p.creditId === "fp")!;
  assert.equal(closing.minPaid, 0);
  assert.ok(Math.abs(closing.extraPaid - 50000) < 1);
  assert.ok(best.months.some((m) => (m.potAdds["fp"] ?? 0) > 0) || idx === 0);
  assert.equal(best.shortfallTotal, 0);
});

import { parseStored } from "./store";

test("stored data: salvage keeps good records, migration keeps old data", () => {
  const good = { v: 1, input: { ...sampleInput() }, recommendation: null, selectedId: null, isSample: false, updatedAt: "x" };
  const broken = JSON.parse(JSON.stringify(good));
  broken.input.credits.push({ id: "bad", name: "x", balance: -5, apr: 1, minPayment: 1, dueDay: 99, prepayFeePct: 0 });
  broken.input.payments.push({ id: "bp", creditId: "c1", date: "oops", amount: 1, kind: "partial" });
  const r = parseStored(JSON.stringify(broken))!;
  assert.equal(r.dropped, 2);
  assert.equal(r.state.input.credits.length, sampleInput().credits.length);
  assert.equal(r.state.input.incomes.length, 3);

  const old = JSON.parse(JSON.stringify(good));
  delete old.input.incomes;
  delete old.input.payments;
  old.input.settings.monthlyIncome = 40000;
  old.input.credits = old.input.credits.map((c: any) => {
    const { fullPayoffOnly, ...rest } = c;
    return rest;
  });
  const m = parseStored(JSON.stringify(old))!;
  assert.equal(m.dropped, 0);
  assert.equal(m.state.input.incomes[0].amount, 40000);
  assert.equal(m.state.input.credits[0].fullPayoffOnly, false);
  assert.equal(parseStored("not json"), null);
});

import { addMonths as addM } from "./dates";

test("credit due date: no payments before first due month; payoff-only deadline is met", () => {
  const input = sampleInput();
  const start = input.settings.startMonth;
  input.credits[1].dueDate = `${addM(start, 2)}-15`;
  input.credits[1].dueDay = 15;
  const best = buildCandidates(input)[0];
  for (const m of best.months.slice(0, 2)) {
    const line = m.payments.find((p) => p.creditId === "c2");
    assert.equal(line!.minPaid, 0);
  }
  const third = best.months[2].payments.find((p) => p.creditId === "c2")!;
  assert.ok(third.minPaid > 0);
  assert.equal(third.date, `${addM(start, 2)}-15`);

  const input2 = sampleInput();
  input2.credits.push({ id: "fp", name: "Позика", balance: 30000, apr: 0, minPayment: 0, dueDay: 1, prepayFeePct: 0, fullPayoffOnly: true, dueDate: `${addM(input2.settings.startMonth, 5)}-20` });
  const b2 = buildCandidates(input2).find((c) => c.strategy.id === "avalanche:none")!;
  assert.ok((b2.closeIndex["fp"] as number) <= 5, `closed at ${b2.closeIndex["fp"]}`);
  assert.equal(b2.shortfallTotal, 0);
});

test("mandatory payoff-only closure this month is counted, not deferred; cash identity holds", () => {
  const input = sampleInput();
  const start = input.settings.startMonth;
  input.incomes = [{ id: "i", name: "Дохід", amount: 35000, month: start, repeat: "monthly" }, { id: "o", name: "Разово", amount: 30000, month: start, repeat: "once" }];
  input.settings.bufferTarget = 50000;
  input.settings.cashOnHand = 0;
  input.settings.bufferNow = 0;
  input.credits = [
    { id: "a", name: "A", balance: 10000, apr: 0, minPayment: 0, dueDay: 23, prepayFeePct: 0, fullPayoffOnly: true, dueDate: `${start}-23` },
    { id: "b", name: "B", balance: 9900, apr: 0, minPayment: 0, dueDay: 22, prepayFeePct: 0, fullPayoffOnly: true, dueDate: `${start}-22` },
    { id: "c", name: "C", balance: 5700, apr: 0, minPayment: 1400, dueDay: 2, prepayFeePct: 0, fullPayoffOnly: false, dueDate: `${addM(start, 1)}-02` },
    { id: "d", name: "D", balance: 4600, apr: 0, minPayment: 700, dueDay: 20, prepayFeePct: 0, fullPayoffOnly: false, dueDate: `${start}-20` },
  ];
  input.living = [{ id: "l", name: "", amount: 2600 }];
  input.travel = [{ id: "t", name: "", amount: 6900, month: start, repeat: "monthly" }];
  for (const cand of buildCandidates(input)) {
    const m = cand.months[0];
    const a = m.payments.find((p) => p.creditId === "a")!;
    const b = m.payments.find((p) => p.creditId === "b")!;
    assert.ok(a.closed && b.closed && a.mandatoryClose && b.mandatoryClose, cand.strategy.id);
    assert.equal(a.date, `${start}-23`);
    assert.equal(m.minTotal, 19900 + 700);
    assert.equal(m.shortfall, 0);
    let prev = input.settings.bufferNow;
    for (const row of cand.months) {
      const liquid = row.bufferEnd + row.sinkEnd + row.potEnd;
      if (row.shortfall === 0) {
        const expected = prev + row.income - row.living - row.travel - row.minTotal - row.extraTotal;
        assert.ok(Math.abs(liquid - expected) < 2, `${cand.strategy.id} ${row.month}: liquid ${liquid} vs ${expected}`);
      }
      prev = liquid;
    }
  }
  input.incomes = [{ id: "i", name: "Дохід", amount: 12000, month: start, repeat: "monthly" }];
  const poor = buildCandidates(input)[0];
  assert.ok(poor.months[0].shortfall > 0);
  assert.ok(poor.months[0].payments.find((p) => p.creditId === "a")!.closed);
});

import { buildLedger } from "./ledger";
import type { PlanInput, Credit } from "./types";

function decemberCase(): PlanInput {
  const mk = (id: string, name: string, balance: number, minPayment: number, dueDate?: string, fullPayoffOnly = false): Credit => ({
    id, name, balance, apr: 0, minPayment, dueDay: dueDate ? Number(dueDate.slice(8, 10)) : 10, prepayFeePct: 0, fullPayoffOnly, dueDate,
  });
  return {
    settings: { cashOnHand: 0, bufferNow: 0, bufferTarget: 10000, goal: "cash", startMonth: "2026-12", startDate: "2026-12-16" },
    incomes: [
      { id: "a", name: "Зарплата", amount: 25000, month: "2026-12", date: "2026-12-16", repeat: "once" },
      { id: "b", name: "Надходження", amount: 19000, month: "2026-12", date: "2026-12-22", repeat: "once" },
      { id: "c", name: "Надходження", amount: 30000, month: "2026-12", date: "2026-12-31", repeat: "once" },
      { id: "d", name: "Зарплата", amount: 35000, month: "2027-01", date: "2027-01-16", repeat: "monthly" },
    ],
    credits: [
      mk("c1", "Кредит плюс", 5700, 1400, "2027-01-02"), mk("c2", "First", 5500, 1300, "2027-01-02"), mk("c3", "Selfie", 6800, 1600, "2027-01-14"),
      mk("c4", "Amigo", 1700, 225, "2026-12-20"), mk("c5", "Tengo", 4600, 700, "2026-12-20"), mk("c6", "Click", 5700, 1300, "2027-01-04"),
      mk("c7", "Treba", 4300, 0), mk("c8", "My credit", 3900, 1000, "2026-12-16"), mk("c9", "Pango", 5800, 800, "2026-12-20"),
      mk("c10", "Cresit7", 5500, 1400, "2027-01-11"), mk("c11", "Lehko", 4000, 500, "2026-12-16"), mk("c12", "Starfin", 5200, 1200, "2027-01-05"),
      mk("c13", "Monto", 8000, 2000, "2027-01-13"), mk("c14", "Sloncredit", 7400, 3100, "2027-01-09"),
      mk("f1", "Freestyle", 10000, 0, "2026-12-23", true), mk("f2", "Moneyveo", 9900, 0, "2026-12-22", true),
      { ...mk("c15", "Sun credit", 7300, 2500), dueDay: 11 },
    ],
    payments: [],
    living: [{ id: "l", name: "", amount: 2600 }],
    travel: [{ id: "t", name: "", amount: 6900, month: "2026-12", repeat: "monthly" }],
  };
}

test("december dated-income plan: day ledger matches hand plan", () => {
  const input = decemberCase();
  const best = buildCandidates(input)[0];
  assert.equal(best.strategy.id, "cashflow:first");
  const L = buildLedger(input, best, 0)!;
  assert.equal(L.incomeTotal, 74000);
  assert.equal(L.gaps.length, 0);
  assert.equal(L.endCash, 25200);
  const byTitle = (t: string) => L.events.filter((e) => e.title === t);
  assert.equal(byTitle("Moneyveo")[0].date, "2026-12-22");
  assert.equal(byTitle("Moneyveo")[0].amount, 9900);
  assert.equal(byTitle("Freestyle")[0].date, "2026-12-23");
  assert.equal(byTitle("Sloncredit")[0].amount, 7400);
  assert.equal(byTitle("Sun credit")[0].amount, 7300);
  assert.equal(byTitle("Sun credit")[0].date, "2026-12-31");
  assert.equal(byTitle("Amigo").reduce((s, e) => s + e.amount, 0), 1700);
  assert.equal(L.events.some((e) => e.title === "Sun credit" && e.detail === "платіж за графіком"), false);
  assert.ok(L.events.filter((e) => e.kind !== "income").every((e) => e.balanceAfter >= 0));
  assert.equal(L.endCash, best.months[0].bufferEnd + best.months[0].sinkEnd + best.months[0].potEnd);
  const J = buildLedger(input, best, 1)!;
  assert.equal(J.gaps.length, 0);
  assert.ok(J.events.filter((e) => e.date < "2027-01-16" && e.kind === "payment").reduce((s, e) => s + e.amount, 0) >= 7400);
});

test("incomes before plan start are treated as already received; past payments skipped", () => {
  const input = decemberCase();
  input.incomes.push({ id: "old", name: "Було", amount: 99999, month: "2026-12", date: "2026-12-05", repeat: "once" });
  assert.equal(incomeInMonth(input, "2026-12", "2026-12-16"), 74000);
  const best = buildCandidates(input)[0];
  assert.equal(best.months[0].income, 74000);
  const sun = best.months[0].payments.find((p) => p.creditId === "c15")!;
  assert.equal(sun.minPaid, 0);
});
