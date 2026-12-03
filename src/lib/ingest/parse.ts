import type { Paise } from "@/lib/money";
import type { Transaction } from "@/lib/db/types";

/**
 * Reads an Indian bank / card / UPI alert (SMS or email text) and pulls out the transaction.
 * Pure and dependency-free so the same code runs in the browser (share/paste) and on the
 * server (webhook). Returns `{ ok: false }` with a reason for anything that isn't a completed
 * debit or credit: OTPs, collect requests, failed payments, due-date reminders, offers…
 */

export type ParsedAlert = {
  type: "expense" | "income";
  amount: Paise;
  /** Masked account/card digits from the message ("XX1234" → "1234"). */
  last4: string | null;
  /** Merchant, person or VPA on the other side. */
  counterparty: string | null;
  /** UPI ref / RRN / txn id, used to drop duplicates (same alert by SMS and by email). */
  ref: string | null;
  method: Transaction["payment_method"];
  /** Card spend (vs. bank account debit). */
  card: boolean;
  /** Cash withdrawal at an ATM: really a transfer from bank to cash. */
  atm: boolean;
  /** Date/time printed in the message, as written (bank local time, i.e. IST). */
  date: string | null; // yyyy-MM-dd
  time: string | null; // HH:mm:ss
};

export type ParseResult = { ok: true; alert: ParsedAlert } | { ok: false; reason: string };

/**
 * [pattern, reason, always]. A pattern only counts if it appears before the first
 * "debited/credited/spent…" (so a footer saying "never share your OTP" doesn't reject a real
 * alert), unless `always` is set: a failed payment is failed wherever it says so.
 */
const IGNORE: [RegExp, string, boolean?][] = [
  [/\b(otp|one[- ]time password|verification code|passcode)\b/i, "OTP message"],
  [/\b(has requested|requested (?:money|rs|inr|₹)|collect request|payment request)\b/i, "payment request, not a payment"],
  [/\b(failed|declined|unsuccessful|could not be processed|was not successful)\b/i, "failed transaction", true],
  [/\b(will be (?:debited|deducted|charged)|is due|due (?:date|on|by)|minimum (?:amount )?due|total (?:amount )?due|statement (?:for|is generated|generated))\b/i, "reminder or statement"],
  [/\b(pre-?approved|eligible for|offer|cashback of up to|apply now|limit (?:has been )?(?:increased|enhanced))\b/i, "promotional message"],
  [/\b(payment (?:of .{0,30})?(?:has been )?received (?:towards|for|on) your (?:\w+ )?(?:credit )?card|received (?:a )?payment .{0,40}(?:credit )?card)\b/i, "card bill payment (logged from the bank side)"],
  [/\bmandate\b(?!.{0,60}\b(?:debited|executed)\b)/i, "mandate set-up"],
];

const DEBIT = /\b(debited|debit(?:ed)? (?:of|for|by|with)|spent|paid|sent|withdrawn|withdrawal|purchase(?:d)?|used (?:at|for)|txn of|transaction of|deducted|charged)\b/i;
const CREDIT = /\b(credited|credit(?:ed)? (?:of|for|by|with)|received|deposited|refund(?:ed)?|reversed|cashback (?:of|credited))\b/i;

const CUR = String.raw`(?:rs\.?|inr|₹)\s*`;
const NUM = String.raw`(\d+(?:,\d+)*(?:\.\d{1,2})?)`;

function toPaise(s: string): Paise | null {
  const clean = s.replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [i, f = ""] = clean.split(".");
  return Number(i) * 100 + Number(f.padEnd(2, "0"));
}

/** First currency amount that isn't a balance / limit figure. */
function findAmount(text: string): Paise | null {
  const re = new RegExp(`${CUR}${NUM}`, "gi");
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, m.index! - 24), m.index!).toLowerCase();
    if (/(bal(?:ance)?|avl|available|limit|lmt|outstanding|due)\W*(?:is|:|of)?\W*$/.test(before)) continue;
    const p = toPaise(m[1]);
    if (p) return p;
  }
  // SBI style: "debited by 500.0" / "credited by 1,000" with no currency marker
  const bare = text.match(new RegExp(String.raw`\b(?:debited|credited)\s+(?:by|for|with)\s+${NUM}\b`, "i"));
  return bare ? toPaise(bare[1]) : null;
}

function findLast4(text: string): string | null {
  const masked = text.match(/(?<![A-Za-z0-9])[xX*]+\s?(\d{3,6})\b/);
  if (masked) return masked[1].slice(-4);
  const ending = text.match(/\bending\s*(?:in|with)?\s*(\d{3,6})\b/i);
  if (ending) return ending[1].slice(-4);
  const acNo = text.match(/\b(?:a\/c|acct|account|card)\s*(?:no\.?|number)?\s*[:.]?\s*(\d{4})\b/i);
  return acNo ? acNo[1] : null;
}

function findRef(text: string): string | null {
  const patterns = [
    /\bUPI\/(?:P2[AMP]\/|CR\/|DR\/)?(\d{9,})/i,
    /\b(?:UPI\s*)?(?:ref(?:erence)?\.?\s*(?:no|number|id)?\.?|refno|rrn|utr|txn\s*(?:id|no)\.?|transaction\s*(?:id|reference(?:\s*number)?))\s*(?:is)?\s*[:.\-#]?\s*([A-Za-z0-9]{6,})/i,
    /\bUPI[:\s]\s*(\d{9,})/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m && /\d/.test(m[1])) return m[1];
  }
  return null;
}

