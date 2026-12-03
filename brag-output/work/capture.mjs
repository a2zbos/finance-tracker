// Drives the real Paisa app (local mode, fictional demo data) and saves stills.
import { chromium, devices } from "@playwright/test";

const BASE = "http://localhost:3100";
const OUT = new URL("./shots/", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");

const browser = await chromium.launch({ channel: "chromium" });
const ctx = await browser.newContext({ ...devices["Pixel 7"], deviceScaleFactor: 3, colorScheme: "dark" });
// Headless screenshots skip backdrop-filter; approximate the frosted glass with a near-opaque fill.
await ctx.addInitScript(() => {
  document.addEventListener("DOMContentLoaded", () => {
    const s = document.createElement("style");
    s.textContent = ".glass{background:rgb(12 16 25 / 0.96)!important}";
    document.head.appendChild(s);
  });
});
const page = await ctx.newPage();
const snap = (n) => page.screenshot({ path: `${OUT}${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);

const d = new Date();
const smsDate = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getFullYear()).slice(2)}`;

// Home, settled
await page.goto(BASE + "/");
await page.getByText("Spent this month").waitFor();
await wait(1800);
await snap("home");
// Hide fixed bottom bars for the tall shot; the video overlays the real nav from home.png.
await page.evaluate(() => {
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el);
    if (cs.position === "fixed" && el.getBoundingClientRect().bottom >= innerHeight - 2 && el.getBoundingClientRect().top > innerHeight / 2) el.dataset.bragHidden = "1";
  }
  const s = document.createElement("style");
  s.id = "brag-hide";
  s.textContent = "[data-brag-hidden]{display:none!important}";
  document.head.appendChild(s);
});
await page.screenshot({ path: `${OUT}home-full.png`, fullPage: true });
await page.evaluate(() => document.getElementById("brag-hide")?.remove());

// Give HDFC the (fictional) digits 1234 so the alert lands there
await page.goto(BASE + "/wealth");
await page.getByRole("link", { name: /HDFC Savings/ }).click();
await page.getByRole("button", { name: "Add digits" }).click();
await page.getByRole("textbox", { name: "Last digits of account or card numbers" }).fill("1234");
await page.getByRole("dialog", { name: "Edit account" }).getByRole("button", { name: "Save" }).click();
await page.getByText("••1234").waitFor();

// Bank SMS -> auto-added
const sms = `Sent Rs.349.00 From HDFC Bank A/C *1234 To SWIGGY On ${smsDate} Ref 633512345678`;
await page.goto(`${BASE}/share?text=${encodeURIComponent(sms)}`);
await page.getByText(/Logged ₹349/).waitFor();
await wait(1500);
await snap("sms-logged");
await page.goto(BASE + "/activity");
await wait(1500);
await snap("activity");

// Three-tap add
await page.goto(BASE + "/");
await page.getByText("Spent this month").waitFor();
await wait(1200);
await page.getByRole("button", { name: "Add transaction" }).click();
const dialog = page.getByRole("dialog", { name: "Add transaction" });
await dialog.waitFor();
await wait(900);
await snap("add-0");
for (const [k, n] of [["2", "add-1"], ["5", "add-2"], ["0", "add-3"]]) {
  await dialog.getByRole("button", { name: k, exact: true }).click();
  await wait(350);
  await snap(n);
}
await dialog.getByRole("button", { name: "Groceries" }).click();
await dialog.getByRole("button", { name: "HDFC Savings" }).click();
await wait(400);
await snap("add-4");
await dialog.getByRole("button", { name: /Save ₹250/ }).click();
await page.getByText(/Logged ₹250/).waitFor();
await wait(900);
await snap("add-saved");

// Plan + wealth
await page.goto(BASE + "/plan");
await page.getByText(/Left to spend in/).waitFor();
await wait(1500);
await snap("budgets");
await page.getByRole("tab", { name: "Goals" }).click();
await page.getByText("Royal Enfield").waitFor();
await wait(1200);
await snap("goals");
await page.goto(BASE + "/wealth");
await page.getByText("Investments").first().waitFor();
await wait(1800);
await snap("wealth");

await browser.close();
console.log("done");
