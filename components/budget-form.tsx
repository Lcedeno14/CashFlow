"use client"

import { useTransition } from "react"
import { toast } from "sonner"
import { removeBudget, saveBudget } from "@/app/actions/finance"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { BudgetRow } from "@/lib/analytics/queries"
import { centsToDecimal } from "@/lib/money"

export function BudgetForm({ rows }: { rows: BudgetRow[] }) {
  const [pending, start] = useTransition()
  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <form
          key={`${row.categoryId}:${row.limitCents}`}
          className="flex items-center gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            const amount = String(new FormData(event.currentTarget).get("amount")).trim()
            start(async () => {
              if (!amount && !row.budgetId) return
              const result = amount ? await saveBudget({ categoryId: row.categoryId, amount }) : await removeBudget(row.budgetId!)
              if (result.ok) toast.success(amount ? `${row.category} budget saved` : `${row.category} budget removed`)
              else toast.error(result.error)
            })
          }}
        >
          <span className="min-w-0 flex-1 truncate text-sm">{row.category}</span>
          <Input
            name="amount" inputMode="decimal" placeholder="No limit" className="w-28 text-right"
            aria-label={`${row.category} monthly limit`}
            defaultValue={row.limitCents === null ? "" : centsToDecimal(row.limitCents)}
          />
          <Button variant="outline" size="sm" disabled={pending} aria-label={`Save ${row.category} limit`}>Save</Button>
        </form>
      ))}
    </div>
  )
}
