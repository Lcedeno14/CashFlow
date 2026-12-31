import type { Metadata } from "next"
import Link from "next/link"
import { MonthlyChart, PaceChart } from "@/components/charts/charts"
import { BudgetMeter, Delta, Segmented, Stat } from "@/components/finance-ui"
import { TransactionDialog } from "@/components/transaction-dialogs"
import { Button } from "@/components/ui/button"
import { Empty, PageHeader, Panel } from "@/components/ui/panel"
import { forecastMonth, spendingPace } from "@/lib/analytics/insights"
import {
  getBudgetStatus, getExpenseHistory, getMonthly, getSpendingByCategory, getTopMerchants, getTotals, parseRange, periodsFor,
} from "@/lib/analytics/queries"
import { requireUser } from "@/lib/auth"
import { formatDate, today } from "@/lib/dates"
import { formatMoney, formatMoneyWhole } from "@/lib/money"
import { can } from "@/lib/rbac"
import { listCategories } from "@/lib/services/finance"

export const metadata: Metadata = { title: "Dashboard" }

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const user = await requireUser()
  const range = parseRange((await searchParams).range)
  const asOf = today()
  const { current, previous } = periodsFor(range, asOf)
  const [totals, monthly, categories, merchants, budgets, history, allCategories] = await Promise.all([
    getTotals(user.id, current, previous),
    getMonthly(user.id, current),
    getSpendingByCategory(user.id, current, previous),
    getTopMerchants(user.id, current),
    getBudgetStatus(user.id, asOf),
    getExpenseHistory(user.id, asOf),
    listCategories(user.id),
  ])

  const now = totals.current
  const before = totals.previous
  const rate = (t: typeof now) => (t.income > 0 ? ((t.income - t.expense) / t.income) * 100 : null)
  const savings = rate(now)
  const savingsBefore = rate(before)
  const forecast = forecastMonth(history, asOf)
  const active = budgets.filter((row) => row.limitCents !== null)
  const largest = Math.max(1, ...categories.map((row) => row.cents))
  const versus = `vs prior ${range} months`
  const writable = can(user.role, "finance:write")

  return (
    <>
      <PageHeader title="Dashboard" note={`${formatDate(current.from)} to ${formatDate(current.to)}`}>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            options={["3", "6", "12"].map((value) => ({ value, label: `${value} months` }))}
            value={String(range)}
            href={(value) => `/dashboard?range=${value}`}
          />
          {writable && <TransactionDialog categories={allCategories} today={asOf}><Button>Add transaction</Button></TransactionDialog>}
        </div>
      </PageHeader>

      {history.length === 0 && now.income === 0 && (
        <div className="mb-6 rounded-lg border bg-card p-6">
          <h2 className="font-semibold">Start with your bank history</h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">
            Import a CSV from your bank and the charts, recurring charges and forecast fill in.
          </p>
          <Button asChild><Link href="/transactions/import">Import a CSV</Link></Button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Net saved" value={formatMoneyWhole(now.income - now.expense)}>
          <Delta now={now.income - now.expense} before={before.income - before.expense} upIsGood label={versus} />
        </Stat>
        <Stat label="Income" value={formatMoneyWhole(now.income)}><Delta now={now.income} before={before.income} upIsGood label={versus} /></Stat>
        <Stat label="Spending" value={formatMoneyWhole(now.expense)}><Delta now={now.expense} before={before.expense} upIsGood={false} label={versus} /></Stat>
        <Stat label="Savings rate" value={savings === null ? "–" : `${savings.toFixed(1)}%`}>
          <span className="text-sm text-muted-foreground">{savingsBefore === null ? "No earlier data" : `${savingsBefore.toFixed(1)}% in the prior ${range} months`}</span>
        </Stat>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <Panel title="Income and spending" note="By month"><MonthlyChart data={monthly} /></Panel>
        <Panel
          title="Spending this month"
          note={`${formatMoneyWhole(forecast.spentCents)} so far`}
          action={<Link href="/insights" className="text-sm font-medium text-primary hover:underline">How the forecast works</Link>}
        >
          <PaceChart data={spendingPace(history, asOf)} projected={forecast.projectedCents} />
        </Panel>

        <div className="flex min-w-0 flex-col gap-6">
        <Panel title="Where it went" note={`Spending by category, change ${versus}`}>
          {categories.length === 0 ? <Empty>No spending in this period.</Empty> : (
            <ul className="space-y-3">
              {categories.map((row) => (
                <li key={row.id}>
                  <Link href={`/transactions?category=${row.id}&from=${current.from}&to=${current.to}`} className="group block">
                    <span className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium group-hover:underline">{row.name}</span>
                      <span className="flex items-center gap-3">
                        <Delta now={row.cents} before={row.prevCents} upIsGood={false} />
                        <span className="w-16 text-right tabular-nums">{formatMoneyWhole(row.cents)}</span>
                        <span className="w-10 text-right text-muted-foreground tabular-nums">{row.sharePct.toFixed(0)}%</span>
                      </span>
                    </span>
                    <span className="mt-1.5 block h-2 rounded-r-[4px] bg-series-2" style={{ width: `${Math.max(1, (row.cents / largest) * 100)}%` }} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
          <Panel title="Top merchants">
            {merchants.length === 0 ? <Empty>No spending in this period.</Empty> : (
              <ul className="divide-y text-sm">
                {merchants.map((row) => (
                  <li key={row.merchant} className="flex justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="min-w-0 truncate">{row.merchant} <span className="text-muted-foreground">×{row.count}</span></span>
                    <span className="tabular-nums">{formatMoney(row.cents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="Budgets" note="This month" action={<Link href="/budgets" className="text-sm font-medium text-primary hover:underline">Manage</Link>}>
            {active.length === 0 ? <Empty>No budgets yet.</Empty> : (
              <div className="space-y-4">
                {active.map((row) => <BudgetMeter key={row.categoryId} name={row.category} spent={row.spentCents} limit={row.limitCents!} />)}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}
