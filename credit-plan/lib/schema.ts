import { z } from "zod";

const money = z.number().finite().min(0).max(1e10);
const name = z.string().max(80);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const settingsSchema = z.object({
  cashOnHand: money,
  bufferNow: money,
  bufferTarget: money,
  goal: z.enum(["interest", "cash", "buffer"]),
  startMonth: month,
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const incomeSchema = z.object({
  id: z.string().max(40),
  name,
  amount: money,
  month,
  repeat: z.enum(["once", "monthly"]),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dateApprox: z.boolean().optional(),
});

export const creditSchema = z.object({
  id: z.string().max(40),
  name,
  balance: money,
  apr: z.number().finite().min(0).max(500),
  minPayment: money,
  dueDay: z.number().int().min(1).max(31),
  prepayFeePct: z.number().finite().min(0).max(30),
  fullPayoffOnly: z.boolean().default(false),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const paymentSchema = z.object({
  id: z.string().max(40),
  creditId: z.string().max(40),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: money,
  kind: z.enum(["partial", "full"]),
});

export const livingSchema = z.object({ id: z.string().max(40), name, amount: money });

export const travelSchema = z.object({
  id: z.string().max(40),
  name,
  amount: money,
  month,
  repeat: z.enum(["once", "monthly"]),
});

export const planInputSchema = z.object({
  settings: settingsSchema,
  incomes: z.array(incomeSchema).max(40).default([]),
  credits: z.array(creditSchema).max(30),
  payments: z.array(paymentSchema).max(600).default([]),
  living: z.array(livingSchema).max(40),
  travel: z.array(travelSchema).max(40),
});

export const requestSchema = z.object({
  input: planInputSchema,
  inputHash: z.string().max(20),
});