const STOP = String.raw`(?=\s+(?:on|via|ref|refno|upi|avl|avbl|bal|info|dated|has|have|is|was|towards|into|at\s+\d|for\s+(?:upi|rs|inr))\b|[.;,(]\s|\.$|$|\s+-\s|\s+not you)`;

function clean(s: string) {
  return s
    .replace(/\s+/g, " ")
    .replace(/^(?:vpa|upi|a\/c|the)\s+/i, "")
    .replace(/[.\-:\s]+$/, "")
    .trim()
    .slice(0, 60);
}

function findCounterparty(text: string, type: "expense" | "income"): string | null {
  const upiPath = text.match(/\bUPI\/(?:P2[AMP]\/|CR\/|DR\/)?\d{6,}\/([^\/\n]+?)(?=\/|\s+not you\b|\s+sms\b|\s+-|$)/i);
  if (upiPath) return clean(upiPath[1]);
  const vpa = text.match(/\b([a-z0-9.\-_]{2,}@[a-z]{2,})\b/i);
  const patterns =
    type === "expense"
      ? [
          // ICICI: "debited for Rs 1,499.00 on 03-Dec-26; CULT FIT credited."
          /[;.]\s*([A-Za-z][\w&' .]{1,50}?)\s+credited\b/i,
          new RegExp(String.raw`\b(?:at|@)\s+([A-Za-z0-9][\w&'.*\- ]{1,50}?)${STOP}`, "i"),
          new RegExp(String.raw`\b(?:trf to|transfer(?:red)? to|paid to|sent to|to)\s+([A-Za-z0-9][\w&'.@*\- ]{1,50}?)${STOP}`, "i"),
          /\binfo:?\s*([^\n.]{2,40})/i,
        ]
      : [
          new RegExp(String.raw`\b(?:from|by|transfer from)\s+([A-Za-z0-9][\w&'.@*\- ]{1,50}?)${STOP}`, "i"),
          /\binfo:?\s*([^\n.]{2,40})/i,
        ];
  for (const p of patterns) {
    const m = text.match(p);
    if (!m) continue;
    const c = clean(m[1]);
    // Skip our own account ("from HDFC Bank A/c XX1234", "to your account").
    if (!c || /\b(a\/c|acct|account|card|bank|your|ac)\b/i.test(c) || /^[xX*]*\d+$/.test(c)) continue;
    return c;
  }
  return vpa ? vpa[1] : null;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function ymdOk(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function findDate(text: string): string | null {
  let m = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/); // 2026-12-01
  if (m) return ymdOk(+m[1], +m[2], +m[3]);
  m = text.match(/\b(\d{1,2})[-/ ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/ ,]*(\d{2,4})\b/i); // 01-Dec-26, 01Dec26, 1 Dec 2026
  if (m) return ymdOk(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/); // 01/12/26, 01-12-2026 (Indian day-first)
  if (m) return ymdOk(+m[3], +m[2], +m[1]);
  return null;
}

function findTime(input: string): string | null {
  // "2026-12-06:20:15:33": drop the date first so "06:20" isn't read as the time.
  const text = input.replace(/\b20\d{2}-\d{1,2}-\d{1,2}[:T ]?/g, " ");
  const m = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\s*(am|pm)?\b/i);
  if (!m) return null;
  let h = +m[1];
  if (m[4]) {
    const pm = m[4].toLowerCase() === "pm";
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
  }
  return `${String(h).padStart(2, "0")}:${m[2]}:${m[3] ?? "00"}`;
}

export function parseBankAlert(input: string): ParseResult {
  const text = input.replace(/\s+/g, " ").trim().slice(0, 2000);
  if (!text) return { ok: false, reason: "empty message" };
  // Classify from the opening, and only by what comes before the transaction sentence: bank
  // emails end with boilerplate ("never share your OTP", "exciting offers") that isn't the point.
  const head = text.slice(0, 320);
  const d = text.search(DEBIT);
  const c = text.search(CREDIT);
  const firstVerb = Math.min(...[d, c].filter((i) => i >= 0), Infinity);
  for (const [re, reason, always] of IGNORE) {
    const at = head.search(re);
    if (at >= 0 && (always || at < firstVerb)) return { ok: false, reason };
  }

  if (d < 0 && c < 0) return { ok: false, reason: "no debit or credit found" };
  // Whichever is mentioned first describes *our* side: "debited from A/c … RAHUL credited".
  const type: ParsedAlert["type"] = d >= 0 && (c < 0 || d < c) ? "expense" : "income";

  const amount = findAmount(text);
  if (!amount) return { ok: false, reason: "no amount found" };

  const atm = type === "expense" && /\b(atm|cash withdrawal|withdrawn)\b/i.test(text);
  const card = /\b(credit card|debit card|card (?:no|ending|x+\d|\*+\d)|card\s+[xX*]+\d+|\bcard\b.{0,20}\bat\b)/i.test(text) || /\bspent\b.{0,40}\bcard\b/i.test(text);
  const ref = findRef(text);
  const method: ParsedAlert["method"] = atm
    ? "cash"
    : /\bupi\b|@[a-z]{2,}\b|\bvpa\b/i.test(text) || (!card && !!ref && /^\d{12}$/.test(ref)) // UPI RRNs are 12 digits
      ? "upi"
      : card
        ? "card"
        : /\b(neft|imps|rtgs|net ?banking)\b/i.test(text)
          ? "netbanking"
          : "other";

  return {
    ok: true,
    alert: {
      type,
      amount,
      last4: findLast4(text),
      counterparty: atm ? "ATM withdrawal" : findCounterparty(text, type),
      ref,
      method,
      card,
      atm,
      date: findDate(text),
      time: findTime(text),
    },
  };
}
