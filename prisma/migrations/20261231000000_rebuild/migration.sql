-- Roles, revocable sessions, OAuth-only users and demo workspaces
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MEMBER', 'VIEWER');

ALTER TABLE "User"
  ALTER COLUMN "password" DROP NOT NULL,
  ADD COLUMN "role" "Role" NOT NULL DEFAULT 'MEMBER',
  ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "demoExpiresAt" TIMESTAMP(3);

CREATE INDEX "User_isDemo_demoExpiresAt_idx" ON "User"("isDemo", "demoExpiresAt");

-- Money: float -> exact decimal. Dates: timestamp -> calendar date.
ALTER TABLE "Transaction"
  ALTER COLUMN "amount" TYPE DECIMAL(14,2) USING ROUND("amount"::numeric, 2),
  ALTER COLUMN "date" DROP DEFAULT,
  ALTER COLUMN "date" TYPE DATE USING "date"::date,
  ADD COLUMN "importHash" TEXT;

-- NOT VALID enforces the rule for new writes without rejecting legacy rows.
ALTER TABLE "Transaction"
  ADD CONSTRAINT "Transaction_amount_positive" CHECK ("amount" > 0) NOT VALID;

DROP INDEX IF EXISTS "Transaction_userId_idx";
CREATE INDEX "Transaction_userId_date_idx" ON "Transaction"("userId", "date");
CREATE UNIQUE INDEX "Transaction_userId_importHash_key" ON "Transaction"("userId", "importHash");

CREATE TABLE "Budget" (
  "id" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "userId" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Budget_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Budget_amount_positive" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "Budget_categoryId_key" ON "Budget"("categoryId");
CREATE INDEX "Budget_userId_idx" ON "Budget"("userId");
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL,
  "actorId" TEXT,
  "action" TEXT NOT NULL,
  "targetId" TEXT,
  "detail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
