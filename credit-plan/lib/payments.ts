import type { Credit, PaymentRecord, PlanInput } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;

export function todayISO(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export interface CreditStatus {
  credit: Credit;
  initial: number;
  current: number;
  paidTotal: number;
  paidOffDate: string | null;
  records: PaymentRecord[];
}

function sorted(records: PaymentRecord[]): PaymentRecord[] {
  return [...records].sort((a, b) => a.date.localeCompare(b.date));
}

export function creditStatus(credit: Credit, payments: PaymentRecord[]): CreditStatus {
  const records = sorted(payments.filter((p) => p.creditId === credit.id));
  let bal = Math.max(0, credit.balance);
  let paidOffDate: string | null = null;
  let paidTotal = 0;
  for (const p of records) {
    paidTotal += p.amount;
    if (p.kind === "full") {
      bal = 0;
      paidOffDate = p.date;
    } else {
      bal = Math.max(0, bal - p.amount);
      if (bal <= 0.005 && !paidOffDate) paidOffDate = p.date;
    }
  }
  return { credit, initial: credit.balance, current: r2(bal), paidTotal: r2(paidTotal), paidOffDate: bal <= 0.005 ? paidOffDate : null, records };
}

export function applyPayments(input: PlanInput): PlanInput {
  const payments = input.payments ?? [];
  if (payments.length === 0) return input;
  return {
    ...input,
    credits: input.credits.map((c) => ({ ...c, balance: creditStatus(c, payments).current })),
  };
}
