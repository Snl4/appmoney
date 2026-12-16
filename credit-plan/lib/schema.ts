import { z } from "zod";

const money = z.number().finite().min(0).max(1e10);
const name = z.string().max(80);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const planInputSchema = z.object({
  settings: z.object({
    cashOnHand: money,
    bufferNow: money,
    bufferTarget: money,
    goal: z.enum(["interest", "cash", "buffer"]),
    startMonth: month,
  }),
  incomes: z
    .array(
      z.object({
        id: z.string().max(40),
        name,
        amount: money,
        month,
        repeat: z.enum(["once", "monthly"]),
      }),
    )
    .max(40)
    .default([]),
  credits: z
    .array(
      z.object({
        id: z.string().max(40),
        name,
        balance: money,
        apr: z.number().finite().min(0).max(500),
        minPayment: money,
        dueDay: z.number().int().min(1).max(31),
        prepayFeePct: z.number().finite().min(0).max(30),
      }),
    )
    .max(30),
  payments: z
    .array(
      z.object({
        id: z.string().max(40),
        creditId: z.string().max(40),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        amount: money,
        kind: z.enum(["partial", "full"]),
      }),
    )
    .max(600)
    .default([]),
  living: z.array(z.object({ id: z.string().max(40), name, amount: money })).max(40),
  travel: z
    .array(
      z.object({
        id: z.string().max(40),
        name,
        amount: money,
        month,
        repeat: z.enum(["once", "monthly"]),
      }),
    )
    .max(40),
});

export const requestSchema = z.object({
  input: planInputSchema,
  inputHash: z.string().max(20),
});
