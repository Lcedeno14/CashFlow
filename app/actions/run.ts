import type { z } from "zod"
import { authorize, type CurrentUser } from "@/lib/auth"
import { AppError } from "@/lib/errors"
import type { Permission } from "@/lib/rbac"

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string }

/**
 * The one path every mutation takes: check permission, validate, run, and
 * return a safe message. Unexpected errors are logged, never shown.
 */
export async function run<S extends z.ZodType, T>(
  permission: Permission,
  schema: S,
  input: unknown,
  work: (user: CurrentUser, data: z.output<S>) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const user = await authorize(permission)
    const parsed = schema.safeParse(input)
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
    return { ok: true, data: await work(user, parsed.data) }
  } catch (error) {
    if (error instanceof AppError) return { ok: false, error: error.message }
    console.error("Action failed", error)
    return { ok: false, error: "Something went wrong. Please try again." }
  }
}
