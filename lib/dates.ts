/**
 * Transactions are calendar dates, not instants. They travel as "YYYY-MM-DD"
 * strings and are only turned into UTC-midnight Dates at the database edge,
 * so no timezone can move an entry to a different day or month.
 */
export type ISODate = string

const DAY = 86_400_000

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export const toDate = (iso: ISODate) => new Date(`${iso}T00:00:00Z`)
export const toISO = (date: Date): ISODate => date.toISOString().slice(0, 10)

export function today(timeZone = "America/Los_Angeles", now = new Date()): ISODate {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}

export const addDays = (iso: ISODate, days: number) => toISO(new Date(toDate(iso).getTime() + days * DAY))
export const daysBetween = (from: ISODate, to: ISODate) =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY)

export const monthStart = (iso: ISODate): ISODate => `${iso.slice(0, 7)}-01`
export const dayOfMonth = (iso: ISODate) => Number(iso.slice(8, 10))

export function daysInMonth(iso: ISODate): number {
  return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).getUTCDate()
}

/** Adds months, clamping to the last valid day (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(iso: ISODate, months: number): ISODate {
  const first = new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1 + months, 1))
  const start = toISO(first)
  const day = Math.min(dayOfMonth(iso), daysInMonth(start))
  return `${start.slice(0, 7)}-${String(day).padStart(2, "0")}`
}

export function formatDate(iso: ISODate): string {
  return toDate(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  })
}

export function formatMonth(iso: ISODate, withYear = false): string {
  return toDate(monthStart(iso)).toLocaleDateString("en-US", {
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  })
}
