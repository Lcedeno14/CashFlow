"use client"

import { useTransition } from "react"
import { toast } from "sonner"
import { setRole } from "@/app/actions/account"
import { selectClass } from "@/components/ui/panel"
import type { Role } from "@/lib/rbac"

export function RoleSelect({ userId, email, role, disabled }: { userId: string; email: string; role: Role; disabled: boolean }) {
  const [pending, start] = useTransition()
  return (
    <select
      key={role} aria-label={`Access for ${email}`} className={selectClass} defaultValue={role} disabled={disabled || pending}
      onChange={(event) => {
        const next = event.target.value
        start(async () => {
          const result = await setRole({ userId, role: next })
          if (result.ok) toast.success("Access updated")
          else toast.error(result.error)
        })
      }}
    >
      <option value="ADMIN">Admin</option><option value="MEMBER">Member</option><option value="VIEWER">View only</option>
    </select>
  )
}
