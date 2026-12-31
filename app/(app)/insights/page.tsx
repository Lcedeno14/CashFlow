import type { Metadata } from "next"
import { Empty, PageHeader, Panel } from "@/components/ui/panel"
import { Stat } from "@/components/finance-ui"
import { BACKTEST_DAY, backtestForecast, detectAnomalies, detectRecurring, forecastMonth } from "@/lib/analytics/insights"
import { getExpenseHistory } from "@/lib/analytics/queries"
import { requireUser } from "@/lib/auth"
import { addDays, formatDate, today } from "@/lib/dates"
import { formatMoney, formatMoneyWhole } from "@/lib/money"

export const metadata: Metadata = { title: "Insights" }

export default async function InsightsPage() {
  const user = await requireUser()
  const asOf = today()
  const history = await getExpenseHistory(user.id, asOf)
  const forecast = forecastMonth(history, asOf)
  const accuracy = backtestForecast(history, asOf)
  const recurring = detectRecurring(history, asOf)
  const anomalies = detectAnomalies(history, addDays(asOf, -90))
  const annual = recurring.reduce((sum, item) => sum + item.annualCents, 0)

  return (
    <>
      <PageHeader title="Insights" note="Patterns found in your last 13 months of spending" />

      <Panel title="Month-end forecast" note={`Where this month's spending is likely to finish, as of ${formatDate(asOf)}`}>
        <p className="text-5xl font-semibold tracking-tight">{formatMoneyWhole(forecast.projectedCents)}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {accuracy
            ? `Replayed from the ${BACKTEST_DAY}th of each of the last ${accuracy.months} months, it was off by ${accuracy.meanErrorPct.toFixed(1)}% on average.`
            : "Accuracy appears once there are about five months of history to test against."}
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <Stat label="Already spent" value={formatMoney(forecast.spentCents)} />
          <Stat label="Recurring charges still due" value={formatMoney(forecast.recurringDueCents)} />
          <Stat label="Typical daily spending" value={formatMoney(forecast.variableCents)}>
            <span className="text-sm text-muted-foreground">For the days left, based on the last 90</span>
          </Stat>
        </div>
      </Panel>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
        <Panel title="Recurring charges" note={recurring.length ? `${formatMoneyWhole(annual)} a year at current prices` : undefined}>
          {recurring.length === 0 ? <Empty>Nothing yet. A charge appears here after it repeats three times.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">Merchant</th>
                    <th className="py-2 pr-3 font-medium">Next</th>
                    <th className="py-2 pr-3 text-right font-medium">Amount</th>
                    <th className="py-2 text-right font-medium">Per year</th>
                  </tr>
                </thead>
                <tbody>
                  {recurring.map((item) => (
                    <tr key={item.key} className="border-b last:border-0">
                      <td className="py-2.5 pr-3">
                        <span className="font-medium">{item.description}</span>
                        <span className="block text-xs text-muted-foreground capitalize">{item.cadence}</span>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{formatDate(item.nextDate)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {formatMoney(item.cents)}
                        {item.priceChangeCents !== 0 && (
                          <span className="block text-xs text-muted-foreground">
                            {item.priceChangeCents > 0 ? "Up" : "Down"} {formatMoney(Math.abs(item.priceChangeCents))}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-right tabular-nums">{formatMoneyWhole(item.annualCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Unusual spending" note="Last 90 days, compared with your normal range in each category">
          {anomalies.length === 0 ? <Empty>Nothing out of the ordinary.</Empty> : (
            <ul className="divide-y text-sm">
              {anomalies.slice(0, 8).map((item) => (
                <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex justify-between gap-3 font-medium">
                    <span className="min-w-0 truncate">{item.description}</span>
                    <span className="tabular-nums">{formatMoney(item.cents)}</span>
                  </div>
                  <p className="mt-0.5 text-muted-foreground">
                    {formatDate(item.date)}. About {(item.cents / item.typicalCents).toFixed(0)}× your typical {formatMoney(item.typicalCents)} in {item.category}.
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}
