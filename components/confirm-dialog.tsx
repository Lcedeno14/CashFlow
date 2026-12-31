"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

export function ConfirmDialog({ title, description, confirm, action, children }: {
  title: string
  description: string
  confirm: string
  action: () => Promise<void>
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
          <Button variant="destructive" disabled={pending} onClick={() => start(async () => { await action(); setOpen(false) })}>{confirm}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
