import test from "node:test";
import assert from "node:assert/strict";
import { buildCandidates, simulate, validate, earlyPayoffScenarios } from "./calc";
import { sampleInput } from "./sample";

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
  input.settings.monthlyIncome = 20000;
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
