"use client"

import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts"
import type { PacePoint } from "@/lib/analytics/insights"
import type { MonthRow } from "@/lib/analytics/queries"
import { formatMonth } from "@/lib/dates"
import { formatMoney, formatMoneyCompact, formatMoneyWhole } from "@/lib/money"

const axis = { tick: { fill: "var(--muted-foreground)", fontSize: 12 }, tickLine: false, axisLine: false } as const

type Item = { label: string; value: number | null; color?: string }

function TooltipCard({ title, items }: { title: string; items: Item[] }) {
  return (
    <div className="rounded-md border bg-card px-3 py-2 text-sm shadow-md">
      <p className="mb-1 font-medium">{title}</p>
      {items.filter((item) => item.value !== null).map((item) => (
        <p key={item.label} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: item.color ?? "transparent" }} />
          <span className="text-muted-foreground">{item.label}</span>
          <span className="ml-auto pl-4 tabular-nums">{formatMoney(item.value!)}</span>
        </p>
      ))}
    </div>
  )
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-4 text-sm text-muted-foreground">
      {items.map(([label, color]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: color }} />{label}
        </li>
      ))}
    </ul>
  )
}

function DataTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="w-fit text-muted-foreground hover:text-foreground">Show as table</summary>
      <div className="mt-2 max-h-64 overflow-auto">
        <table className="w-full tabular-nums">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              {head.map((cell, i) => <th key={cell} className={i ? "py-1.5 text-right font-medium" : "py-1.5 font-medium"}>{cell}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[0]} className="border-b last:border-0">
                {row.map((cell, i) => <td key={i} className={i ? "py-1.5 text-right" : "py-1.5"}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

export function MonthlyChart({ data }: { data: MonthRow[] }) {
  return (
    <>
      <Legend items={[["Income", "var(--series-1)"], ["Spending", "var(--series-2)"]]} />
      <div className="h-64" role="img" aria-label="Income and spending by month. The same figures are in the table below.">
        <ResponsiveContainer>
          <BarChart data={data} barGap={2} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="month" tickFormatter={(value) => formatMonth(value)} {...axis} />
            <YAxis width={52} tickFormatter={formatMoneyCompact} {...axis} />
            <Tooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as MonthRow | undefined
                if (!active || !row) return null
                return (
                  <TooltipCard
                    title={formatMonth(row.month, true)}
                    items={[
                      { label: "Income", value: row.income, color: "var(--series-1)" },
                      { label: "Spending", value: row.expense, color: "var(--series-2)" },
                      { label: "Net", value: row.net },
                    ]}
                  />
                )
              }}
            />
            <Bar dataKey="income" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            <Bar dataKey="expense" fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <DataTable
        head={["Month", "Income", "Spending", "Net", "Running net"]}
        rows={data.map((row) => [formatMonth(row.month, true), ...[row.income, row.expense, row.net, row.cumulative].map(formatMoneyWhole)])}
      />
    </>
  )
}

/** Evenly spaced, round axis steps with headroom for the forecast label. */
function niceTicks(max: number): number[] {
  const rough = Math.max(max * 1.1, 10_000) / 4
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].find((multiple) => multiple * power >= rough)! * power
  return [0, 1, 2, 3, 4].map((i) => i * step)
}

export function PaceChart({ data, projected }: { data: PacePoint[]; projected: number }) {
  const ticks = niceTicks(Math.max(projected, ...data.map((row) => Math.max(row.current ?? 0, row.previous ?? 0))))
  return (
    <>
      <Legend items={[["This month", "var(--series-1)"], ["Last month", "var(--series-2)"]]} />
      <div className="h-64" role="img" aria-label="Running total of spending by day. The same figures are in the table below.">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="day" ticks={[1, 8, 15, 22, 29]} {...axis} />
            <YAxis
              width={52}
              tickFormatter={formatMoneyCompact}
              domain={[0, ticks[4]]}
              ticks={ticks}
              {...axis}
            />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)" }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as PacePoint | undefined
                if (!active || !row) return null
                return (
                  <TooltipCard
                    title={`Day ${row.day}`}
                    items={[
                      { label: "This month", value: row.current, color: "var(--series-1)" },
                      { label: "Last month", value: row.previous, color: "var(--series-2)" },
                      { label: "Month-end forecast", value: projected },
                    ]}
                  />
                )
              }}
            />
            <ReferenceLine
              y={projected}
              stroke="var(--muted-foreground)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              label={{ value: `Forecast ${formatMoneyWhole(projected)}`, position: "insideTopLeft", dy: -20, fill: "var(--foreground)", fontSize: 12 }}
            />
            <Line dataKey="previous" stroke="var(--series-2)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="current" stroke="var(--series-1)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <DataTable
        head={["Day", "This month", "Last month"]}
        rows={data.map((row) => [String(row.day), ...[row.current, row.previous].map((value) => (value === null ? "–" : formatMoneyWhole(value)))])}
      />
    </>
  )
}
