import { createHash } from "node:crypto"
import Papa from "papaparse"
import { isISODate, type ISODate } from "./dates"
import { MAX_CENTS, parseMoney } from "./money"
import type { ImportInput } from "./validation"

export const MAX_IMPORT_ROWS = 5_000

export type ImportRow = {
  line: number
  date: ISODate
  description: string
  cents: number
  type: "INCOME" | "EXPENSE"
  category: string | null
  hash: string
}
export type RowError = { line: number; message: string }

/** Accepts ISO, US (M/D/YYYY) and two-digit-year dates. */
export function parseCsvDate(input: string): ISODate | null {
  const text = input.trim()
  if (isISODate(text.slice(0, 10)) && (text.length === 10 || /[T ]/.test(text[10]))) return text.slice(0, 10)
  const us = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})$/.exec(text)
  if (!us) return null
  const year = us[3].length === 2 ? `20${us[3]}` : us[3]
  const iso = `${year}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`
  return isISODate(iso) ? iso : null
}

export function parseCsv({ csv, mapping, expensesArePositive }: ImportInput) {
  const parsed = Papa.parse<Record<string, string>>(csv.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.trim(),
  })
  const rows: ImportRow[] = []
  const errors: RowError[] = []
  const seen = new Map<string, number>()

  if (parsed.data.length > MAX_IMPORT_ROWS) {
    return { rows, errors: [{ line: 0, message: `Files are limited to ${MAX_IMPORT_ROWS} rows` }] }
  }

  parsed.data.forEach((record, index) => {
    const line = index + 2 // 1-based, after the header
    const date = parseCsvDate(record[mapping.date] ?? "")
    const description = (record[mapping.description] ?? "").trim().slice(0, 200)
    const raw = parseMoney(record[mapping.amount] ?? "")
    if (!date) return errors.push({ line, message: "Unreadable date" })
    if (!description) return errors.push({ line, message: "Missing description" })
    if (raw === null || raw === 0) return errors.push({ line, message: "Unreadable amount" })
    if (Math.abs(raw) > MAX_CENTS) return errors.push({ line, message: "Amount is too large" })

    const signed = expensesArePositive ? -raw : raw
    // Two identical coffees on one day are real, so identical rows are numbered.
    // Re-uploading the same file yields the same numbers and is skipped.
    const base = `${date}|${signed}|${description.toLowerCase()}`
    const nth = (seen.get(base) ?? 0) + 1
    seen.set(base, nth)
    rows.push({
      line,
      date,
      description,
      cents: Math.abs(signed),
      type: signed < 0 ? "EXPENSE" : "INCOME",
      category: (mapping.category && record[mapping.category]?.trim()) || null,
      hash: createHash("sha256").update(`${base}|${nth}`).digest("hex"),
    })
  })
  return { rows, errors }
}

/** Quotes a cell and defuses spreadsheet formula injection. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}
