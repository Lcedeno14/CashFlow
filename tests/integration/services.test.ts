import { describe, expect, it } from "vitest"
import { getBudgetStatus, getMonthly, getSpendingByCategory, getTotals, periodsFor } from "@/lib/analytics/queries"
import { prisma } from "@/lib/prisma"
import { hitRateLimit, LIMITS } from "@/lib/rate-limit"
import * as finance from "@/lib/services/finance"
import * as users from "@/lib/services/users"
import { transactionFilters } from "@/lib/validation"

const PASSWORD = "Correct-horse-9"

async function member(email: string) {
  await users.registerUser({ name: "Test", email, password: PASSWORD })
  const user = await prisma.user.findUniqueOrThrow({ where: { email }, include: { categories: true } })
  return { id: user.id, category: (name: string) => user.categories.find((item) => item.name === name)!.id }
}
const entry = (categoryId: string, amount: number, date: string, description = "Entry") => ({ categoryId, amount, date, description })
const all = transactionFilters.parse({})
const google = (email: string, extra = {}) => ({ sub: `sub-${email}`, email, emailVerified: true, name: "G", ...extra })

describe("data isolation", () => {
  it("blocks every route from one user into another's data", async () => {
    const alice = await member("alice@example.com")
    const mallory = await member("mallory@example.com")
    const mine = await finance.createTransaction(alice.id, entry(alice.category("Food"), 1000, "2026-05-01"))

    const attack = entry(mallory.category("Food"), 1, "2026-05-01")
    await expect(finance.updateTransaction(mallory.id, mine.id, attack)).rejects.toThrow("Transaction not found")
    await expect(finance.deleteTransaction(mallory.id, mine.id)).rejects.toThrow("Transaction not found")
    await expect(finance.createTransaction(mallory.id, entry(alice.category("Food"), 1, "2026-05-01"))).rejects.toThrow("Category not found")
    await expect(finance.deleteCategory(mallory.id, alice.category("Food"))).rejects.toThrow("Category not found")
    await expect(finance.setBudget(mallory.id, alice.category("Food"), 100)).rejects.toThrow("Category not found")
    expect((await finance.listTransactions(mallory.id, { ...all, category: alice.category("Food") })).total).toBe(0)
    expect((await finance.listTransactions(alice.id, all)).rows[0].cents).toBe(1000)
  })
})

describe("transactions", () => {
  it("takes its type from the category and stores exact cents", async () => {
    const user = await member("a@example.com")
    for (let i = 0; i < 10; i++) await finance.createTransaction(user.id, entry(user.category("Food"), 10, "2026-05-01"))
    await finance.createTransaction(user.id, entry(user.category("Salary"), 30, "2026-05-01"))
    const { current, previous } = periodsFor(3, "2026-05-31")
    expect((await getTotals(user.id, current, previous)).current).toEqual({ income: 30, expense: 100 })
  })
  it("paginates without repeating or losing rows", async () => {
    const user = await member("a@example.com")
    for (let i = 0; i < 30; i++) await finance.createTransaction(user.id, entry(user.category("Food"), 100 + i, "2026-05-01"))
    const one = await finance.listTransactions(user.id, all)
    const two = await finance.listTransactions(user.id, { ...all, page: 2 })
    expect(new Set([...one.rows, ...two.rows].map((row) => row.id)).size).toBe(30)
    expect((await finance.listTransactions(user.id, { ...all, page: 99 })).page).toBe(2)
  })
  it("moves transactions when a category is deleted", async () => {
    const user = await member("a@example.com")
    await finance.createTransaction(user.id, entry(user.category("Food"), 500, "2026-05-01"))
    await finance.deleteCategory(user.id, user.category("Food"))
    expect((await finance.listTransactions(user.id, all)).rows[0].category).toBe("Other Expenses")
    await expect(finance.deleteCategory(user.id, user.category("Other Expenses"))).rejects.toThrow("Built-in")
  })
})

describe("analytics SQL", () => {
  it("fills empty months, includes both edges and compares periods", async () => {
    const user = await member("a@example.com")
    const food = user.category("Food")
    await finance.createTransaction(user.id, entry(food, 1000, "2026-10-01"))
    await finance.createTransaction(user.id, entry(food, 2000, "2026-12-31"))
    await finance.createTransaction(user.id, entry(food, 1500, "2026-09-30"))
    await finance.createTransaction(user.id, entry(user.category("Salary"), 9000, "2026-12-01"))
    const { current, previous } = periodsFor(3, "2026-12-31")
    expect(previous).toEqual({ from: "2026-07-01", to: "2026-09-30" })
    expect(await getMonthly(user.id, current)).toEqual([
      { month: "2026-10-01", income: 0, expense: 1000, net: -1000, cumulative: -1000 },
      { month: "2026-11-01", income: 0, expense: 0, net: 0, cumulative: -1000 },
      { month: "2026-12-01", income: 9000, expense: 2000, net: 7000, cumulative: 6000 },
    ])
    expect(await getSpendingByCategory(user.id, current, previous)).toMatchObject([{ name: "Food", cents: 3000, prevCents: 1500, sharePct: 100 }])
  })
  it("reports budgets for the current month only", async () => {
    const user = await member("a@example.com")
    await finance.setBudget(user.id, user.category("Food"), 5000)
    await finance.setBudget(user.id, user.category("Food"), 6000)
    await finance.createTransaction(user.id, entry(user.category("Food"), 700, "2026-11-30"))
    await finance.createTransaction(user.id, entry(user.category("Food"), 800, "2026-12-01"))
    const [row] = await getBudgetStatus(user.id, "2026-12-31")
    expect(row).toMatchObject({ category: "Food", limitCents: 6000, spentCents: 800 })
    await expect(finance.setBudget(user.id, user.category("Salary"), 1)).rejects.toThrow("expense categories")
  })
})

