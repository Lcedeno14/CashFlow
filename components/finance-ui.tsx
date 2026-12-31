import Link from "next/link"
import { AlertTriangle, ArrowDown, ArrowUp } from "lucide-react"
import { formatMoney, formatMoneyWhole } from "@/lib/money"
import { cn } from "@/lib/utils"

/** Percent change with its direction spelled out for screen readers. */
export function Delta({ now, before, upIsGood, label }: { now: number; before: number; upIsGood: boolean; label?: string }) {
  if (before === 0) return <span className="text-sm text-muted-foreground">No earlier data</span>
  const change = ((now - before) / Math.abs(before)) * 100
  const flat = Math.abs(change) < 0.5
  const good = change > 0 === upIsGood
  return (
    <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
      {flat ? <span>Flat</span> : (
        <span className={cn("inline-flex items-center gap-0.5 font-medium", good ? "text-positive" : "text-destructive")}>
          {change > 0 ? <ArrowUp className="size-3.5" aria-label="Up" /> : <ArrowDown className="size-3.5" aria-label="Down" />}
          {Math.abs(change).toFixed(0)}%
        </span>
      )}
      {label && <span>{label}</span>}
    </span>
  )
}

export function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      <div className="mt-1.5 min-h-5">{children}</div>
    </div>
  )
}

export function BudgetMeter({ name, spent, limit }: { name: string; spent: number; limit: number }) {
  const pct = (spent / limit) * 100
  const over = spent > limit
  const near = !over && pct >= 85
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{name}</span>
        <span className="text-right text-muted-foreground tabular-nums">{formatMoneyWhole(spent)} of {formatMoneyWhole(limit)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${name} budget used`}
        aria-valuenow={Math.min(100, Math.round(pct))}
        aria-valuetext={`${Math.round(pct)}% used`}
        className="h-2 overflow-hidden rounded-full bg-(--series-1-track)"
      >
        <div className={cn("h-full rounded-full bg-series-1", near && "bg-warning", over && "bg-destructive")} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
        {(over || near) && <AlertTriangle className="size-3" aria-hidden />}
        {over ? `${formatMoney(spent - limit)} over budget` : `${formatMoney(limit - spent)} left${near ? ", close to the limit" : ""}`}
      </p>
    </div>
  )
}

export function Segmented({ options, value, href }: { options: { value: string; label: string }[]; value: string; href: (value: string) => string }) {
  return (
    <nav aria-label="Date range" className="flex rounded-md border bg-card p-0.5 text-sm">
      {options.map((option) => (
        <Link
          key={option.value}
          href={href(option.value)}
          scroll={false}
          aria-current={option.value === value ? "true" : undefined}
          className={cn("rounded-sm px-3 py-1.5 text-muted-foreground", option.value === value && "bg-muted font-medium text-foreground")}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  )
}
