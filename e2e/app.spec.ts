import { expect, test, type Page } from "@playwright/test"

async function openDemo(page: Page) {
  await page.goto("/login")
  await page.getByRole("button", { name: "Explore the live demo" }).click()
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible()
}

test("demo opens on a populated dashboard and changes range", async ({ page }) => {
  const problems: string[] = []
  page.on("console", (message) => message.type() === "error" && problems.push(message.text()))
  page.on("pageerror", (error) => problems.push(error.message))
  await openDemo(page)
  await expect(page.getByText("vs prior 6 months").first()).toBeVisible()
  await page.getByRole("link", { name: "12 months" }).click()
  await expect(page).toHaveURL(/range=12/)
  await expect(page.getByText("vs prior 12 months").first()).toBeVisible()
  await page.getByRole("link", { name: "Insights", exact: true }).click()
  await expect(page.getByRole("cell", { name: /Streamly/ })).toBeVisible()
  await expect(page.getByText("Laptop Repair Co")).toBeVisible()
  expect(problems).toEqual([])
})

test("adds, edits, finds and deletes a transaction", async ({ page }) => {
  await openDemo(page)
  await page.goto("/transactions")
  await page.getByRole("button", { name: "Add transaction" }).click()
  await page.getByLabel("Description", { exact: true }).fill("Vintage Lamp")
  await page.getByLabel("Amount").fill("64.25")
  await page.getByRole("dialog").getByLabel("Category").selectOption({ label: "Other Expenses" })
  await page.getByRole("dialog").getByRole("button", { name: "Add transaction" }).click()
  await expect(page.getByText("Transaction added")).toBeVisible()

  await page.getByLabel("Search descriptions").fill("vintage")
  await page.getByRole("button", { name: "Apply" }).click()
  await expect(page.getByText("1 matching")).toBeVisible()
  await page.getByRole("button", { name: "Edit Vintage Lamp" }).click()
  await page.getByLabel("Amount").fill("70")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("cell", { name: "−$70.00" })).toBeVisible()
  await page.getByRole("button", { name: "Edit Vintage Lamp" }).click()
  await page.getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("Nothing matches these filters.")).toBeVisible()
})

test("imports a CSV once and exports it", async ({ page }) => {
  await openDemo(page)
  const file = { name: "bank.csv", mimeType: "text/csv", buffer: Buffer.from("Date,Description,Amount\n1/5/2026,Import Test Shop,-12.34\n1/6/2026,Broken,abc\n") }
  for (const outcome of ["Added 1 transaction.", null]) {
    await page.goto("/transactions/import")
    await page.getByLabel("CSV file").setInputFiles(file)
    await page.getByRole("button", { name: "Preview" }).click()
    await expect(page.getByText("Line 3: Unreadable amount")).toBeVisible()
    if (outcome) {
      await page.getByRole("button", { name: "Import 1 transaction" }).click()
      await expect(page.getByText(outcome)).toBeVisible()
    } else {
      await expect(page.getByRole("heading", { name: "0 new transactions ready" })).toBeVisible()
    }
  }
  const response = await page.request.get("/api/export?q=Import+Test")
  expect(await response.text()).toBe('Date,Description,Category,Amount\r\n2026-01-05,"Import Test Shop","Other Expenses",-12.34\r\n')
})

test("registers, saves settings, sets a budget and signs out everywhere", async ({ page }) => {
  await page.goto("/register")
  const email = `e2e-${Date.now()}@example.com`
  await page.getByLabel("Name").fill("Casey")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill("Correct-horse-9")
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page.getByText("Start with your bank history")).toBeVisible()

  await page.goto("/budgets")
  await page.getByLabel("Food monthly limit").fill("400")
  await page.getByRole("button", { name: "Save Food limit" }).click()
  await expect(page.getByRole("progressbar", { name: "Food budget used" })).toBeVisible()

  await page.goto("/settings")
  await page.getByLabel("Name").fill("Casey Jones")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Profile saved")).toBeVisible()
  await page.reload()
  await expect(page.getByLabel("Name")).toHaveValue("Casey Jones")

  const stolen = await page.context().cookies()
  await page.getByRole("button", { name: "Sign out everywhere" }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.context().addCookies(stolen)
  await page.goto("/dashboard")
  await expect(page).toHaveURL(/\/login/)
})

test("protects private routes and hides admin from members", async ({ page, request }) => {
  for (const path of ["/dashboard", "/transactions", "/budgets", "/insights", "/settings", "/admin"]) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login/)
  }
  expect((await request.get("/api/export")).status()).toBe(401)
  await openDemo(page)
  await page.goto("/admin")
  await expect(page).toHaveURL(/\/dashboard/)
})

test("Google button starts a correct OAuth request", async ({ page }) => {
  // Stops at Google's door: this checks our half of the handshake.
  let target = ""
  await page.route("https://accounts.google.com/**", (route) => { target = route.request().url(); return route.fulfill({ body: "ok" }) })
  await page.goto("/login")
  await page.getByRole("button", { name: "Continue with Google" }).click()
  await expect.poll(() => target).toContain("accounts.google.com")
  const params = new URL(target).searchParams
  expect(params.get("redirect_uri")).toBe("http://localhost:3210/api/auth/callback/google")
  expect(params.get("scope")).toContain("email")
  expect(params.get("state")).toBeTruthy()
})
