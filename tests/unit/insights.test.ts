import { describe, expect, it } from "vitest"
import {
  backtestForecast, detectAnomalies, detectRecurring, forecastMonth, merchantKey, spendingPace, type Expense,
} from "@/lib/analytics/insights"
import { addDays, addMonths } from "@/lib/dates"
import { generateDemo } from "@/lib/demo-data"

let id = 0
const spend = (date: string, description: string, cents: number, category = "General"): Expense => ({
  id: String(id++), date, description, cents, categoryId: category, category,
})
const monthly = (start: string, count: number, name: string, cents: number) =>
  Array.from({ length: count }, (_, i) => spend(addMonths(start, i), name, cents))

const demoExpenses = (asOf: string) =>
  generateDemo(asOf)
    .filter((row) => !["Salary", "Investments"].includes(row.category))
    .map((row) => spend(row.date, row.description, row.cents, row.category))

describe("recurring charges", () => {
  it("finds a monthly subscription and predicts the next date", () => {
    const [item] = detectRecurring(monthly("2026-01-31", 5, "Streamly", 1599), "2026-06-02")
    expect(item).toMatchObject({ cadence: "monthly", cents: 1599, annualCents: 19188, occurrences: 5 })
  })
  it("reports a price increase", () => {
    const rows = [...monthly("2026-01-10", 4, "Streamly", 1599), spend("2026-05-10", "Streamly", 1799)]
    expect(detectRecurring(rows, "2026-05-20")[0].priceChangeCents).toBe(200)
    const utilities = [9800, 9200, 9900, 9500].map((cents, i) => spend(addMonths("2026-01-06", i), "Power", cents))
    expect(detectRecurring(utilities, "2026-04-20")[0].priceChangeCents).toBe(0)
  })
  it("finds weekly charges", () => {
    const rows = [0, 7, 14, 21].map((days) => spend(addDays("2026-03-02", days), "Cleaner", 5000))
    expect(detectRecurring(rows, "2026-03-25")[0].cadence).toBe("weekly")
  })
  it("ignores irregular visits, varying amounts and cancelled services", () => {
    const irregular = ["2026-01-02", "2026-01-05", "2026-02-20", "2026-03-01"].map((d) => spend(d, "Cafe", 500))
    const varying = [1000, 9000, 3000, 15000].map((cents, i) => spend(addMonths("2026-01-05", i), "Store", cents))
    expect(detectRecurring([...irregular, ...varying], "2026-04-10")).toEqual([])
    expect(detectRecurring(monthly("2026-01-05", 4, "Old Gym", 4500), "2026-08-01")).toEqual([])
  })
  it("treats reference numbers as noise", () => {
    expect(merchantKey("NETFLIX.COM 0423")).toBe(merchantKey("Netflix.com 0523"))
    expect(merchantKey("12345")).toBe("12345")
  })
})

describe("unusual spending", () => {
  const normal = Array.from({ length: 12 }, (_, i) => spend(addDays("2026-01-01", i * 3), "Shop", 2000 + (i % 4) * 300))
  it("flags one large purchase", () => {
    const flagged = detectAnomalies([...normal, spend("2026-02-10", "Laptop", 90000)], "2026-01-01")
    expect(flagged.map((item) => item.description)).toEqual(["Laptop"])
  })
  it("stays quiet on normal data, small samples and old outliers", () => {
    expect(detectAnomalies(normal, "2026-01-01")).toEqual([])
    expect(detectAnomalies([spend("2026-01-01", "A", 100), spend("2026-01-02", "B", 99999)], "2026-01-01")).toEqual([])
    expect(detectAnomalies([...normal, spend("2026-01-10", "Laptop", 90000)], "2026-02-15")).toEqual([])
  })
  it("handles a category where every charge is identical", () => {
    const same = Array.from({ length: 10 }, (_, i) => spend(addDays("2026-01-01", i), "Bus", 250))
    expect(detectAnomalies(same, "2026-01-01")).toEqual([])
  })
})

describe("forecast", () => {
  it("adds up its parts and never uses the future", () => {
    const rows = demoExpenses("2026-11-30")
    const result = forecastMonth(rows, "2026-11-12")
    expect(result.projectedCents).toBe(result.spentCents + result.recurringDueCents + result.variableCents)
    expect(forecastMonth(rows.filter((row) => row.date <= "2026-11-12"), "2026-11-12")).toEqual(result)
  })
  it("counts a recurring charge once, before and after it posts", () => {
    const rent = monthly("2026-01-15", 5, "Rent", 200000)
    expect(forecastMonth(rent, "2026-06-10").projectedCents).toBe(200000)
    expect(forecastMonth([...rent, spend("2026-06-15", "Rent", 200000)], "2026-06-20").projectedCents).toBe(200000)
  })
  it("equals actual spending on the last day of the month", () => {
    const result = forecastMonth(demoExpenses("2026-11-30"), "2026-11-30")
    expect(result.projectedCents).toBe(result.spentCents)
  })
  it("handles no history", () => {
    expect(forecastMonth([], "2026-06-10").projectedCents).toBe(0)
    expect(backtestForecast([], "2026-06-10")).toBeNull()
  })
  it("backtests from mid-month, so accuracy doesn't depend on today's date", () => {
    const rows = demoExpenses("2026-11-30")
    const result = backtestForecast(rows, "2026-11-30")!
    expect(result.months).toBe(6)
    expect(result.meanErrorPct).toBeGreaterThan(0)
    expect(result.meanErrorPct).toBeLessThan(15)
    expect(backtestForecast(rows, "2026-11-03")).toEqual(result)
  })
})

describe("spending pace", () => {
  it("accumulates by day and stops the current line at today", () => {
    const points = spendingPace([spend("2026-02-28", "A", 100), spend("2026-03-01", "B", 40), spend("2026-03-03", "C", 60)], "2026-03-03")
    expect(points).toHaveLength(31)
    expect(points[2]).toEqual({ day: 3, current: 100, previous: 0 })
    expect(points[3].current).toBeNull()
    expect(points[27].previous).toBe(100)
    expect(points[28].previous).toBeNull()
  })
})
