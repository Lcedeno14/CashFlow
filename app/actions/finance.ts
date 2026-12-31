"use server"

import { revalidatePath } from "next/cache"
import * as finance from "@/lib/services/finance"
import { budgetInput, categoryInput, idInput, importInput, transactionInput } from "@/lib/validation"
import { run } from "./run"

const refresh = () => revalidatePath("/", "layout")

export async function saveTransaction(id: string | null, input: unknown) {
  return run("finance:write", transactionInput, input, async (user, data) => {
    if (id === null) await finance.createTransaction(user.id, data)
    else await finance.updateTransaction(user.id, idInput.parse({ id }).id, data)
    refresh()
  })
}

export async function removeTransaction(id: string) {
  return run("finance:write", idInput, { id }, async (user, data) => {
    await finance.deleteTransaction(user.id, data.id)
    refresh()
  })
}

export async function addCategory(input: unknown) {
  return run("finance:write", categoryInput, input, async (user, data) => {
    await finance.createCategory(user.id, data)
    refresh()
  })
}

export async function removeCategory(id: string) {
  return run("finance:write", idInput, { id }, async (user, data) => {
    await finance.deleteCategory(user.id, data.id)
    refresh()
  })
}

export async function saveBudget(input: unknown) {
  return run("finance:write", budgetInput, input, async (user, data) => {
    await finance.setBudget(user.id, data.categoryId, data.amount)
    refresh()
  })
}

export async function removeBudget(id: string) {
  return run("finance:write", idInput, { id }, async (user, data) => {
    await finance.deleteBudget(user.id, data.id)
    refresh()
  })
}

export async function previewCsv(input: unknown) {
  return run("finance:write", importInput, input, async (user, data) => {
    const { fresh, duplicates, errors } = await finance.previewImport(user.id, data)
    return {
      ready: fresh.length,
      duplicates,
      errors: errors.slice(0, 5),
      errorCount: errors.length,
      sample: fresh.slice(0, 8).map(({ line, date, description, cents, type }) => ({ line, date, description, cents, type })),
    }
  })
}

export async function commitCsv(input: unknown) {
  return run("finance:write", importInput, input, async (user, data) => {
    const result = await finance.importCsv(user.id, data)
    refresh()
    return result
  })
}
