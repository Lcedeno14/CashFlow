"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { AppError } from "@/lib/errors"
import { hitRateLimit } from "@/lib/rate-limit"
import * as users from "@/lib/services/users"
import { profileInput, registerInput, roleInput } from "@/lib/validation"
import { run, type ActionResult } from "./run"

export async function register(input: unknown): Promise<ActionResult> {
  try {
    const parsed = registerInput.safeParse(input)
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown"
    if (!(await hitRateLimit("register", ip))) {
      return { ok: false, error: "Too many attempts. Please try again later." }
    }
    await users.registerUser(parsed.data)
    return { ok: true, data: undefined }
  } catch (error) {
    if (error instanceof AppError) return { ok: false, error: error.message }
    console.error("Registration failed", error)
    return { ok: false, error: "We couldn't create your account. Please try again." }
  }
}

export async function saveProfile(input: unknown) {
  return run("finance:read", profileInput, input, async (user, data) => {
    await users.updateName(user.id, data.name)
    revalidatePath("/", "layout")
  })
}

export async function signOutEverywhere() {
  return run("finance:read", z.undefined(), undefined, (user) => users.revokeSessions(user.id))
}

export async function deleteAccount() {
  return run("finance:read", z.undefined(), undefined, (user) => users.deleteAccount(user.id))
}

export async function setRole(input: unknown) {
  return run("admin:manage-roles", roleInput, input, async (user, data) => {
    await users.changeRole(user.id, data.userId, data.role)
    revalidatePath("/admin")
  })
}
