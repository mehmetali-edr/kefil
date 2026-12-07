// Gün schedule: the calendar side of a circle, like a real altın günü.
// The creator picks a period (weekly, every 2 weeks, monthly or custom days),
// the first payment day and time in their time zone, a grace period and who
// hosts each gathering. It is written once, as a memo in the circle's creation
// transaction, so it lives on-chain next to the circle.
// The program itself only knows seconds: round length = one period (a month is
// 30 days on-chain), grace = graceDays. The UI shows real calendar dates.
// Demo circles are fast-forwarded: `ff` on-chain seconds stand for one period.
import { deadline, recipientOf, type CircleView } from "./chain";

export type Period = "weekly" | "biweekly" | "monthly" | "custom";
export type Schedule = {
  v: 1;
  period: Period;
  days?: number; // custom period length
  first: string; // first payment, local wall time "2026-12-15T20:00"
  tz: string; // IANA zone, e.g. Europe/Istanbul
  graceDays: number;
  place?: string;
  hosts?: string[]; // per turn; empty = the receiver hosts (tradition)
  ff?: number; // demo: on-chain seconds per period
  gold?: { grams: number; usdPerGram: number }; // gold-indexed installment, price locked at creation
};
export const MEMO_PREFIX = "kefil:schedule:";
export const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const DAY = 86400;

export const periodLabel = (s: Schedule) =>
  s.period === "weekly" ? "every week" : s.period === "biweekly" ? "every 2 weeks" : s.period === "monthly" ? "every month" : `every ${s.days} days`;

/** Seconds the program uses for one round. */
export function periodSecs(s: Pick<Schedule, "period" | "days" | "ff">) {
  if (s.ff) return s.ff;
  return (s.period === "weekly" ? 7 : s.period === "biweekly" ? 14 : s.period === "monthly" ? 30 : Math.max(1, s.days ?? 7)) * DAY;
}
export const periodDays = (s: Pick<Schedule, "period" | "days">) => (s.period === "weekly" ? 7 : s.period === "biweekly" ? 14 : s.period === "monthly" ? 30 : Math.max(1, s.days ?? 7));
/** A fast-forward demo calendar: first payment on the 15th of next month, 20:00 Istanbul. */
export function demoSchedule(period: Period, ff: number, graceDays: number, place?: string): Schedule {
  const d = new Date();
  const y = d.getUTCMonth() === 11 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  const m = (d.getUTCMonth() + 1) % 12;
  return { v: 1, period, first: `${y}-${String(m + 1).padStart(2, "0")}-15T20:00`, tz: "Europe/Istanbul", graceDays, ff, ...(place ? { place } : {}) };
}
export function graceSecs(s: Schedule) {
  if (s.ff) return Math.max(5, Math.round((s.ff * s.graceDays) / periodDays(s)));
  return Math.round(s.graceDays * DAY);
}

/** Adds n periods to a date, using real calendar months for monthly circles. */
export function addPeriods(d: Date, s: Schedule, n: number) {
  const x = new Date(d.getTime());
  if (s.period === "monthly") x.setUTCMonth(x.getUTCMonth() + n);
  else x.setUTCDate(x.getUTCDate() + n * (s.period === "weekly" ? 7 : s.period === "biweekly" ? 14 : Math.max(1, s.days ?? 7)));
  return x;
}

/** Wall time "YYYY-MM-DDTHH:mm" in zone tz -> the actual instant. */
export function zonedToDate(local: string, tz: string) {
  const asUtc = new Date(local + ":00Z");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(asUtc);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const seen = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"));
  return new Date(asUtc.getTime() - (seen - asUtc.getTime()));
}

export function fmtDate(d: Date, tz: string, withTime = true) {
  return d.toLocaleString("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) });
}

export type Turn = { round: number; date: Date; recipient: string | null; host: string; status: "done" | "skipped" | "now" | "upcoming" };

/**
 * One row per turn. Before the start the dates come from the planned first
 * payment; once the circle runs they are anchored on the program's real
 * deadline for the current round (each round starts when the previous pot
 * is paid out). Fast-forwarded demo circles keep the planned calendar.
 */
export function turns(c: CircleView, s: Schedule, names: Record<string, string>): Turn[] {
  const n = c.state === "open" ? c.maxMembers : c.members.length;
  const first = zonedToDate(s.first, s.tz);
  const anchored = c.state === "active" && !s.ff;
  const out: Turn[] = [];
  for (let r = 0; r < n; r++) {
    const date = anchored ? addPeriods(new Date(deadline(c) * 1000), s, r - c.currentRound) : addPeriods(first, s, r);
    const w = c.state === "open" ? null : recipientOf(c, r);
    const defaulted = !!w && !!c.markets.find((m) => m.member === w)?.defaulted;
    const host = s.hosts?.[r]?.trim() || (w ? names[w] ?? w.slice(0, 4) + "…" : "the receiver");
    let status: Turn["status"] = "upcoming";
    if (c.state === "completed") status = defaulted ? "skipped" : "done";
    else if (c.state === "active") status = r < c.currentRound ? "done" : r === c.currentRound ? "now" : defaulted ? "skipped" : "upcoming";
    out.push({ round: r, date, recipient: w, host, status });
  }
  return out;
}

/** "due Mon 15 Dec 2026, 20:00" (or the fast-forward note for demo circles). */
export function dueText(c: CircleView, s: Schedule | undefined) {
  if (!s) return "";
  if (s.ff) return ` (fast-forward: ${s.ff} s on-chain = 1 ${s.period === "monthly" ? "month" : s.period === "weekly" ? "week" : "period"})`;
  return ` (due ${fmtDate(new Date(deadline(c) * 1000), s.tz)})`;
}

export function parseSchedule(text: string): Schedule | null {
  const i = text.indexOf(MEMO_PREFIX);
  if (i < 0) return null;
  try {
    const s = JSON.parse(text.slice(i + MEMO_PREFIX.length));
    return s && s.v === 1 && s.period && s.first && s.tz ? s : null;
  } catch {
    return null;
  }
}
