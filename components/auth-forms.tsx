"use client"

import Link from "next/link"
import { useState, useTransition } from "react"
import { signIn } from "next-auth/react"
import { register } from "@/app/actions/account"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PASSWORD_REQUIREMENTS } from "@/lib/password"

function GoogleButton() {
  return (
    <Button variant="outline" className="h-10 w-full" onClick={() => signIn("google", { callbackUrl: "/dashboard" })}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.1h6.5c-.1 1-.8 2.6-2.4 3.6l3.7 2.9c2.300-2.100 3.700-5.100 3.700-8.400z" />
        <path fill="#34A853" d="M12 24c3.200 0 6-1.100 7.900-2.900l-3.700-2.900c-1 .7-2.400 1.200-4.200 1.200-3.200 0-5.800-2.100-6.800-5l-3.900 3C3.300 21.300 7.300 24 12 24z" />
        <path fill="#FBBC05" d="M5.200 14.400c-.2-.7-.4-1.500-.4-2.400s.1-1.600.4-2.400l-3.900-3C.5 8.200 0 10 0 12s.5 3.800 1.300 5.400l3.900-3z" />
        <path fill="#EA4335" d="M12 4.600c2.200 0 3.800 1 4.600 1.800l3.400-3.300C17.900 1.200 15.200 0 12 0 7.300 0 3.300 2.700 1.300 6.600l3.900 3c1-2.900 3.600-5 6.800-5z" />
      </svg>
      Continue with Google
    </Button>
  )
}

const Divider = () => (
  <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
    or
  </div>
)

const Message = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="mb-4 rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive">{children}</p>
)

export function LoginForm({ google, failed, created }: { google: boolean; failed: boolean; created: boolean }) {
  const [error, setError] = useState(failed ? "That sign-in didn't work. Please try again." : "")
  const [pending, start] = useTransition()

  const submit = (provider: "credentials" | "demo", values: Record<string, string> = {}) =>
    start(async () => {
      setError("")
      const result = await signIn(provider, { ...values, redirect: false })
      if (result?.ok && !result.error) window.location.assign("/dashboard")
      else setError(!result?.error || result.error === "CredentialsSignin" ? "Incorrect email or password." : result.error)
    })

  return (
    <>
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">
        {created ? "Your account is ready. Sign in to get started." : "Or open the demo. No account needed."}
      </p>
      {error && <Message>{error}</Message>}
      <Button className="h-10 w-full" disabled={pending} onClick={() => submit("demo")}>
        {pending ? "One moment…" : "Explore the live demo"}
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">
        Opens a private workspace with 14 months of sample data. It&apos;s deleted after 24 hours.
      </p>
      <Divider />
      {google && <div className="mb-4"><GoogleButton /></div>}
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          submit("credentials", Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>)
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <Button variant="outline" className="h-10 w-full" disabled={pending}>Sign in with email</Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">
        New here? <Link href="/register" className="font-medium text-foreground underline underline-offset-4">Create an account</Link>
      </p>
    </>
  )
}

export function RegisterForm({ google }: { google: boolean }) {
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">Create your account</h1>
      {error && <Message>{error}</Message>}
      {google && (<><GoogleButton /><Divider /></>)}
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
          start(async () => {
            setError("")
            const result = await register(values)
            if (!result.ok) return setError(result.error)
            const login = await signIn("credentials", { email: values.email, password: values.password, redirect: false })
            window.location.assign(login?.ok && !login.error ? "/dashboard" : "/login?created=1")
          })
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="name">Name</Label>
          <Input id="name" name="name" autoComplete="name" maxLength={80} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" autoComplete="new-password" aria-describedby="password-help" required />
          <p id="password-help" className="text-xs text-muted-foreground">{PASSWORD_REQUIREMENTS}</p>
        </div>
        <Button className="h-10 w-full" disabled={pending}>{pending ? "Creating account…" : "Create account"}</Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">
        Already have an account? <Link href="/login" className="font-medium text-foreground underline underline-offset-4">Sign in</Link>
      </p>
    </>
  )
}
