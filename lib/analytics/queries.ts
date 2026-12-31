import { Prisma } from "@/generated/prisma"
import { addDays, addMonths, monthStart, type ISODate } from "@/lib/dates"
import { prisma } from "@/lib/prisma"
import type { Expense } from "./insights"

export const RANGES = [3, 6, 12] as const
export type RangeMonths = (typeof RANGES)[number]

export function parseRange(value: unknown): RangeMonths {
  return RANGES.find((range) => String(range) === value) ?? 6
}

export type Period = { from: ISODate; to: ISODate }

/** The selected months up to today, and the equally long stretch before it. */
export function periodsFor(range: RangeMonths, asOf: ISODate): { current: Period; previous: Period } {
  const from = addMonths(monthStart(asOf), -(range - 1))
  return {
    current: { from, to: asOf },
    previous: { from: addMonths(from, -range), to: addMonths(asOf, -range) },
  }
}

const day = (iso: ISODate) => Prisma.sql`${iso}::date`

export type Totals = { income: number; expense: number }

export async function getTotals(userId: string, current: Period, previous: Period) {
  const [row] = await prisma.$queryRaw<
    { income: number; expense: number; prevIncome: number; prevExpense: number }[]
  >`
    WITH scoped AS (
      SELECT "type", "amount", "date" >= ${day(current.from)} AS is_current
      FROM "Transaction"
      WHERE "userId" = ${userId}
        AND ("date" BETWEEN ${day(current.from)} AND ${day(current.to)}
          OR "date" BETWEEN ${day(previous.from)} AND ${day(previous.to)})
    )
    SELECT
      (COALESCE(SUM("amount") FILTER (WHERE is_current AND "type" = 'INCOME'), 0) * 100)::float8 AS "income",
      (COALESCE(SUM("amount") FILTER (WHERE is_current AND "type" = 'EXPENSE'), 0) * 100)::float8 AS "expense",
      (COALESCE(SUM("amount") FILTER (WHERE NOT is_current AND "type" = 'INCOME'), 0) * 100)::float8 AS "prevIncome",
      (COALESCE(SUM("amount") FILTER (WHERE NOT is_current AND "type" = 'EXPENSE'), 0) * 100)::float8 AS "prevExpense"
    FROM scoped`
  return {
    current: { income: row.income, expense: row.expense } as Totals,
    previous: { income: row.prevIncome, expense: row.prevExpense } as Totals,
  }
}

export type MonthRow = { month: ISODate; income: number; expense: number; net: number; cumulative: number }

/** One row per calendar month, including months with no activity. */
export async function getMonthly(userId: string, { from, to }: Period): Promise<MonthRow[]> {
  return prisma.$queryRaw<MonthRow[]>`
    WITH months AS (
      SELECT generate_series(date_trunc('month', ${day(from)}::timestamp), ${day(to)}::timestamp, interval '1 month')::date AS month
    ), totals AS (
      SELECT m.month,
        COALESCE(SUM(t."amount") FILTER (WHERE t."type" = 'INCOME'), 0) AS income,
        COALESCE(SUM(t."amount") FILTER (WHERE t."type" = 'EXPENSE'), 0) AS expense
      FROM months m
      LEFT JOIN "Transaction" t
        ON t."userId" = ${userId}
        AND t."date" >= m.month AND t."date" < (m.month + interval '1 month')
        AND t."date" <= ${day(to)}
      GROUP BY m.month
    )
    SELECT to_char(month, 'YYYY-MM-DD') AS "month",
      (income * 100)::float8 AS "income",
      (expense * 100)::float8 AS "expense",
      ((income - expense) * 100)::float8 AS "net",
      (SUM(income - expense) OVER (ORDER BY month) * 100)::float8 AS "cumulative"
    FROM totals ORDER BY month`
}

export type CategoryRow = {
  id: string
  name: string
  cents: number
  prevCents: number
  sharePct: number
}

export async function getSpendingByCategory(userId: string, current: Period, previous: Period) {
  return prisma.$queryRaw<CategoryRow[]>`
    WITH spend AS (
      SELECT c."id", c."name",
        COALESCE(SUM(t."amount") FILTER (WHERE t."date" >= ${day(current.from)}), 0) AS cur,
        COALESCE(SUM(t."amount") FILTER (WHERE t."date" < ${day(current.from)}), 0) AS prev
      FROM "Transaction" t
      JOIN "Category" c ON c."id" = t."categoryId"
      WHERE t."userId" = ${userId} AND t."type" = 'EXPENSE'
        AND (t."date" BETWEEN ${day(current.from)} AND ${day(current.to)}
          OR t."date" BETWEEN ${day(previous.from)} AND ${day(previous.to)})
      GROUP BY c."id", c."name"
    )
    SELECT "id", "name",
      (cur * 100)::float8 AS "cents",
      (prev * 100)::float8 AS "prevCents",
      COALESCE(100 * cur / NULLIF(SUM(cur) OVER (), 0), 0)::float8 AS "sharePct"
    FROM spend WHERE cur > 0
    ORDER BY cur DESC, "name"`
}

export type MerchantRow = { merchant: string; count: number; cents: number }

export async function getTopMerchants(userId: string, { from, to }: Period, limit = 6) {
  return prisma.$queryRaw<MerchantRow[]>`
    SELECT MAX("description") AS "merchant", COUNT(*)::int AS "count", (SUM("amount") * 100)::float8 AS "cents"
    FROM "Transaction"
    WHERE "userId" = ${userId} AND "type" = 'EXPENSE'
      AND "date" BETWEEN ${day(from)} AND ${day(to)}
    GROUP BY lower(trim("description"))
    ORDER BY SUM("amount") DESC LIMIT ${limit}`
}

export type BudgetRow = {
  categoryId: string
  category: string
  budgetId: string | null
  limitCents: number | null
  spentCents: number
}

/** Every expense category with its limit, if set, and spend so far this month. */
export async function getBudgetStatus(userId: string, asOf: ISODate) {
  return prisma.$queryRaw<BudgetRow[]>`
    SELECT c."id" AS "categoryId", c."name" AS "category", b."id" AS "budgetId",
      (b."amount" * 100)::float8 AS "limitCents",
      (COALESCE(SUM(t."amount"), 0) * 100)::float8 AS "spentCents"
    FROM "Category" c
    LEFT JOIN "Budget" b ON b."categoryId" = c."id"
    LEFT JOIN "Transaction" t ON t."categoryId" = c."id"
      AND t."date" BETWEEN ${day(monthStart(asOf))} AND ${day(asOf)}
    WHERE c."userId" = ${userId} AND c."type" = 'EXPENSE'
    GROUP BY c."id", c."name", b."id", b."amount"
    ORDER BY b."amount" DESC NULLS LAST, c."name"`
}

/** Expense history for the in-memory detectors, bounded to ~13 months. */
export async function getExpenseHistory(userId: string, asOf: ISODate): Promise<Expense[]> {
  return prisma.$queryRaw<Expense[]>`
    SELECT t."id", to_char(t."date", 'YYYY-MM-DD') AS "date", t."description",
      (t."amount" * 100)::float8 AS "cents", c."id" AS "categoryId", c."name" AS "category"
    FROM "Transaction" t JOIN "Category" c ON c."id" = t."categoryId"
    WHERE t."userId" = ${userId} AND t."type" = 'EXPENSE'
      AND t."date" BETWEEN ${day(addDays(asOf, -400))} AND ${day(asOf)}
    ORDER BY t."date"`
}
