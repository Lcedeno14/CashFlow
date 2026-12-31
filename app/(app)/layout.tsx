import { AppNav } from "@/components/app-nav"
import { requireUser } from "@/lib/auth"
import { can } from "@/lib/rbac"

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser()
  return (
    <>
      <AppNav
        name={user.name ?? "Your account"}
        email={user.isDemo ? "Temporary demo workspace" : user.email}
        admin={can(user.role, "admin:read")}
      />
      {(user.isDemo || user.role === "VIEWER") && (
        <p className="border-b bg-muted px-4 py-2 text-center text-sm">
          {user.isDemo
            ? "You're in a private demo with sample data. Change anything you like; it's deleted after 24 hours."
            : "Your account has view-only access."}
        </p>
      )}
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </>
  )
}
