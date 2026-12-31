import { Prisma } from "@/generated/prisma"
import { parseCsv } from "@/lib/csv"
import { toDate, toISO } from "@/lib/dates"
import { AppError } from "@/lib/errors"
import { centsToDecimal, decimalToCents } from "@/lib/money"
import { prisma } from "@/lib/prisma"
import type { CategoryInput, ImportInput, TransactionFilters, TransactionInput } from "@/lib/validation"

/**
 * Every function takes the caller's userId and scopes its query by it. An id
 * belonging to someone else behaves exactly like an id that does not exist.
 */

export const PAGE_SIZE = 25

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"

async function ownedCategory(userId: string, id: string) {
  const category = await prisma.category.findFirst({ where: { id, userId } })
  if (!category) throw new AppError("Category not found")
  return category
}

// --- Transactions -----------------------------------------------------------

export type TransactionRow = {
  id: string
  date: string
  description: string
  cents: number
  type: "INCOME" | "EXPENSE"
  categoryId: string
  category: string
}

function transactionWhere(userId: string, filters: TransactionFilters): Prisma.TransactionWhereInput {
  return {
    userId,
    ...(filters.q && { description: { contains: filters.q, mode: "insensitive" as const } }),
    ...(filters.category && { categoryId: filters.category }),
    ...(filters.type && { type: filters.type }),
    ...((filters.from || filters.to) && {
      date: {
        ...(filters.from && { gte: toDate(filters.from) }),
        ...(filters.to && { lte: toDate(filters.to) }),
      },
    }),
  }
}

const withCategory = { category: { select: { name: true } } } as const

function toRow(row: Prisma.TransactionGetPayload<{ include: typeof withCategory }>): TransactionRow {
  return {
    id: row.id,
    date: toISO(row.date),
    description: row.description,
    cents: decimalToCents(row.amount),
    type: row.type,
    categoryId: row.categoryId,
    category: row.category.name,
  }
}

export async function listTransactions(userId: string, filters: TransactionFilters) {
  const where = transactionWhere(userId, filters)
  const total = await prisma.transaction.count({ where })
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const page = Math.min(filters.page, pages)
  const rows = await prisma.transaction.findMany({
    where,
    include: withCategory,
    // The id tiebreaker keeps pages stable when many rows share a date.
    orderBy: [{ [filters.sort]: filters.dir }, { id: "asc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  })
  return { rows: rows.map(toRow), total, page, pages }
}

export async function exportTransactions(userId: string, filters: TransactionFilters) {
  const rows = await prisma.transaction.findMany({
    where: transactionWhere(userId, filters),
    include: withCategory,
    orderBy: [{ date: "desc" }, { id: "asc" }],
    take: 50_000,
  })
  return rows.map(toRow)
}

/** The type always comes from the category, so the two can never disagree. */
export async function createTransaction(userId: string, input: TransactionInput) {
  const category = await ownedCategory(userId, input.categoryId)
  return prisma.transaction.create({
    data: {
      userId,
      categoryId: category.id,
      type: category.type,
      description: input.description,
      amount: centsToDecimal(input.amount),
      date: toDate(input.date),
    },
  })
}

export async function updateTransaction(userId: string, id: string, input: TransactionInput) {
  const category = await ownedCategory(userId, input.categoryId)
  const { count } = await prisma.transaction.updateMany({
    where: { id, userId },
    data: {
      categoryId: category.id,
      type: category.type,
      description: input.description,
      amount: centsToDecimal(input.amount),
      date: toDate(input.date),
    },
  })
  if (count === 0) throw new AppError("Transaction not found")
}

export async function deleteTransaction(userId: string, id: string) {
  const { count } = await prisma.transaction.deleteMany({ where: { id, userId } })
  if (count === 0) throw new AppError("Transaction not found")
}

// --- Categories -------------------------------------------------------------

export const FALLBACK = { INCOME: "Other Income", EXPENSE: "Other Expenses" } as const

export async function listCategories(userId: string) {
  return prisma.category.findMany({
    where: { userId },
    select: { id: true, name: true, type: true, _count: { select: { transactions: true } } },
    orderBy: [{ type: "desc" }, { name: "asc" }],
  })
}

export async function createCategory(userId: string, input: CategoryInput) {
  const duplicate = await prisma.category.findFirst({
    where: { userId, name: { equals: input.name, mode: "insensitive" } },
  })
  if (duplicate) throw new AppError("You already have a category with that name")
  try {
    return await prisma.category.create({ data: { userId, ...input } })
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError("You already have a category with that name")
    throw error
  }
}

/** Deletes a category and moves its transactions to the matching "Other". */
export async function deleteCategory(userId: string, id: string) {
  const category = await ownedCategory(userId, id)
  const fallbackName = FALLBACK[category.type]
  if (category.name === fallbackName) throw new AppError("Built-in categories can't be deleted")
  await prisma.$transaction(async (tx) => {
    const fallback = await tx.category.upsert({
      where: { name_userId: { name: fallbackName, userId } },
      create: { name: fallbackName, type: category.type, userId },
      update: {},
    })
    await tx.transaction.updateMany({ where: { userId, categoryId: id }, data: { categoryId: fallback.id } })
    await tx.category.delete({ where: { id } })
  })
}

// --- Budgets ----------------------------------------------------------------

export async function setBudget(userId: string, categoryId: string, cents: number) {
  const category = await ownedCategory(userId, categoryId)
  if (category.type !== "EXPENSE") throw new AppError("Budgets apply to expense categories")
  await prisma.budget.upsert({
    where: { categoryId },
    create: { userId, categoryId, amount: centsToDecimal(cents) },
    update: { amount: centsToDecimal(cents) },
  })
}

export async function deleteBudget(userId: string, id: string) {
  await prisma.budget.deleteMany({ where: { id, userId } })
}

// --- CSV import -------------------------------------------------------------

/** Parses without writing, and reports what an import would do. */
export async function previewImport(userId: string, input: ImportInput) {
  const { rows, errors } = parseCsv(input)
  const existing = await prisma.transaction.findMany({
    where: { userId, importHash: { in: rows.map((row) => row.hash) } },
    select: { importHash: true },
  })
  const known = new Set(existing.map((row) => row.importHash))
  const fresh = rows.filter((row) => !known.has(row.hash))
  return { fresh, duplicates: rows.length - fresh.length, errors }
}

export async function importCsv(userId: string, input: ImportInput) {
  const { rows, errors } = parseCsv(input)
  if (rows.length === 0) throw new AppError(errors[0]?.message ?? "No rows to import")
  const categories = await prisma.category.findMany({ where: { userId } })
  const find = (name: string | null, type: "INCOME" | "EXPENSE") =>
    categories.find((c) => c.type === type && c.name.toLowerCase() === name?.toLowerCase())

  return prisma.$transaction(async (tx) => {
    const fallback = {} as Record<"INCOME" | "EXPENSE", string>
    for (const type of ["INCOME", "EXPENSE"] as const) {
      const existing = find(FALLBACK[type], type)
      fallback[type] =
        existing?.id ?? (await tx.category.create({ data: { userId, name: FALLBACK[type], type } })).id
    }
    const { count } = await tx.transaction.createMany({
      data: rows.map((row) => ({
        userId,
        categoryId: find(row.category, row.type)?.id ?? fallback[row.type],
        type: row.type,
        description: row.description,
        amount: centsToDecimal(row.cents),
        date: toDate(row.date),
        importHash: row.hash,
      })),
      skipDuplicates: true,
    })
    return { imported: count, duplicates: rows.length - count, errors: errors.length }
  })
}
