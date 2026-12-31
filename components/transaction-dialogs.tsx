"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { removeTransaction, saveTransaction } from "@/app/actions/finance"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { selectClass } from "@/components/ui/panel"
import { centsToDecimal } from "@/lib/money"
import type { TransactionRow } from "@/lib/services/finance"

export type CategoryOption = { id: string; name: string; type: "INCOME" | "EXPENSE" }

export function CategorySelect({ categories, ...props }: { categories: CategoryOption[] } & React.ComponentProps<"select">) {
  return (
    <select className={`${selectClass} w-full`} {...props}>
      {props.children}
      {(["EXPENSE", "INCOME"] as const).map((type) => (
        <optgroup key={type} label={type === "EXPENSE" ? "Spending" : "Income"}>
          {categories.filter((item) => item.type === type).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

export function TransactionDialog({ categories, today, transaction, children }: {
  categories: CategoryOption[]
  today: string
  transaction?: TransactionRow
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  const finish = (result: { ok: true } | { ok: false; error: string }, message: string) => {
    if (!result.ok) return setError(result.error)
    setOpen(false)
    toast.success(message)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setError("") }}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{transaction ? "Edit transaction" : "Add transaction"}</DialogTitle>
          <DialogDescription>The category decides whether it counts as income or spending.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            const values = Object.fromEntries(new FormData(event.currentTarget))
            start(async () => finish(await saveTransaction(transaction?.id ?? null, values), transaction ? "Transaction updated" : "Transaction added"))
          }}
        >
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="space-y-1.5">
            <Label htmlFor="description">Description</Label>
            <Input id="description" name="description" defaultValue={transaction?.description} maxLength={200} required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="amount">Amount</Label>
              <Input id="amount" name="amount" inputMode="decimal" placeholder="0.00" defaultValue={transaction && centsToDecimal(transaction.cents)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="date">Date</Label>
              <Input id="date" name="date" type="date" defaultValue={transaction?.date ?? today} required />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="categoryId">Category</Label>
            <CategorySelect id="categoryId" name="categoryId" categories={categories} defaultValue={transaction?.categoryId} required />
          </div>
          <div className="flex justify-between gap-3 pt-2">
            {transaction ? (
              <Button
                type="button" variant="outline" className="text-destructive" disabled={pending}
                onClick={() => start(async () => finish(await removeTransaction(transaction.id), "Transaction deleted"))}
              >
                Delete
              </Button>
            ) : <span />}
            <Button disabled={pending}>{pending ? "Saving…" : transaction ? "Save" : "Add transaction"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
