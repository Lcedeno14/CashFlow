import type { Metadata } from "next"
import { RegisterForm } from "@/components/auth-forms"
import { googleEnabled } from "@/lib/auth"

export const metadata: Metadata = { title: "Create account" }
export const dynamic = "force-dynamic"

export default function RegisterPage() {
  return <RegisterForm google={googleEnabled()} />
}