describe("import", () => {
  const input = {
    csv: "Date,Description,Amount,Category\n2026-05-01,Market,-20.10,food\n2026-05-02,Pay,100,\n2026-05-03,Bad,oops,",
    mapping: { date: "Date", description: "Description", amount: "Amount", category: "Category" },
    expensesArePositive: false,
  }
  it("imports once however many times it is uploaded", async () => {
    const user = await member("a@example.com")
    expect(await finance.importCsv(user.id, input)).toEqual({ imported: 2, duplicates: 0, errors: 1 })
    expect(await finance.previewImport(user.id, input)).toMatchObject({ fresh: [], duplicates: 2 })
    expect(await finance.importCsv(user.id, input)).toEqual({ imported: 0, duplicates: 2, errors: 1 })
    const { rows } = await finance.listTransactions(user.id, all)
    expect(rows.map((row) => [row.category, row.cents])).toEqual([["Other Income", 10000], ["Food", 2010]])
  })
})

describe("sign-in", () => {
  it("checks passwords and ignores email case", async () => {
    await member("a@example.com")
    expect(await users.verifyPassword("A@Example.com", PASSWORD)).not.toBeNull()
    expect(await users.verifyPassword("a@example.com", "wrong")).toBeNull()
    expect(await users.verifyPassword("nobody@example.com", PASSWORD)).toBeNull()
  })
  it("creates one Google user with categories and reuses it", async () => {
    const first = await users.signInWithGoogle(google("g@example.com"))
    const again = await users.signInWithGoogle(google("g@example.com"))
    expect(again).toEqual(first)
    expect(await prisma.category.count({ where: { userId: first!.id } })).toBe(10)
  })
  it("rejects unverified Google emails", async () => {
    expect(await users.signInWithGoogle(google("g@example.com", { emailVerified: false }))).toBeNull()
  })
  it("evicts whoever pre-registered an email when its owner uses Google", async () => {
    const squatter = await member("owner@example.com")
    const owner = await users.signInWithGoogle(google("owner@example.com"))
    expect(owner).toEqual({ id: squatter.id, sessionVersion: 1 })
    expect(await users.verifyPassword("owner@example.com", PASSWORD)).toBeNull()
  })
  it("grants admin only through a verified Google sign-in", async () => {
    process.env.ADMIN_EMAILS = "boss@example.com"
    const { id } = await member("boss@example.com")
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).role).toBe("MEMBER")
    await users.signInWithGoogle(google("boss@example.com"))
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).role).toBe("ADMIN")
    delete process.env.ADMIN_EMAILS
  })
  it("holds the rate limit under parallel requests", async () => {
    const results = await Promise.all(Array.from({ length: LIMITS.loginEmail.max + 5 }, () => hitRateLimit("loginEmail", "x@example.com")))
    expect(results.filter(Boolean)).toHaveLength(LIMITS.loginEmail.max)
  })
})

describe("accounts", () => {
  it("builds an isolated demo and removes it after it expires", async () => {
    const real = await member("a@example.com")
    const demo = await users.createDemoUser()
    expect(await prisma.transaction.count({ where: { userId: demo.id } })).toBeGreaterThan(300)
    await prisma.user.update({ where: { id: demo.id }, data: { demoExpiresAt: new Date(0) } })
    await users.removeExpiredDemos()
    expect((await prisma.user.findMany()).map((user) => user.id)).toEqual([real.id])
  })
  it("deletes an account with all of its data", async () => {
    const { id } = await users.createDemoUser()
    await users.deleteAccount(id)
    expect([await prisma.user.count(), await prisma.transaction.count(), await prisma.budget.count()]).toEqual([0, 0, 0])
  })
  it("audits role changes and blocks changing your own", async () => {
    const admin = await member("admin@example.com")
    const other = await member("b@example.com")
    await users.changeRole(admin.id, other.id, "VIEWER")
    expect(await prisma.auditLog.findFirst()).toMatchObject({ actorId: admin.id, targetId: other.id, detail: "MEMBER to VIEWER" })
    await expect(users.changeRole(admin.id, admin.id, "MEMBER")).rejects.toThrow("your own role")
  })
})
