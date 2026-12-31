import { compare, hash } from "bcryptjs"
import { Prisma } from "@/generated/prisma"
import { toDate, today } from "@/lib/dates"
import { DEFAULT_CATEGORIES, DEMO_BUDGETS, generateDemo } from "@/lib/demo-data"
import { AppError } from "@/lib/errors"
import { centsToDecimal } from "@/lib/money"
import { validatePassword } from "@/lib/password"
import { prisma } from "@/lib/prisma"
import type { Role } from "@/lib/rbac"

const byEmail = (email: string) =>
  ({ email: { equals: email.trim(), mode: "insensitive" } }) satisfies Prisma.UserWhereInput

const defaultCategories = { create: DEFAULT_CATEGORIES.map((category) => ({ ...category })) }

export type Identity = { id: string; sessionVersion: number }

export async function registerUser(input: { name: string; email: string; password: string }) {
  const check = validatePassword(input.password)
  if (!check.ok) throw new AppError(check.error)
  if (await prisma.user.findFirst({ where: byEmail(input.email) })) {
    throw new AppError("An account with that email already exists")
  }
  try {
    await prisma.user.create({
      data: {
        name: input.name,
        email: input.email.trim().toLowerCase(),
        password: await hash(input.password, 12),
        categories: defaultCategories,
      },
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("An account with that email already exists")
    }
    throw error
  }
}

// Compared against when the account doesn't exist, so timing reveals nothing.
const DUMMY_HASH = "$2b$12$ncVp.GvRhZMJIt4qzWYe..WP2guQGsHFx23xurjAe/OABh0q3Qc.y"

export async function verifyPassword(email: string, password: string): Promise<Identity | null> {
  const user = await prisma.user.findFirst({ where: byEmail(email) })
  const matches = await compare(password, user?.password ?? DUMMY_HASH)
  return user?.password && matches ? { id: user.id, sessionVersion: user.sessionVersion } : null
}

export function adminEmails(raw = process.env.ADMIN_EMAILS ?? "") {
  return new Set(raw.split(",").map((email) => email.trim().toLowerCase()).filter(Boolean))
}

export type GoogleProfile = {
  sub: string
  email: string
  emailVerified: boolean
  name?: string | null
  image?: string | null
}

/**
 * Finds, links or creates the user behind a Google sign-in.
 *
 * If a password account already uses this email and never proved it owns the
 * inbox, its password is removed and its sessions revoked before linking.
 * Otherwise someone could pre-register a victim's address and keep access
 * after the real owner signs in with Google.
 */
export async function signInWithGoogle(profile: GoogleProfile): Promise<Identity | null> {
  if (!profile.emailVerified) return null
  const email = profile.email.trim().toLowerCase()
  const isAdmin = adminEmails().has(email)
  const key = { provider: "google", providerAccountId: profile.sub }

  return prisma.$transaction(async (tx) => {
    const account = await tx.account.findUnique({
      where: { provider_providerAccountId: key },
      include: { user: true },
    })
    const user = account?.user ?? (await tx.user.findFirst({ where: byEmail(email) }))

    if (!user) {
      return tx.user.create({
        data: {
          email,
          name: profile.name,
          image: profile.image,
          emailVerified: new Date(),
          role: isAdmin ? "ADMIN" : "MEMBER",
          categories: defaultCategories,
          accounts: { create: { type: "oauth", ...key } },
        },
        select: { id: true, sessionVersion: true },
      })
    }

    const claimUnverified = !account && !user.emailVerified
    return tx.user.update({
      where: { id: user.id },
      data: {
        emailVerified: user.emailVerified ?? new Date(),
        image: user.image ?? profile.image,
        name: user.name ?? profile.name,
        ...(claimUnverified && { password: null, sessionVersion: { increment: 1 } }),
        ...(isAdmin && user.email.toLowerCase() === email && { role: "ADMIN" as const }),
        ...(!account && { accounts: { create: { type: "oauth", ...key } } }),
      },
      select: { id: true, sessionVersion: true },
    })
  })
}

const DEMO_HOURS = 24
const MAX_ACTIVE_DEMOS = 200

/** Transactions reference categories without a cascade, so they go first. */
export async function removeExpiredDemos() {
  const expired = { isDemo: true, demoExpiresAt: { lt: new Date() } }
  await prisma.$transaction([
    prisma.transaction.deleteMany({ where: { user: expired } }),
    prisma.user.deleteMany({ where: expired }),
  ])
}

/** Creates a private, fully editable workspace that deletes itself later. */
export async function createDemoUser(): Promise<Identity> {
  await removeExpiredDemos()
  if ((await prisma.user.count({ where: { isDemo: true } })) >= MAX_ACTIVE_DEMOS) {
    throw new AppError("The demo is busy right now. Please try again later.")
  }
  const seed = generateDemo(today())
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: "Demo User",
        email: `demo-${crypto.randomUUID()}@demo.invalid`,
        isDemo: true,
        demoExpiresAt: new Date(Date.now() + DEMO_HOURS * 3_600_000),
        categories: defaultCategories,
      },
      include: { categories: true },
    })
    const category = new Map(user.categories.map((item) => [item.name, item]))
    await tx.transaction.createMany({
      data: seed.map((row) => {
        const target = category.get(row.category)!
        return {
          userId: user.id,
          categoryId: target.id,
          type: target.type,
          description: row.description,
          amount: centsToDecimal(row.cents),
          date: toDate(row.date),
        }
      }),
    })
    await tx.budget.createMany({
      data: Object.entries(DEMO_BUDGETS).map(([name, cents]) => ({
        userId: user.id,
        categoryId: category.get(name)!.id,
        amount: centsToDecimal(cents),
      })),
    })
    return { id: user.id, sessionVersion: user.sessionVersion }
  })
}

export async function updateName(userId: string, name: string) {
  await prisma.user.update({ where: { id: userId }, data: { name } })
}

export async function revokeSessions(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } })
}

export async function deleteAccount(userId: string) {
  // Transactions reference categories without a cascade, so they go first.
  await prisma.$transaction([
    prisma.transaction.deleteMany({ where: { userId } }),
    prisma.user.delete({ where: { id: userId } }),
  ])
}

// --- Administration ---------------------------------------------------------

/** Account metadata only. Administrators never see anyone's transactions. */
export async function getAdminOverview() {
  const real = { isDemo: false }
  const [users, members, demos, audit] = await Promise.all([
    prisma.user.findMany({
      where: real,
      select: {
        id: true, name: true, email: true, role: true, createdAt: true,
        accounts: { select: { provider: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.user.count({ where: real }),
    prisma.user.count({ where: { isDemo: true, demoExpiresAt: { gt: new Date() } } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
  ])
  return { users, members, demos, audit }
}

export async function changeRole(actorId: string, userId: string, role: Role) {
  if (actorId === userId) throw new AppError("You can't change your own role")
  await prisma.$transaction(async (tx) => {
    const target = await tx.user.findFirst({ where: { id: userId, isDemo: false } })
    if (!target) throw new AppError("User not found")
    await tx.user.update({ where: { id: userId }, data: { role } })
    await tx.auditLog.create({
      data: { actorId, action: "role.change", targetId: userId, detail: `${target.role} to ${role}` },
    })
  })
}
