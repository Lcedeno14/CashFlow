import { prisma } from "@/lib/prisma"

export const LIMITS = {
  loginIp: { max: 30, windowMs: 15 * 60_000 },
  loginEmail: { max: 10, windowMs: 15 * 60_000 },
  register: { max: 5, windowMs: 60 * 60_000 },
  demo: { max: 10, windowMs: 60 * 60_000 },
} as const

/**
 * Counts one attempt and reports whether it is allowed. A single upsert, so
 * parallel requests can't slip past between a read and a write.
 */
export async function hitRateLimit(name: keyof typeof LIMITS, subject: string): Promise<boolean> {
  const { max, windowMs } = LIMITS[name]
  const key = `${name}:${subject.toLowerCase()}`
  const now = new Date()
  const expiresAt = new Date(now.getTime() + windowMs)
  const [bucket] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimitBucket" ("id", "key", "count", "expiresAt", "updatedAt")
    VALUES (${crypto.randomUUID()}, ${key}, 1, ${expiresAt}, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."expiresAt" <= ${now} THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimitBucket"."expiresAt" <= ${now} THEN ${expiresAt} ELSE "RateLimitBucket"."expiresAt" END,
      "updatedAt" = ${now}
    RETURNING "count"`
  return bucket.count <= max
}
