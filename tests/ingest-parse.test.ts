import { describe, expect, it } from "vitest";
import { parseBankAlert, type ParsedAlert } from "@/lib/ingest/parse";

function ok(text: string): ParsedAlert {
  const r = parseBankAlert(text);
  if (!r.ok) throw new Error(`expected a transaction, got "${r.reason}" for: ${text}`);
  return r.alert;
}
function skipped(text: string) {
  const r = parseBankAlert(text);
  return r.ok ? null : r.reason;
}

describe("parseBankAlert: debits", () => {
  it("HDFC UPI sent", () => {
    const a = ok("Sent Rs.250.00 From HDFC Bank A/C *1234 To SWIGGY On 01/12/26 Ref 633512345678 Not You? Call 18002586161/SMS BLOCK UPI to 7308080808");
    expect(a).toMatchObject({ type: "expense", amount: 25000, last4: "1234", counterparty: "SWIGGY", ref: "633512345678", method: "upi", date: "2026-12-01" });
  });

  it("SBI UPI debit without a currency marker", () => {
    const a = ok("Dear UPI user A/C X4321 debited by 120.0 on date 02Dec26 trf to RAPIDO Refno 633698765432. If not u? call 1800111109. -SBI");
    expect(a).toMatchObject({ type: "expense", amount: 12000, last4: "4321", counterparty: "RAPIDO", ref: "633698765432", date: "2026-12-02" });
  });

  it("ICICI debit that also mentions the payee being credited", () => {
    const a = ok("ICICI Bank Acct XX567 debited for Rs 1,499.00 on 03-Dec-26; CULT FIT credited. UPI:633711112222. Call 18002662 for dispute. SMS BLOCK 567 to 9215676766.");
    expect(a).toMatchObject({ type: "expense", amount: 149900, last4: "567", counterparty: "CULT FIT", ref: "633711112222", date: "2026-12-03" });
  });

  it("Axis UPI path format", () => {
    const a = ok("INR 349.00 debited A/c no. XX9876 04-12-26, 13:45:10 UPI/P2M/633800001111/ZOMATO LTD Not you? SMS BLOCKUPI Cust ID to 919951860002 Axis Bank");
    expect(a).toMatchObject({ type: "expense", amount: 34900, last4: "9876", counterparty: "ZOMATO LTD", ref: "633800001111", date: "2026-12-04", time: "13:45:10" });
  });

  it("Kotak sent to a VPA", () => {
    const a = ok("Sent Rs.500.00 from Kotak Bank AC X2468 to rahul.s@okaxis on 05-12-26.UPI Ref 633900002222. Not you, https://kotak.com/KBANKT/Fraud");
    expect(a).toMatchObject({ type: "expense", amount: 50000, last4: "2468", counterparty: "rahul.s@okaxis", ref: "633900002222", method: "upi" });
  });

  it("credit card spend, skipping the available-limit figure", () => {
    const a = ok("Spent INR 2,340.50 On HDFC Bank Card 5566 At AMAZON PAY INDIA On 2026-12-06:20:15:33.Not You? To Block+Reissue Call 18002586161. Avl Lmt: INR 1,20,000");
    expect(a).toMatchObject({ type: "expense", amount: 234050, card: true, method: "card", counterparty: "AMAZON PAY INDIA", date: "2026-12-06", time: "20:15:33" });
  });

  it("SBI card spend with 'ending'", () => {
    const a = ok("Rs.799.00 spent on your SBI Credit Card ending 8899 at NETFLIX on 07/12/26. Trxn. not done by you? Report at https://sbicard.com/Dispute");
    expect(a).toMatchObject({ type: "expense", amount: 79900, last4: "8899", card: true, counterparty: "NETFLIX", date: "2026-12-07" });
  });

  it("ATM withdrawal is flagged so it can become a transfer to cash", () => {
    const a = ok("Rs.2000.00 withdrawn at ATM S1AW000123 from A/c XX1234 on 08-12-26. Avl Bal Rs.15,234.00");
    expect(a).toMatchObject({ type: "expense", amount: 200000, atm: true, method: "cash", last4: "1234" });
  });

  it("bank email alert", () => {
    const a = ok(
      "Dear Customer, Rs.640.00 has been debited from account **1234 to VPA blinkit.payu@hdfcbank BLINKIT on 09-12-26. Your UPI transaction reference number is 634012345678. If you did not authorize this transaction, please report it immediately.",
    );
    expect(a).toMatchObject({ type: "expense", amount: 64000, last4: "1234", ref: "634012345678", date: "2026-12-09" });
    expect(a.counterparty?.toLowerCase()).toContain("blinkit");
  });

  it("bank email whose footer mentions OTPs and offers", () => {
    const footer =
      " Please do not share your OTP, PIN or password with anyone. HDFC Bank never asks for them. " +
      "Explore exciting offers and pre-approved loans you are eligible for at hdfcbank.com. ".repeat(4);
    const a = ok(
      "Dear Customer, Rs.1,299.00 has been debited from account **1234 to VPA flipkart@axisbank FLIPKART on 10-12-26. Your UPI transaction reference number is 634098765432." +
        footer,
    );
    expect(a).toMatchObject({ type: "expense", amount: 129900, last4: "1234", ref: "634098765432" });
  });
});

describe("parseBankAlert: credits", () => {
  it("HDFC money received", () => {
    const a = ok("Money Received - INR 1,200.00 in HDFC Bank A/c xx1234 on 10-12-26 by A/c linked to VPA priya.k@oksbi (UPI Ref No 634112340000).");
    expect(a).toMatchObject({ type: "income", amount: 120000, last4: "1234", ref: "634112340000", counterparty: "priya.k@oksbi" });
  });

  it("salary credit by NEFT", () => {
    const a = ok("Your A/c XX1234 is credited with INR 68,000.00 on 01-12-2026 by NEFT from ACME TECHNOLOGIES PVT LTD. Avl Bal INR 92,345.10");
    expect(a).toMatchObject({ type: "income", amount: 6800000, method: "netbanking", date: "2026-12-01" });
    expect(a.counterparty).toMatch(/ACME TECHNOLOGIES/);
  });

  it("refund", () => {
    const a = ok("Refund of Rs 499.00 from MYNTRA has been credited to your A/c XX1234 on 11-12-26.");
    expect(a).toMatchObject({ type: "income", amount: 49900, counterparty: "MYNTRA" });
  });
});

describe("parseBankAlert: ignored messages", () => {
  it.each([
    ["OTP", "123456 is your OTP for txn of Rs 2,000.00 at AMAZON on HDFC Bank Card x5566. Valid for 5 mins. Do not share."],
    ["collect request", "Rahul has requested Rs.500 from you on Google Pay. Pay only if you know them."],
    ["failed", "Your transaction of Rs 300.00 at UBER on card x5566 has failed due to incorrect PIN."],
    ["reminder", "Rs 649.00 will be debited from your A/c XX1234 on 15-12-26 towards NETFLIX mandate."],
    ["statement", "Statement for HDFC Bank Credit Card ending 5566: Total amount due Rs 12,345.00, minimum due Rs 620.00, due date 20-12-26."],
    ["offer", "Congratulations! You are eligible for a pre-approved personal loan of Rs 5,00,000. Apply now."],
    ["card bill payment", "Payment of Rs 12,345.00 has been received towards your SBI Credit Card ending 8899. Thank you."],
    ["no money", "Your HDFC Bank NetBanking password was changed on 01-12-26."],
  ])("%s", (_, text) => {
    expect(skipped(text)).not.toBeNull();
  });
});
