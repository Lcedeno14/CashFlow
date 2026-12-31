import { redirect } from "next/navigation"
import { Logo } from "@/components/logo"
import { getCurrentUser } from "@/lib/auth"

const FEATURES = [
  ["Month-end forecast", "Projects where spending will land, and shows how accurate it has been."],
  ["Recurring charges", "Finds subscriptions on its own and points out price increases."],
  ["Unusual spending", "Flags purchases that are out of line with your normal pattern."],
  ["CSV import", "Bring in a bank export. Repeat uploads never create duplicates."],
]

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/dashboard")
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-[#08251c] p-12 text-white lg:flex">
        <Logo />
        <div className="max-w-md">
          <p className="font-display text-4xl leading-tight font-medium tracking-tight">Know where your money goes next.</p>
          <dl className="mt-10 space-y-5">
            {FEATURES.map(([title, text]) => (
              <div key={title}>
                <dt className="font-medium">{title}</dt>
                <dd className="mt-0.5 text-sm text-white/70">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="text-sm text-white/70">Next.js, TypeScript and PostgreSQL</p>
      </div>
      <div className="flex flex-col justify-center px-6 py-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Logo /></div>
          {children}
        </div>
      </div>
    </main>
  )
}
