import type { Metadata } from "next"
import Link from "next/link"
import { CategorySelect, TransactionDialog } from "@/components/transaction-dialogs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Empty, PageHeader, selectClass } from "@/components/ui/panel"
import { requireUser } from "@/lib/auth"
import { formatDate, today } from "@/lib/dates"
import { formatMoney } from "@/lib/money"
import { can } from "@/lib/rbac"
import { listCategories, listTransactions } from "@/lib/services/finance"
import { cn } from "@/lib/utils"
import { transactionFilters, type TransactionFilters } from "@/lib/validation"

export const metadata: Metadata = { title: "Transactions" }

function query(filters: TransactionFilters, changes: Partial<TransactionFilters> = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries({ ...filters, ...changes })) if (value) params.set(key, String(value))
  return params.toString()
}

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser()
  const filters = transactionFilters.parse(await searchParams)
  const [{ rows, total, page, pages }, categories] = await Promise.all([listTransactions(user.id, filters), listCategories(user.id)])
  const writable = can(user.role, "finance:write")
  const filtered = Boolean(filters.q || filters.category || filters.type || filters.from || filters.to)

  const sortLink = (column: "date" | "amount", label: string) => {
    const active = filters.sort === column
    const dir = active && filters.dir === "desc" ? "asc" : "desc"
    return (
      <Link href={`/transactions?${query(filters, { sort: column, dir, page: 1 })}`} className="hover:text-foreground">
        {label} {active && <span aria-label={filters.dir === "asc" ? "ascending" : "descending"}>{filters.dir === "asc" ? "↑" : "↓"}</span>}
      </Link>
    )
  }

  return (
    <>
      <PageHeader title="Transactions" note={`${total.toLocaleString("en-US")} ${filtered ? "matching" : "total"}`}>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><a href={`/api/export?${query(filters)}`}>Export CSV</a></Button>
          {writable && (
            <>
              <Button variant="outline" asChild><Link href="/transactions/import">Import CSV</Link></Button>
              <TransactionDialog categories={categories} today={today()}><Button>Add transaction</Button></TransactionDialog>
            </>
          )}
        </div>
      </PageHeader>

      <form key={query(filters)} className="mb-4 flex flex-wrap items-end gap-3" action="/transactions">
        <Input name="q" defaultValue={filters.q} placeholder="Search descriptions" aria-label="Search descriptions" className="w-full bg-card sm:w-52" />
        <div className="w-44"><CategorySelect name="category" aria-label="Category" categories={categories} defaultValue={filters.category}><option value="">All categories</option></CategorySelect></div>
        <select name="type" aria-label="Type" defaultValue={filters.type} className={selectClass}>
          <option value="">Income and spending</option><option value="EXPENSE">Spending</option><option value="INCOME">Income</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">From <Input type="date" name="from" defaultValue={filters.from} className="w-auto bg-card" /></label>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">to <Input type="date" name="to" defaultValue={filters.to} className="w-auto bg-card" /></label>
        <input type="hidden" name="sort" value={filters.sort} /><input type="hidden" name="dir" value={filters.dir} />
        <Button variant="outline">Apply</Button>
        {filtered && <Button variant="link" asChild><Link href="/transactions">Clear</Link></Button>}
      </form>

      <div className="relative overflow-x-auto rounded-lg border bg-card">
        {rows.length === 0 ? <Empty>{filtered ? "Nothing matches these filters." : "No transactions yet. Add one or import a CSV."}</Empty> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="px-2.5 sm:px-4 py-3 font-medium">{sortLink("date", "Date")}</th>
                <th className="px-2.5 sm:px-4 py-3 font-medium">Description</th>
                <th className="hidden px-2.5 sm:px-4 py-3 font-medium sm:table-cell">Category</th>
                <th className="px-2.5 sm:px-4 py-3 text-right font-medium">{sortLink("amount", "Amount")}</th>
                {writable && <th className="px-2.5 sm:px-4 py-3"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b last:border-0">
                  <td className="px-2.5 sm:px-4 py-2.5 whitespace-nowrap">{formatDate(row.date)}</td>
                  <td className="w-full max-w-0 px-2.5 sm:px-4 py-2.5 font-medium sm:w-auto sm:max-w-72">
                    <span className="block truncate">{row.description}</span>
                    <span className="block truncate text-xs font-normal text-muted-foreground sm:hidden">{row.category}</span>
                  </td>
                  <td className="hidden px-2.5 sm:px-4 py-2.5 whitespace-nowrap text-muted-foreground sm:table-cell">{row.category}</td>
                  <td className={cn("px-2.5 sm:px-4 py-2.5 text-right whitespace-nowrap tabular-nums", row.type === "INCOME" && "text-positive")}>
                    {row.type === "INCOME" ? "+" : "−"}{formatMoney(row.cents)}
                  </td>
                  {writable && (
                    <td className="px-2.5 sm:px-4 py-1.5 text-right">
                      <TransactionDialog categories={categories} today={today()} transaction={row}>
                        <Button variant="ghost" size="sm" aria-label={`Edit ${row.description}`}>Edit</Button>
                      </TransactionDialog>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? <Button variant="outline" size="sm" asChild><Link href={`/transactions?${query(filters, { page: page - 1 })}`}>Previous</Link></Button> : <span />}
          <span className="text-muted-foreground">Page {page} of {pages}</span>
          {page < pages ? <Button variant="outline" size="sm" asChild><Link href={`/transactions?${query(filters, { page: page + 1 })}`}>Next</Link></Button> : <span />}
        </nav>
      )}
    </>
  )
}
