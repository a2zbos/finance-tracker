import {
  addMonths,
  addWeeks,
  addYears,
  differenceInCalendarDays,
  endOfMonth,
  format,
  getDaysInMonth,
  isToday,
  isYesterday,
  parseISO,
  startOfMonth,
} from "date-fns";
import type { RecurringRule } from "./db/types";

export const ymd = (d: Date) => format(d, "yyyy-MM-dd");
export const ym = (d: Date) => format(d, "yyyy-MM");

export function monthRange(d = new Date()) {
  return { start: startOfMonth(d), end: endOfMonth(d) };
}

/** Local-time yyyy-MM of a stored ISO timestamp. (The UTC prefix is wrong east of UTC: 1 Dec 02:00 IST is 30 Nov in UTC.) */
export const monthOf = (iso: string) => ym(parseISO(iso));

export function inMonth(iso: string, d = new Date()) {
  return monthOf(iso) === ym(d);
}

export function dayLabel(iso: string) {
  const d = parseISO(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, "EEE, d MMM");
}

export function daysLeftInMonth(d = new Date()) {
  return differenceInCalendarDays(endOfMonth(d), d) + 1;
}

/**
 * The occurrence after `dateYmd`. Monthly/yearly land on `anchorDay`, clamped to the month's
 * length, so a bill due on the 31st goes 31 Jan → 28 Feb → 31 Mar instead of sticking at the 28th.
 */
export function nextOccurrence(dateYmd: string, cadence: RecurringRule["cadence"], anchorDay?: number | null): string {
  const d = parseISO(dateYmd);
  if (cadence === "weekly") return ymd(addWeeks(d, 1));
  const n = cadence === "monthly" ? addMonths(d, 1) : addYears(d, 1);
  n.setDate(Math.min(anchorDay ?? d.getDate(), getDaysInMonth(n)));
  return ymd(n);
}

export function relativeDue(dateYmd: string, today = new Date()) {
  const diff = differenceInCalendarDays(parseISO(dateYmd), today);
  if (diff < 0) return `${-diff}d overdue`;
  if (diff === 0) return "Due today";
  if (diff === 1) return "Tomorrow";
  return `In ${diff} days`;
}

/** ISO timestamp for a yyyy-MM-dd at local noon (avoids TZ day-shift). */
export function ymdToIso(dateYmd: string) {
  const d = parseISO(dateYmd);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
}

export { format, parseISO };
