/** All arithmetic happens in integer cents; the database stores DECIMAL(14,2). */

export const MAX_CENTS = 1_000_000_000 // $10M per entry

export function decimalToCents(value: { toString(): string } | string | number): number {
  return Math.round(Number(value.toString()) * 100)
}

export function centsToDecimal(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new Error("Amount must be whole cents")
  const sign = cents < 0 ? "-" : ""
  const abs = Math.abs(cents)
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`
}

/**
 * Parses user or bank input such as "$1,234.50", "-12" or "(45.00)".
 * Returns signed cents, or null when the text is not a clean amount.
 */
export function parseMoney(input: string): number | null {
  let text = input.trim()
  let negative = false
  if (/^\(.*\)$/.test(text)) {
    negative = true
    text = text.slice(1, -1).trim()
  }
  const signed = /^([+-]?)\s*\$?\s*([+-]?)\s*(.*)$/.exec(text)
  if (!signed) return null
  if (signed[1] && signed[2]) return null
  if (signed[1] === "-" || signed[2] === "-") negative = !negative
  const body = signed[3]
  if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d{1,2})?$/.test(body) || !/\d/.test(body)) return null
  const [whole, fraction = ""] = body.replace(/,/g, "").split(".")
  const cents = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0"))
  if (!Number.isSafeInteger(cents)) return null
  return negative && cents !== 0 ? -cents : cents
}

const full = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
const whole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
})
const compact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
})

export const formatMoney = (cents: number) => full.format(cents / 100)
export const formatMoneyWhole = (cents: number) => whole.format(cents / 100)
export const formatMoneyCompact = (cents: number) => compact.format(cents / 100)
