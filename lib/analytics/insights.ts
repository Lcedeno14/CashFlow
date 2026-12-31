import { addDays, addMonths, dayOfMonth, daysBetween, daysInMonth, monthStart, type ISODate } from "@/lib/dates"

/**
 * Pure analytics. No I/O and no clock: callers pass the data and the date, so
 * every result here can be unit tested and backtested.
 */

export type Expense = {
  id: string
  date: ISODate
  description: string
  cents: number
  categoryId: string
  category: string
}

export function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** Collapses "NETFLIX.COM 0423" and "Netflix.com 0523" to the same merchant. */
export function merchantKey(description: string): string {
  const key = description
    .toLowerCase()
    .replace(/[#*]/g, " ")
    .replace(/\b\d{2,}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  return key || description.toLowerCase().trim()
}

// --- Recurring charges ------------------------------------------------------

export type Cadence = "weekly" | "biweekly" | "monthly" | "yearly"

const CADENCES: { cadence: Cadence; min: number; max: number; perYear: number }[] = [
  { cadence: "weekly", min: 6, max: 8, perYear: 52 },
  { cadence: "biweekly", min: 13, max: 15, perYear: 26 },
  { cadence: "monthly", min: 27, max: 33, perYear: 12 },
  { cadence: "yearly", min: 355, max: 375, perYear: 1 },
]

export type Recurring = {
  key: string
  description: string
  category: string
  cadence: Cadence
  cents: number
  annualCents: number
  lastDate: ISODate
  nextDate: ISODate
  occurrences: number
  /** A recent step from one settled price to another; 0 when there is none. */
  priceChangeCents: number
}

/**
 * Looks back past the current price to the one before it. The old price must
 * have repeated, so bills that vary every month don't read as price changes.
 */
function recentPriceChange(amounts: number[]): number {
  const latest = amounts[amounts.length - 1]
  let i = amounts.length - 1
  while (i >= 0 && amounts[i] === latest) i--
  const chargesAtNewPrice = amounts.length - 1 - i
  return i >= 1 && chargesAtNewPrice <= 3 && amounts[i] === amounts[i - 1] ? latest - amounts[i] : 0
}

/**
 * A merchant is recurring when at least 3 charges arrive on a steady cadence
 * (80% of gaps inside the window) at a steady price (within 15% of the median).
 * Lapsed series are dropped once a charge is more than half a cycle late.
 */
export function detectRecurring(expenses: Expense[], asOf: ISODate): Recurring[] {
  const groups = new Map<string, Expense[]>()
  for (const expense of expenses) {
    if (expense.date > asOf) continue
    const key = merchantKey(expense.description)
    groups.set(key, [...(groups.get(key) ?? []), expense])
  }

  const found: Recurring[] = []
  for (const [key, group] of groups) {
    if (group.length < 3) continue
    const rows = [...group].sort((a, b) => a.date.localeCompare(b.date))
    const gaps = rows.slice(1).map((row, i) => daysBetween(rows[i].date, row.date))
    const typicalGap = median(gaps)
    const match = CADENCES.find((c) => typicalGap >= c.min && typicalGap <= c.max)
    if (!match) continue
    const steadyGaps = gaps.filter((gap) => gap >= match.min && gap <= match.max).length
    if (steadyGaps / gaps.length < 0.8) continue

    const typicalAmount = median(rows.map((row) => row.cents))
    if (rows.some((row) => Math.abs(row.cents - typicalAmount) > typicalAmount * 0.15)) continue

    const last = rows[rows.length - 1]
    const nextDate =
      match.cadence === "monthly"
        ? addMonths(last.date, 1)
        : match.cadence === "yearly"
          ? addMonths(last.date, 12)
          : addDays(last.date, match.cadence === "weekly" ? 7 : 14)
    if (daysBetween(nextDate, asOf) > typicalGap / 2) continue

    found.push({
      key,
      description: last.description,
      category: last.category,
      cadence: match.cadence,
      cents: last.cents,
      annualCents: last.cents * match.perYear,
      lastDate: last.date,
      nextDate,
      occurrences: rows.length,
      priceChangeCents: recentPriceChange(rows.map((row) => row.cents)),
    })
  }
  return found.sort((a, b) => b.annualCents - a.annualCents)
}

// --- Anomalies --------------------------------------------------------------

export type Anomaly = Expense & { typicalCents: number; score: number }

/**
 * Flags unusually large expenses using the modified z-score (median and MAD),
 * which one huge purchase cannot distort the way a mean and standard deviation
 * would be. Needs 8+ entries in a category before it says anything.
 */
export function detectAnomalies(expenses: Expense[], since: ISODate): Anomaly[] {
  const byCategory = new Map<string, Expense[]>()
  for (const expense of expenses) {
    byCategory.set(expense.categoryId, [...(byCategory.get(expense.categoryId) ?? []), expense])
  }

  const flagged: Anomaly[] = []
  for (const group of byCategory.values()) {
    if (group.length < 8) continue
    const amounts = group.map((expense) => expense.cents)
    const typical = median(amounts)
    const mad = median(amounts.map((cents) => Math.abs(cents - typical)))
    // A category of identical charges has MAD 0; fall back to 5% of the median.
    const spread = Math.max(mad, typical * 0.05, 1)
    for (const expense of group) {
      const score = (0.6745 * (expense.cents - typical)) / spread
      if (expense.date >= since && score > 3.5 && expense.cents > typical * 3) {
        flagged.push({ ...expense, typicalCents: Math.round(typical), score })
      }
    }
  }
  return flagged.sort((a, b) => b.score - a.score)
}

// --- Month-end forecast -----------------------------------------------------

export type Forecast = {
  spentCents: number
  recurringDueCents: number
  variableCents: number
  projectedCents: number
}

const LOOKBACK_DAYS = 90

/**
 * Month-end spend = already spent + known recurring charges still due
 *                 + typical variable spend per day x days left.
 * Uses only data on or before `asOf`, which is what makes backtesting honest.
 */
export function forecastMonth(expenses: Expense[], asOf: ISODate): Forecast {
  const start = monthStart(asOf)
  const end = addDays(start, daysInMonth(asOf) - 1)
  const known = expenses.filter((expense) => expense.date <= asOf)
  const spentCents = known
    .filter((expense) => expense.date >= start)
    .reduce((sum, expense) => sum + expense.cents, 0)

  const recurring = detectRecurring(known, asOf)
  let recurringDueCents = 0
  for (const item of recurring) {
    const step = item.cadence === "weekly" ? 7 : item.cadence === "biweekly" ? 14 : 0
    let due = item.nextDate
    // A late charge is still expected this month rather than forgotten.
    if (due <= asOf) due = addDays(asOf, 1)
    while (due <= end) {
      recurringDueCents += item.cents
      if (!step) break
      due = addDays(due, step)
    }
  }

  const recurringKeys = new Set(recurring.map((item) => item.key))
  const outliers = new Set(detectAnomalies(known, "0000-01-01").map((item) => item.id))
  const from = addDays(asOf, -(LOOKBACK_DAYS - 1))
  const variable = known.filter(
    (expense) =>
      expense.date >= from && !recurringKeys.has(merchantKey(expense.description)) && !outliers.has(expense.id),
  )
  const firstDate = known.reduce((min, expense) => (expense.date < min ? expense.date : min), asOf)
  const observedDays = Math.max(1, Math.min(LOOKBACK_DAYS, daysBetween(firstDate, asOf) + 1))
  const perDay = variable.reduce((sum, expense) => sum + expense.cents, 0) / observedDays
  const variableCents = Math.round(perDay * daysBetween(asOf, end))

  return {
    spentCents,
    recurringDueCents,
    variableCents,
    projectedCents: spentCents + recurringDueCents + variableCents,
  }
}

export type Backtest = { months: number; meanErrorPct: number }

export const BACKTEST_DAY = 15

/**
 * Replays the forecast from the 15th of earlier months and compares it with
 * what was actually spent. The day is fixed because replaying from today's
 * date would report near-perfect accuracy at the end of every month.
 */
export function backtestForecast(expenses: Expense[], asOf: ISODate, months = 6): Backtest | null {
  if (expenses.length === 0) return null
  const firstDate = expenses.reduce((min, expense) => (expense.date < min ? expense.date : min), asOf)
  const errors: number[] = []
  for (let back = 1; back <= months; back++) {
    const start = addMonths(monthStart(asOf), -back)
    const pretendToday = addDays(start, BACKTEST_DAY - 1)
    // Each replay needs a full lookback window of history behind it.
    if (daysBetween(firstDate, pretendToday) < LOOKBACK_DAYS) break
    const end = addDays(start, daysInMonth(start) - 1)
    const actual = expenses
      .filter((expense) => expense.date >= start && expense.date <= end)
      .reduce((sum, expense) => sum + expense.cents, 0)
    if (actual === 0) continue
    errors.push(Math.abs(forecastMonth(expenses, pretendToday).projectedCents - actual) / actual)
  }
  if (errors.length < 2) return null
  return {
    months: errors.length,
    meanErrorPct: (errors.reduce((sum, error) => sum + error, 0) / errors.length) * 100,
  }
}

// --- Cumulative pace --------------------------------------------------------

export type PacePoint = { day: number; current: number | null; previous: number | null }

/** Running spend by day of month, this month against last month. */
export function spendingPace(expenses: Expense[], asOf: ISODate): PacePoint[] {
  const thisStart = monthStart(asOf)
  const lastStart = addMonths(thisStart, -1)
  const thisDays = daysInMonth(thisStart)
  const lastDays = daysInMonth(lastStart)
  const totals = new Map<ISODate, number>()
  for (const expense of expenses) {
    if (expense.date <= asOf) totals.set(expense.date, (totals.get(expense.date) ?? 0) + expense.cents)
  }
  let current = 0
  let previous = 0
  return Array.from({ length: Math.max(thisDays, lastDays) }, (_, i) => {
    current += totals.get(addDays(thisStart, i)) ?? 0
    if (i < lastDays) previous += totals.get(addDays(lastStart, i)) ?? 0
    return {
      day: i + 1,
      current: i + 1 <= dayOfMonth(asOf) ? current : null,
      previous: i < lastDays ? previous : null,
    }
  })
}
