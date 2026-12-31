import { describe, expect, it } from "vitest"
import { addMonths, daysInMonth, isISODate, today } from "@/lib/dates"
import { centsToDecimal, decimalToCents, parseMoney } from "@/lib/money"

describe("money", () => {
  it.each([
    ["42", 4200], ["42.5", 4250], ["$1,234.56", 123456], ["-12.00", -1200],
    ["(45.00)", -4500], ["-$3.10", -310], ["$-3.10", -310], [".99", 99], ["0.07", 7],
  ])("parses %s", (text, cents) => expect(parseMoney(text)).toBe(cents))

  it.each(["", "abc", "1.234", "1,23.00", "12 34", "1e5", "--5", "$", "NaN"])("rejects %j", (text) =>
    expect(parseMoney(text)).toBeNull())

  it("round-trips without floating point drift", () => {
    for (const cents of [1, 10, 29, 1999, 110, 123456789]) {
      expect(decimalToCents(centsToDecimal(cents))).toBe(cents)
      expect(parseMoney(centsToDecimal(-cents))).toBe(-cents)
    }
  })
})

describe("dates", () => {
  it("clamps month arithmetic to real days", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28")
    expect(addMonths("2028-03-31", -1)).toBe("2028-02-29")
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15")
    expect(daysInMonth("2028-02-01")).toBe(29)
  })
  it("rejects dates that don't exist", () => {
    expect(isISODate("2026-02-30")).toBe(false)
    expect(isISODate("2026-13-01")).toBe(false)
    expect(isISODate("2026-12-31")).toBe(true)
  })
  it("uses the local calendar day, not the UTC one", () => {
    expect(today("America/Los_Angeles", new Date("2027-01-01T03:00:00Z"))).toBe("2026-12-31")
  })
})
