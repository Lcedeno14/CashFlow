"use client"

import { useTransition } from "react"
import { signOut } from "next-auth/react"
import { toast } from "sonner"
import { deleteAccount, saveProfile, signOutEverywhere } from "@/app/actions/account"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function ProfileForm({ name }: { name: string }) {
  const [pending, start] = useTransition()
  return (
    <form
      className="flex items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        const values = Object.fromEntries(new FormData(event.currentTarget))
        start(async () => {
          const result = await saveProfile(values)
          if (result.ok) toast.success("Profile saved")
          else toast.error(result.error)
        })
      }}
    >
      <div className="flex-1 space-y-1.5"><Label htmlFor="name">Name</Label><Input id="name" name="name" defaultValue={name} maxLength={80} required /></div>
      <Button disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
    </form>
  )
}

export function SessionControls() {
  const [pending, start] = useTransition()
  return (
    <Button
      variant="outline" disabled={pending}
      onClick={() => start(async () => {
        const result = await signOutEverywhere()
        if (result.ok) await signOut({ callbackUrl: "/login" })
        else toast.error(result.error)
      })}
    >
      Sign out everywhere
    </Button>
  )
}

export function DangerZone() {
  return (
    <ConfirmDialog
      title="Delete your account?"
      description="This removes every transaction, category and budget. It can't be undone."
      confirm="Delete my account"
      action={async () => {
        const result = await deleteAccount()
        if (result.ok) await signOut({ callbackUrl: "/login" })
        else toast.error(result.error)
      }}
    >
      <Button variant="outline" className="text-destructive">Delete account</Button>
    </ConfirmDialog>
  )
}
