import { describe, expect, it } from "vitest"
import { csvCell, parseCsv, parseCsvDate } from "@/lib/csv"
import { can } from "@/lib/rbac"
import { transactionFilters, transactionInput } from "@/lib/validation"

const mapping = { date: "Date", description: "Description", amount: "Amount" }

describe("csv", () => {
  it("reads quoted fields, a byte order mark and signed amounts", () => {
    const csv = '\uFEFFDate,Description,Amount\r\n12/31/2026,"Cafe, Downtown","-1,204.50"\r\n2026-12-30,Pay,3000\r\n'
    const { rows, errors } = parseCsv({ csv, mapping, expensesArePositive: false })
    expect(errors).toEqual([])
    expect(rows).toMatchObject([
      { date: "2026-12-31", description: "Cafe, Downtown", cents: 120450, type: "EXPENSE" },
      { date: "2026-12-30", cents: 300000, type: "INCOME" },
    ])
  })
  it("flips signs for banks that export spending as positive", () => {
    const { rows } = parseCsv({ csv: "Date,Description,Amount\n2026-01-01,Shop,20", mapping, expensesArePositive: true })
    expect(rows[0].type).toBe("EXPENSE")
  })
  it("reports bad rows by line and keeps good ones", () => {
    const csv = "Date,Description,Amount\nnope,A,1\n2026-01-01,,1\n2026-01-01,C,x\n2026-01-01,D,5"
    const { rows, errors } = parseCsv({ csv, mapping, expensesArePositive: false })
    expect(rows).toHaveLength(1)
    expect(errors.map((error) => error.line)).toEqual([2, 3, 4])
  })
  it("keeps genuine repeats distinct but stable between uploads", () => {
    const csv = "Date,Description,Amount\n2026-01-01,Coffee,-4\n2026-01-01,Coffee,-4"
    const first = parseCsv({ csv, mapping, expensesArePositive: false }).rows.map((row) => row.hash)
    const second = parseCsv({ csv, mapping, expensesArePositive: false }).rows.map((row) => row.hash)
    expect(new Set(first).size).toBe(2)
    expect(second).toEqual(first)
  })
  it("parses common dates and rejects impossible ones", () => {
    expect(parseCsvDate("1/5/26")).toBe("2026-01-05")
    expect(parseCsvDate("2026-01-05T10:00:00Z")).toBe("2026-01-05")
    expect(parseCsvDate("2/30/2026")).toBeNull()
  })
  it("defuses spreadsheet formulas on export", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"')
  })
})

describe("roles", () => {
  it("grants only what each role needs", () => {
    expect(can("VIEWER", "finance:write")).toBe(false)
    expect(can("MEMBER", "finance:write")).toBe(true)
    expect(can("MEMBER", "admin:read")).toBe(false)
    expect(can("ADMIN", "admin:manage-roles")).toBe(true)
  })
})

describe("validation", () => {
  it("strips fields the client has no business sending", () => {
    const parsed = transactionInput.parse({ description: "A", amount: "5", date: "2026-01-01", categoryId: "c", userId: "victim", type: "INCOME" })
    expect(parsed).toEqual({ description: "A", amount: 500, date: "2026-01-01", categoryId: "c" })
  })
  it.each(["0", "-5", "abc", "99999999999"])("rejects amount %s", (amount) =>
    expect(transactionInput.safeParse({ description: "A", amount, date: "2026-01-01", categoryId: "c" }).success).toBe(false))
  it("falls back to safe filters for junk in the URL", () => {
    expect(transactionFilters.parse({ page: "-1", sort: "password", from: "x", q: ["a", "b"] })).toMatchObject({ page: 1, sort: "date", from: "", q: "" })
  })
})
