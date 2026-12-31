import { authorize } from "@/lib/auth"
import { csvCell } from "@/lib/csv"
import { AppError } from "@/lib/errors"
import { centsToDecimal } from "@/lib/money"
import { exportTransactions } from "@/lib/services/finance"
import { transactionFilters } from "@/lib/validation"

export async function GET(request: Request) {
  try {
    const user = await authorize("finance:read")
    const filters = transactionFilters.parse(Object.fromEntries(new URL(request.url).searchParams))
    const rows = await exportTransactions(user.id, filters)
    const lines = rows.map((row) =>
      [
        row.date,
        csvCell(row.description),
        csvCell(row.category),
        centsToDecimal(row.type === "EXPENSE" ? -row.cents : row.cents),
      ].join(","),
    )
    return new Response(["Date,Description,Category,Amount", ...lines].join("\r\n") + "\r\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="cashflow-transactions.csv"',
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    if (error instanceof AppError) return new Response(error.message, { status: 401 })
    throw error
  }
}
