import { addDays, addMonths, dayOfMonth, daysInMonth, monthStart, type ISODate } from "./dates"

export type SeedRow = { date: ISODate; description: string; cents: number; category: string }

export const DEFAULT_CATEGORIES = [
  { name: "Salary", type: "INCOME" },
  { name: "Investments", type: "INCOME" },
  { name: "Other Income", type: "INCOME" },
  { name: "Housing", type: "EXPENSE" },
  { name: "Food", type: "EXPENSE" },
  { name: "Transportation", type: "EXPENSE" },
  { name: "Utilities", type: "EXPENSE" },
  { name: "Healthcare", type: "EXPENSE" },
  { name: "Entertainment", type: "EXPENSE" },
  { name: "Other Expenses", type: "EXPENSE" },
] as const

export const DEMO_BUDGETS: Record<string, number> = {
  Housing: 220_000,
  Food: 80_000,
  Transportation: 25_000,
  Utilities: 24_000,
  Entertainment: 15_000,
}

/** Small seeded PRNG (mulberry32) so the demo is realistic but reproducible. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const VARIABLE = [
  { category: "Food", chance: 0.3, min: 3_200, max: 9_800, names: ["Trader Joe's", "Whole Foods", "Ralphs"] },
  { category: "Food", chance: 0.32, min: 900, max: 3_400, names: ["Chipotle", "Blue Bottle Coffee", "Sweetgreen", "Thai Corner"] },
  { category: "Transportation", chance: 0.12, min: 3_400, max: 5_600, names: ["Shell", "Chevron"] },
  { category: "Transportation", chance: 0.08, min: 1_100, max: 3_200, names: ["Uber"] },
  { category: "Entertainment", chance: 0.06, min: 1_500, max: 4_800, names: ["AMC Theatres", "Steam"] },
  { category: "Healthcare", chance: 0.03, min: 1_200, max: 4_500, names: ["CVS Pharmacy"] },
  { category: "Other Expenses", chance: 0.09, min: 1_200, max: 7_500, names: ["Amazon", "Target"] },
]

/** Fourteen months of fictional activity ending on `asOf`. */
export function generateDemo(asOf: ISODate): SeedRow[] {
  const rand = random(20260101)
  const between = (min: number, max: number) => Math.round(min + rand() * (max - min))
  const rows: SeedRow[] = []
  const firstMonth = addMonths(monthStart(asOf), -13)

  for (let index = 0; index < 14; index++) {
    const start = addMonths(firstMonth, index)
    const on = (dayNumber: number) => addDays(start, Math.min(dayNumber, daysInMonth(start)) - 1)
    const add = (dayNumber: number, description: string, cents: number, category: string) =>
      rows.push({ date: on(dayNumber), description, cents, category })

    add(1, "Northwind Labs Payroll", 320_000, "Salary")
    add(15, "Northwind Labs Payroll", 320_000, "Salary")
    if (index % 3 === 2) add(20, "Index Fund Dividend", between(9_000, 16_000), "Investments")
    add(1, "Maple Street Apartments", 215_000, "Housing")
    add(6, "City Power & Water", between(9_200, 10_400), "Utilities")
    add(9, "Fiber Internet", 6_500, "Utilities")
    add(12, "Streamly", index >= 11 ? 1_799 : 1_599, "Entertainment")
    add(18, "Tunebox Family", 1_699, "Entertainment")
    add(22, "Iron Works Gym", 4_500, "Healthcare")

    for (let dayNumber = 1; dayNumber <= daysInMonth(start); dayNumber++) {
      for (const item of VARIABLE) {
        if (rand() < item.chance) {
          add(dayNumber, item.names[Math.floor(rand() * item.names.length)], between(item.min, item.max), item.category)
        }
      }
    }
  }
  // One clear outlier in the recent past for the anomaly detector to find.
  rows.push({ date: addDays(asOf, -9 - (dayOfMonth(asOf) % 3)), description: "Laptop Repair Co", cents: 68_900, category: "Other Expenses" })
  return rows.filter((row) => row.date <= asOf).sort((a, b) => a.date.localeCompare(b.date))
}
