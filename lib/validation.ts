import { z } from "zod"
import { isISODate } from "./dates"
import { MAX_CENTS, parseMoney } from "./money"

const id = z.string().min(1).max(64)

const amount = z
  .string()
  .max(32)
  .transform((value, ctx) => {
    const cents = parseMoney(value)
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: "custom", message: "Enter an amount above $0, like 42.50" })
      return z.NEVER
    }
    if (cents > MAX_CENTS) {
      ctx.addIssue({ code: "custom", message: "Amounts are limited to $10,000,000" })
      return z.NEVER
    }
    return cents
  })

const date = z
  .string()
  .refine(isISODate, "Enter a valid date")
  .refine((value) => value >= "1970-01-01" && value <= "2100-12-31", "Enter a valid date")

export const transactionInput = z.object({
  description: z.string().trim().min(1, "Add a description").max(200),
  amount,
  date,
  categoryId: id,
})
export type TransactionInput = z.infer<typeof transactionInput>

export const categoryInput = z.object({
  name: z.string().trim().min(1, "Add a name").max(40),
  type: z.enum(["INCOME", "EXPENSE"]),
})
export type CategoryInput = z.infer<typeof categoryInput>

export const budgetInput = z.object({ categoryId: id, amount })
export const idInput = z.object({ id })
export const profileInput = z.object({ name: z.string().trim().min(1, "Add your name").max(80) })
export const roleInput = z.object({ userId: id, role: z.enum(["ADMIN", "MEMBER", "VIEWER"]) })

export const registerInput = z.object({
  name: z.string().trim().min(1, "Add your name").max(80),
  email: z.email("Enter a valid email").max(254).transform((value) => value.toLowerCase()),
  password: z.string().max(200),
})

export const importInput = z.object({
  csv: z.string().max(1_000_000, "Files are limited to 1 MB"),
  mapping: z.object({
    date: z.string().min(1),
    description: z.string().min(1),
    amount: z.string().min(1),
    category: z.string().optional(),
  }),
  /** Some banks export spending as positive numbers. */
  expensesArePositive: z.boolean(),
})
export type ImportInput = z.infer<typeof importInput>

export const transactionFilters = z.object({
  q: z.string().trim().max(100).catch("").default(""),
  category: z.string().max(64).catch("").default(""),
  type: z.enum(["", "INCOME", "EXPENSE"]).catch("").default(""),
  from: z.string().refine(isISODate).or(z.literal("")).catch("").default(""),
  to: z.string().refine(isISODate).or(z.literal("")).catch("").default(""),
  sort: z.enum(["date", "amount"]).catch("date").default("date"),
  dir: z.enum(["asc", "desc"]).catch("desc").default("desc"),
  page: z.coerce.number().int().min(1).max(100_000).catch(1).default(1),
})
export type TransactionFilters = z.infer<typeof transactionFilters>
