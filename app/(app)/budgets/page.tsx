import type { Metadata } from "next"
import { CategoryManager } from "@/components/category-manager"
import { BudgetForm } from "@/components/budget-form"
import { BudgetMeter } from "@/components/finance-ui"
import { Empty, PageHeader, Panel } from "@/components/ui/panel"
import { getBudgetStatus } from "@/lib/analytics/queries"
import { requireUser } from "@/lib/auth"
import { daysBetween, daysInMonth, addDays, monthStart, today } from "@/lib/dates"
import { formatMoneyWhole } from "@/lib/money"
import { can } from "@/lib/rbac"
import { FALLBACK, listCategories } from "@/lib/services/finance"

export const metadata: Metadata = { title: "Budgets" }

export default async function BudgetsPage() {
  const user = await requireUser()
  const asOf = today()
  const [budgets, categories] = await Promise.all([getBudgetStatus(user.id, asOf), listCategories(user.id)])
  const writable = can(user.role, "finance:write")
  const active = budgets.filter((row) => row.limitCents !== null)
  const spent = active.reduce((sum, row) => sum + row.spentCents, 0)
  const limit = active.reduce((sum, row) => sum + row.limitCents!, 0)
  const daysLeft = daysBetween(asOf, addDays(monthStart(asOf), daysInMonth(asOf) - 1))
  const builtIn: string[] = Object.values(FALLBACK)

  return (
    <>
      <PageHeader
        title="Budgets"
        note={active.length ? `${formatMoneyWhole(spent)} of ${formatMoneyWhole(limit)} used, ${daysLeft === 0 ? "last day of the month" : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left this month`}` : "Set a monthly limit for any spending category"}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title="This month">
          {active.length === 0 ? <Empty>No budgets yet.</Empty> : (
            <div className="space-y-5">
              {active.map((row) => <BudgetMeter key={row.categoryId} name={row.category} spent={row.spentCents} limit={row.limitCents!} />)}
            </div>
          )}
        </Panel>
        {writable && (
          <div className="space-y-6">
            <Panel title="Monthly limits" note="Clear an amount to remove that budget"><BudgetForm rows={budgets} /></Panel>
            <Panel title="Categories" note="Deleting one moves its transactions to Other">
              <CategoryManager
                categories={categories.map((item) => ({ id: item.id, name: item.name, type: item.type, count: item._count.transactions, builtIn: builtIn.includes(item.name) }))}
              />
            </Panel>
          </div>
        )}
      </div>
    </>
  )
}
