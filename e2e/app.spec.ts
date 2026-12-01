import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SHOTS_DIR;

async function snap(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${test.info().project.name}-${name}.png`, fullPage: false });
}

async function openAdd(page: Page) {
  const mobile = test.info().project.name === "mobile";
  await page.getByRole("button", { name: mobile ? "Add transaction" : "New transaction" }).click();
  await expect(page.getByRole("dialog", { name: "Add transaction" })).toBeVisible();
}

test("home dashboard renders with demo data", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Spent this month")).toBeVisible();
  await expect(page.getByText("Net worth").first()).toBeVisible();
  await page.waitForTimeout(1200); // let count-ups settle
  await snap(page, "home");
});

test("log an expense in three taps plus digits", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Spent this month")).toBeVisible();
  await openAdd(page);
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  for (const d of ["3", "4", "9"]) await dialog.getByRole("button", { name: d, exact: true }).click();
  await dialog.getByRole("button", { name: "Food & Delivery" }).click();
  await snap(page, "add-sheet");
  await dialog.getByRole("button", { name: /Save ₹349/ }).click();
  await expect(page.getByText(/Logged ₹349 · Food & Delivery/)).toBeVisible();

  await page.goto("/activity");
  await expect(page.getByText("Food & Delivery").first()).toBeVisible();
  await snap(page, "activity");
});

test("validation: category is required", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Spent this month")).toBeVisible();
  await openAdd(page);
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByRole("button", { name: "5", exact: true }).click();
  await dialog.getByRole("button", { name: /Save ₹5/ }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Pick a category");
});

test("works offline after first load", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByText("Spent this month")).toBeVisible();
  await context.setOffline(true);
  await openAdd(page);
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByRole("button", { name: "9", exact: true }).click();
  await dialog.getByRole("button", { name: "Transport" }).click();
  await dialog.getByRole("button", { name: /Save ₹9/ }).click();
  await expect(page.getByText(/Logged ₹9 · Transport/)).toBeVisible();
  await context.setOffline(false);
});

test("plan, wealth and settings pages", async ({ page }) => {
  await page.goto("/plan");
  await expect(page.getByText(/Left to spend in/)).toBeVisible();
  await page.waitForTimeout(600);
  await snap(page, "budgets");
  await page.getByRole("tab", { name: "Goals" }).click();
  await expect(page.getByText("Royal Enfield")).toBeVisible();
  await snap(page, "goals");
  await page.getByRole("tab", { name: "Bills" }).click();
  await expect(page.getByText("Netflix")).toBeVisible();
  await snap(page, "bills");
  await page.goto("/wealth");
  await expect(page.getByText("Investments").first()).toBeVisible();
  await page.waitForTimeout(1000);
  await snap(page, "wealth");
  await page.goto("/settings");
  await expect(page.getByText("You're looking at demo data")).toBeVisible();
});

test("two tabs stay in sync (simulates phone + laptop)", async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await a.goto("/activity");
  await b.goto("/");
  await expect(b.getByText("Spent this month")).toBeVisible();
  await openAdd(b);
  const dialog = b.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByRole("button", { name: "7", exact: true }).click();
  await dialog.getByRole("button", { name: "7", exact: true }).click();
  await dialog.getByRole("button", { name: "Gaming" }).click();
  await b.getByRole("textbox", { name: "Note" }).fill("Sync check");
  await dialog.getByRole("button", { name: /Save ₹77/ }).click();
  await expect(a.getByText("Sync check")).toBeVisible({ timeout: 5000 });
});

test("light theme and reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Light" }).click();
  await page.goto("/");
  await expect(page.getByText("Spent this month")).toBeVisible();
  await page.waitForTimeout(400);
  await snap(page, "home-light");
});
