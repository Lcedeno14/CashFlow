import type { Metadata } from "next"
import { RoleSelect } from "@/components/role-select"
import { Stat } from "@/components/finance-ui"
import { Empty, PageHeader, Panel } from "@/components/ui/panel"
import { requireUser } from "@/lib/auth"
import { getAdminOverview } from "@/lib/services/users"

export const metadata: Metadata = { title: "Admin" }

const when = (date: Date) => date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" })

export default async function AdminPage() {
  const admin = await requireUser("admin:read")
  const { users, members, demos, audit } = await getAdminOverview()
  const label = (id: string | null) => users.find((user) => user.id === id)?.email ?? "Former user"
  return (
    <>
      <PageHeader title="Admin" note="Account details only. No one's financial data is visible here." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2"><Stat label="Accounts" value={String(members)} /><Stat label="Active demos" value={String(demos)} /></div>
      <Panel title="People" note={members > users.length ? `Newest ${users.length}` : undefined}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="py-2 pr-4 font-medium">Account</th><th className="py-2 pr-4 font-medium">Sign-in</th><th className="py-2 pr-4 font-medium">Joined</th><th className="py-2 font-medium">Access</th></tr></thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-b last:border-0">
                  <td className="py-2.5 pr-4"><span className="font-medium">{user.name ?? "No name"}</span><span className="block text-muted-foreground">{user.email}</span></td>
                  <td className="py-2.5 pr-4">{user.accounts.length ? "Google" : "Password"}</td>
                  <td className="py-2.5 pr-4 whitespace-nowrap">{when(user.createdAt)}</td>
                  <td className="py-2.5"><RoleSelect userId={user.id} email={user.email} role={user.role} disabled={user.id === admin.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Recent access changes" className="mt-6">
        {audit.length === 0 ? <Empty>No changes yet.</Empty> : (
          <ul className="divide-y text-sm">
            {audit.map((entry) => <li key={entry.id} className="py-2">{when(entry.createdAt)}: {label(entry.actorId)} changed {label(entry.targetId)} from {entry.detail}</li>)}
          </ul>
        )}
      </Panel>
    </>
  )
}
