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

/** Today as the dd/mm/yy banks print. */
function smsDate() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getFullYear()).slice(2)}`;
}

async function openHdfcAccount(page: Page) {
  await page.goto("/wealth");
  await page.getByRole("link", { name: /HDFC Savings/ }).click();
  await expect(page).toHaveURL(/\/accounts\?id=/);
  await expect(page.getByRole("heading", { name: "HDFC Savings" })).toBeVisible();
}

test("each account has its own page, and its last digits can be set", async ({ page }) => {
  await openHdfcAccount(page);
  await expect(page.getByText("Balance", { exact: true })).toBeVisible();
  await expect(page.getByText("In this month")).toBeVisible();
  await expect(page.getByText("Let bank alerts land here")).toBeVisible();
  await page.waitForTimeout(800);
  await snap(page, "account");

  await page.getByRole("button", { name: "Add digits" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit account" });
  await dialog.getByRole("textbox", { name: "Last digits of account or card numbers" }).fill("1234");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("••1234")).toBeVisible();
  await expect(page.getByText("Let bank alerts land here")).toBeHidden();
});

test("a shared bank SMS is logged to the matching account, once", async ({ page }) => {
  await openHdfcAccount(page);
  await page.getByRole("button", { name: "Add digits" }).click();
  await page.getByRole("textbox", { name: "Last digits of account or card numbers" }).fill("1234");
  await page.getByRole("dialog", { name: "Edit account" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("••1234")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Edit account" })).toBeHidden();
  const accountUrl = page.url();
  const swiggy = page.getByRole("button", { name: /^Swiggy/ }); // not the "Delete Swiggy" swipe buttons
  while (await page.getByRole("button", { name: "Show more" }).isVisible()) await page.getByRole("button", { name: "Show more" }).click();
  const before = await swiggy.count();

  const sms = `Sent Rs.250.00 From HDFC Bank A/C *1234 To SWIGGY On ${smsDate()} Ref 633512345678 Not You? Call 18002586161`;
  await page.goto(`/share?text=${encodeURIComponent(sms)}`);
  await expect(page.getByText("Logged ₹250 · Swiggy → HDFC Savings")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await page.goto(`/share?text=${encodeURIComponent(sms)}`);
  await expect(page.getByText("Already logged: ₹250 · Swiggy")).toBeVisible();

  await page.goto(accountUrl);
  await expect(page.getByText("••1234")).toBeVisible();
  while (await page.getByRole("button", { name: "Show more" }).isVisible()) await page.getByRole("button", { name: "Show more" }).click();
  await expect(swiggy).toHaveCount(before + 1);
});

test("a shared OTP is not logged", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Spent this month")).toBeVisible();
  await page.goto(`/share?text=${encodeURIComponent("482913 is your OTP for txn of Rs 2,000.00. Do not share.")}`);
  await expect(page.getByText("Couldn't log that: OTP message.")).toBeVisible();
});

test("paste bank SMS fills the add sheet", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(page.getByText("Spent this month")).toBeVisible();
  await page.evaluate((t) => navigator.clipboard.writeText(t), `ICICI Bank Acct XX567 debited for Rs 1,499.00 on ${smsDate()}; CULT FIT credited. UPI:633711112222.`);
  await openAdd(page);
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByRole("button", { name: "Paste bank SMS" }).click();
  await expect(dialog.getByRole("textbox", { name: "Note" })).toHaveValue("Cult Fit");
  await expect(dialog.getByRole("button", { name: "Gym & Health" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: /Save ₹1,499/ }).click();
  await expect(page.getByText(/Logged ₹1,499 · Gym & Health/)).toBeVisible();
});

test("review queue: fix what the app wasn't sure about, and it learns the category", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Spent this month")).toBeVisible();
  // No account has digits 9999, and the payee is unknown: both account and category are unsure.
  const sms = (ref: string) => `Sent Rs.300.00 From Some Bank A/C *9999 To RAMESH KIRANA On ${smsDate()} Ref ${ref}`;
  await page.goto(`/share?text=${encodeURIComponent(sms("633599990001"))}`);
  await expect(page.getByText("Logged ₹300 · Ramesh Kirana → HDFC Savings (check account)")).toBeVisible();

  await page.getByRole("link", { name: /1 auto-added transaction needs a quick check/ }).click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.getByText("Which account?")).toBeVisible();
  await expect(page.getByText("Which category?")).toBeVisible();
  await snap(page, "review");
  await page.getByLabel("Paid from").selectOption({ label: "Paytm Wallet" });
  await page.getByLabel("Category").selectOption({ label: "Groceries" });
  await page.getByRole("button", { name: "Looks right" }).click();
  await expect(page.getByText("All caught up")).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("Spent this month")).toBeVisible();
  await expect(page.getByText(/need(s)? a quick check/)).toBeHidden();

  // Same payee again: the category is learned, so only the account is still a question.
  await page.goto(`/share?text=${encodeURIComponent(sms("633599990002"))}`);
  await expect(page.getByText(/Logged ₹300 · Ramesh Kirana/)).toBeVisible();
  await page.goto("/review");
  await expect(page.getByText("Which account?")).toBeVisible();
  await expect(page.getByText("Which category?")).toBeHidden();
});
