import { spawnSync } from "node:child_process"

const run = (...args) => {
  const { status } = spawnSync("npx", args, { stdio: "inherit" })
  if (status !== 0) process.exit(status ?? 1)
}

// Only production may change the production schema. Preview builds share its
// credentials, so letting them migrate would ship unreviewed schema changes.
if (process.env.VERCEL_ENV === "production") run("prisma", "migrate", "deploy")
run("next", "build")
