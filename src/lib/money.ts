/**
 * All money is stored as integer paise (1 ₹ = 100 paise). Never floats.
 */
export type Paise = number;

const full = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const whole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const plain = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

/** ₹1,00,000.00 */
export function formatINR(paise: Paise, opts: { decimals?: boolean } = {}): string {
  const rupees = paise / 100;
  if (opts.decimals === false || (opts.decimals === undefined && paise % 100 === 0)) {
    return whole.format(rupees);
  }
  return full.format(rupees);
}

/** ₹1.2L, ₹3.4Cr, ₹12.5K — for chart axes and tight spaces. */
export function formatCompactINR(paise: Paise): string {
  const r = Math.abs(paise / 100);
  const sign = paise < 0 ? "-" : "";
  if (r >= 1e7) return `${sign}₹${trim(r / 1e7)}Cr`;
  if (r >= 1e5) return `${sign}₹${trim(r / 1e5)}L`;
  if (r >= 1e3) return `${sign}₹${trim(r / 1e3)}K`;
  return `${sign}₹${Math.round(r)}`;
}

function trim(n: number) {
  return n >= 100 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, "");
}

/** Format without the currency symbol (used in the numpad display). */
export function formatPlain(paise: Paise): string {
  return plain.format(paise / 100);
}

/** Parse a user-typed rupee string ("1,250.5") into paise. Returns null if invalid. */
export function parseRupees(input: string): Paise | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [int, frac = ""] = cleaned.split(".");
  return Number(int) * 100 + Number(frac.padEnd(2, "0"));
}

export function rupees(n: number): Paise {
  return Math.round(n * 100);
}

export function sum(values: Paise[]): Paise {
  return values.reduce((a, b) => a + b, 0);
}
