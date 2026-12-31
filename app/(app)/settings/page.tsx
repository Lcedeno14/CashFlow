import type { Metadata } from "next"
import { DangerZone, ProfileForm, SessionControls } from "@/components/settings-forms"
import { PageHeader, Panel } from "@/components/ui/panel"
import { requireUser } from "@/lib/auth"

export const metadata: Metadata = { title: "Settings" }

const ACCESS = { ADMIN: "Admin", MEMBER: "Member", VIEWER: "View only" }

export default async function SettingsPage() {
  const user = await requireUser()
  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" />
      <div className="space-y-6">
        <Panel title="Profile">
          <ProfileForm name={user.name ?? ""} />
          <dl className="mt-5 grid gap-3 border-t pt-4 text-sm sm:grid-cols-3">
            <div className="min-w-0"><dt className="text-muted-foreground">Email</dt><dd className="truncate">{user.isDemo ? "Demo workspace" : user.email}</dd></div>
            <div><dt className="text-muted-foreground">Sign-in</dt><dd>{user.isDemo ? "Demo" : user.accounts.length ? "Google" : "Email and password"}</dd></div>
            <div><dt className="text-muted-foreground">Access</dt><dd>{ACCESS[user.role]}</dd></div>
          </dl>
        </Panel>
        <Panel title="Sessions" note="Signs you out on every device, including this one"><SessionControls /></Panel>
        <Panel title="Delete account" note="Permanently removes your account and all of its data"><DangerZone /></Panel>
      </div>
    </div>
  )
}
