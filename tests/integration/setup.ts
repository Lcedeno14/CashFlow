import { afterAll, beforeEach } from "vitest"

const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:55439/cashflow_test"
// These tests truncate tables, so refuse anything that isn't a local test database.
const { hostname, pathname } = new URL(url)
if (!["localhost", "127.0.0.1"].includes(hostname) || !pathname.endsWith("_test")) {
  throw new Error("Integration tests need a local database whose name ends in _test")
}
process.env.DATABASE_URL = url
process.env.DIRECT_URL = url

const { prisma } = await import("@/lib/prisma")

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE "User", "RateLimitBucket", "AuditLog" CASCADE')
})
afterAll(() => prisma.$disconnect())
