import type { Metadata } from "next"
import { LoginForm } from "@/components/auth-forms"
import { googleEnabled } from "@/lib/auth"

export const metadata: Metadata = { title: "Sign in" }
export const dynamic = "force-dynamic"

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; created?: string }> }) {
  const { error, created } = await searchParams
  return <LoginForm google={googleEnabled()} failed={Boolean(error)} created={Boolean(created)} />
}
