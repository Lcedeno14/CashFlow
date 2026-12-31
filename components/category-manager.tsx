"use client"

import { useRef, useTransition } from "react"
import { X } from "lucide-react"
import { toast } from "sonner"
import { addCategory, removeCategory } from "@/app/actions/finance"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { selectClass } from "@/components/ui/panel"

type Item = { id: string; name: string; type: "INCOME" | "EXPENSE"; count: number; builtIn: boolean }

export function CategoryManager({ categories }: { categories: Item[] }) {
  const form = useRef<HTMLFormElement>(null)
  const [pending, start] = useTransition()
  return (
    <>
      {(["EXPENSE", "INCOME"] as const).map((type) => (
        <div key={type} className="mb-4">
          <h3 className="mb-2 text-sm text-muted-foreground">{type === "EXPENSE" ? "Spending" : "Income"}</h3>
          <ul className="flex flex-wrap gap-2">
            {categories.filter((item) => item.type === type).map((item) => (
              <li key={item.id} className="flex items-center gap-1 rounded-md border py-1 pr-1 pl-2.5 text-sm">
                {item.name}
                {item.builtIn ? <span className="w-1.5" /> : (
                  <ConfirmDialog
                    title={`Delete ${item.name}?`}
                    description={item.count ? `Its ${item.count} transactions move to ${type === "EXPENSE" ? "Other Expenses" : "Other Income"}. Any budget for it is removed.` : "It has no transactions."}
                    confirm="Delete category"
                    action={async () => {
                      const result = await removeCategory(item.id)
                      if (result.ok) toast.success(`${item.name} deleted`)
                      else toast.error(result.error)
                    }}
                  >
                    <button className="rounded-sm p-1 text-muted-foreground hover:bg-muted" aria-label={`Delete ${item.name}`}><X className="size-3.5" /></button>
                  </ConfirmDialog>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <form
        ref={form}
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          const values = Object.fromEntries(new FormData(event.currentTarget))
          start(async () => {
            const result = await addCategory(values)
            if (!result.ok) return void toast.error(result.error)
            form.current?.reset()
            toast.success("Category added")
          })
        }}
      >
        <Input name="name" placeholder="New category" aria-label="New category name" maxLength={40} required className="w-40 flex-1" />
        <select name="type" aria-label="New category type" className={selectClass}><option value="EXPENSE">Spending</option><option value="INCOME">Income</option></select>
        <Button variant="outline" disabled={pending}>Add</Button>
      </form>
    </>
  )
}
