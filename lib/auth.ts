import { cache } from "react"
import { redirect } from "next/navigation"
import { getServerSession, type NextAuthOptions } from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import GoogleProvider, { type GoogleProfile } from "next-auth/providers/google"
import { AppError } from "@/lib/errors"
import { prisma } from "@/lib/prisma"
import { hitRateLimit } from "@/lib/rate-limit"
import { can, type Permission } from "@/lib/rbac"
import { createDemoUser, signInWithGoogle, verifyPassword } from "@/lib/services/users"

export const googleEnabled = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)

function clientIp(headers?: Record<string, string | undefined>) {
  return headers?.["x-forwarded-for"]?.split(",")[0]?.trim() || "unknown"
}

const TOO_MANY = "Too many attempts. Please try again in a few minutes."

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    ...(googleEnabled()
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            authorization: { params: { prompt: "select_account" } },
          }),
        ]
      : []),
    CredentialsProvider({
      id: "credentials",
      name: "Email",
      credentials: { email: {}, password: {} },
      async authorize(credentials, request) {
        const { email, password } = credentials ?? {}
        if (!email || !password || email.length > 254 || password.length > 200) return null
        const ip = clientIp(request.headers)
        if (!(await hitRateLimit("loginIp", ip)) || !(await hitRateLimit("loginEmail", email.trim()))) {
          throw new Error(TOO_MANY)
        }
        return verifyPassword(email, password)
      },
    }),
    CredentialsProvider({
      id: "demo",
      name: "Demo",
      credentials: {},
      async authorize(_, request) {
        if (!(await hitRateLimit("demo", clientIp(request.headers)))) throw new Error(TOO_MANY)
        try {
          return await createDemoUser()
        } catch (error) {
          if (error instanceof AppError) throw error
          console.error("Demo sign-in failed", error)
          throw new Error("The demo couldn't start. Please try again.")
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "google") {
        const google = profile as GoogleProfile
        const identity = await signInWithGoogle({
          sub: account.providerAccountId,
          email: google.email,
          emailVerified: google.email_verified,
          name: google.name,
          image: google.picture,
        })
        if (!identity) throw new Error("Google account email is not verified")
        return { id: identity.id, sv: identity.sessionVersion }
      }
      if (user) return { id: user.id, sv: user.sessionVersion ?? 0 }
      return token
    },
    session({ session, token }) {
      // The cookie proves identity only. Name, role and status come from the
      // database on every request, so changes apply immediately.
      return { expires: session.expires, user: { id: token.id, sv: token.sv ?? 0 } }
    },
    signIn({ account, profile }) {
      return account?.provider !== "google" || (profile as GoogleProfile).email_verified === true
    },
  },
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>

export const getCurrentUser = cache(async () => {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return null
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true, name: true, email: true, image: true, role: true,
      isDemo: true, demoExpiresAt: true, sessionVersion: true,
      accounts: { select: { provider: true } },
    },
  })
  if (!user || user.sessionVersion !== session.user.sv) return null
  if (user.demoExpiresAt && user.demoExpiresAt < new Date()) return null
  return user
})

/** For pages: sends signed-out visitors to sign in. */
export async function requireUser(permission: Permission = "finance:read"): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user) redirect("/login")
  if (!can(user.role, permission)) redirect("/dashboard")
  return user
}

/** For actions and route handlers: fails instead of redirecting. */
export async function authorize(permission: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user) throw new AppError("Your session has ended. Please sign in again.")
  if (!can(user.role, permission)) throw new AppError("You don't have permission to do that")
  return user
}
