export type Goal = "interest" | "cash" | "buffer";

export interface Settings {
  cashOnHand: number;
  bufferNow: number;
  bufferTarget: number;
  goal: Goal;
  startMonth: string;
  startDate?: string;
}

export interface IncomeItem {
  id: string;
  name: string;
  amount: number;
  month: string;
  repeat: "once" | "monthly";
  date?: string;
  dateApprox?: boolean;
}

export interface Credit {
  id: string;
  name: string;
  balance: number;
  apr: number;
  minPayment: number;
  dueDay: number;
  prepayFeePct: number;
  fullPayoffOnly: boolean;
  dueDate?: string;
}

export interface LivingItem {
  id: string;
  name: string;
  amount: number;
}

export interface TravelItem {
  id: string;
  name: string;
  amount: number;
  month: string;
  repeat: "once" | "monthly";
}

export interface PaymentRecord {
  id: string;
  creditId: string;
  date: string;
  amount: number;
  kind: "partial" | "full";
}

export interface PlanInput {
  settings: Settings;
  incomes: IncomeItem[];
  credits: Credit[];
  living: LivingItem[];
  travel: TravelItem[];
  payments: PaymentRecord[];
}

export type Order = "avalanche" | "snowball" | "cashflow" | "minimum";
export type BufferMode = "first" | "half" | "none";

export interface Strategy {
  id: string;
  order: Order;
  bufferMode: BufferMode;
}

export interface PaymentLine {
  creditId: string;
  date: string;
  interest: number;
  principal: number;
  minPaid: number;
  extraPaid: number;
  fee: number;
  balanceAfter: number;
  closed: boolean;
  fromReserve?: number;
  mandatoryClose?: boolean;
}

export interface MonthRow {
  index: number;
  month: string;
  income: number;
  living: number;
  travel: number;
  minTotal: number;
  extraTotal: number;
  interest: number;
  toBuffer: number;
  toSink: number;
  sinkEnd: number;
  toPot: number;
  potEnd: number;
  potAdds: Record<string, number>;
  shortfall: number;
  debtEnd: number;
  bufferEnd: number;
  leftover: number;
  payments: PaymentLine[];
}

export interface SimResult {
  strategy: Strategy;
  months: MonthRow[];
  totalInterest: number;
  totalFees: number;
  totalPaid: number;
  debtFreeIndex: number | null;
  closeIndex: Record<string, number | null>;
  shortfallTotal: number;
  shortfallMonths: number;
  bufferGap: number;
  obligations24: number;
  endBuffer: number;
  stuck: boolean;
  score: number;
}

export interface Candidate extends SimResult {
  rank: number;
  label: string;
  short: string;
}

export interface EarlyPayoffScenario {
  creditId: string;
  creditName: string;
  cost: number;
  fee: number;
  remainingInterestIfMinimum: number;
  interestSaved: number;
  netSaving: number;
  freedPerMonth: number;
  affordableNow: boolean;
  feasible: boolean;
  missing: number;
  debtFreeIndexAfter: number | null;
  planCloseIndex: number | null;
}

export interface Warning {
  level: "danger" | "warn" | "info";
  text: string;
}

export interface Recommendation {
  source: "ai" | "local";
  model?: string;
  chosenId: string;
  headline: string;
  explanation: string;
  risks: string[];
  tips: string[];
  generatedAt: string;
  inputHash: string;
  note?: string;
}
