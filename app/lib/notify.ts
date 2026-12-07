// Notifications: the collection agent watches every circle on-chain and turns
// changes into short messages: payment reminders, the catch-up offer in the
// grace period, defaults, payouts, recoveries, completed circles.
// Always stored in an in-app feed (the bell in the header). If
// TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set, each message is also sent
// to that Telegram chat (e.g. the circle's group chat).
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { lateAfter, deadline, recipientOf, type ChainState } from "./chain";
import { DATA_DIR } from "./server";
import { dueText } from "./schedule";

export type Note = { id: string; circle: number; circleName: string; kind: "reminder" | "grace" | "default" | "payout" | "recovered" | "completed"; text: string; at: number };
type Snap = { seeded: boolean; seen: string[]; rounds: Record<string, number>; notes: Note[] };
const FILE = path.join(DATA_DIR, "notifications.json");

function read(): Snap {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return { seeded: false, seen: [], rounds: {}, notes: [] };
  }
}
function write(s: Snap) {
  s.seen = s.seen.slice(-3000);
  s.notes = s.notes.slice(-150);
  const body = JSON.stringify(s);
  // Only touch the file when something changed (a write on every poll makes the dev server reload).
  try {
    if (fs.readFileSync(FILE, "utf8") === body) return;
  } catch {}
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, body);
}

export const telegramOn = () => !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
async function telegram(text: string) {
  if (!telegramOn()) return;
  try {
    await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.error("[telegram]", e);
  }
}

const ICON: Record<Note["kind"], string> = { reminder: "🔔", grace: "⏰", default: "⚠️", payout: "💰", recovered: "↺", completed: "🏁" };
let scanning: Promise<Note[]> | null = null;

/** Diffs the chain state against what was already announced. Returns the whole feed. */
export function scan(s: ChainState) {
  if (!scanning)
    scanning = doScan(s).finally(() => {
      scanning = null;
    });
  return scanning;
}

async function doScan(s: ChainState): Promise<Note[]> {
  const snap = read();
  const seen = new Set(snap.seen);
  const fresh: Note[] = [];
  const name = (w: string) => s.people[w] ?? w.slice(0, 4) + "…";
  const push = (key: string, n: Omit<Note, "id" | "at">) => {
    if (seen.has(key)) return;
    seen.add(key);
    if (snap.seeded) fresh.push({ ...n, id: key, at: Date.now() });
  };
  const now = s.chainTime;
  for (const c of s.circles) {
    if (c.state === "open") continue;
    const base = { circle: c.id, circleName: c.name };
    const prev = snap.rounds[c.id];
    if (prev !== undefined && c.currentRound > prev) {
      for (let r = prev; r < c.currentRound; r++) {
        const w = recipientOf(c, r);
        if (w && !c.markets.find((m) => m.member === w)?.defaulted) push(`${c.id}:payout:${r}`, { ...base, kind: "payout", text: `${name(w)} received the round ${r + 1} pot.` });
      }
    }
    snap.rounds[c.id] = c.currentRound;
    for (const m of c.markets) {
      if (m.defaulted)
        push(`${c.id}:default:${m.member}`, { ...base, kind: "default", text: `${name(m.member)} missed a round past the grace period and was marked as defaulted. Their market settled NO: insurers can claim.` });
    }
    if (c.state === "completed") {
      push(`${c.id}:completed`, { ...base, kind: "completed", text: `Circle completed. Honest members' markets settle YES and their reputation goes up.` });
      continue;
    }
    const due = deadline(c);
    const late = lateAfter(c);
    for (const m of c.markets) {
      if (m.defaulted || m.paidRounds.includes(c.currentRound)) continue;
      const who = name(m.member);
      const left = due - now;
      if (left > 0 && left <= Math.max(20, c.roundSecs * 0.5))
        push(`${c.id}:remind:${c.currentRound}:${m.member}`, { ...base, kind: "reminder", text: `${who}, round ${c.currentRound + 1} installment of ${c.contribution} tUSDC is due in ${fmt(left)}${dueText(c, s.schedules?.[c.id])}.` });
      if (now > due && now <= late)
        push(`${c.id}:grace:${c.currentRound}:${m.member}`, {
          ...base,
          kind: "grace",
          text: `${who} missed the round ${c.currentRound + 1} deadline${dueText(c, s.schedules?.[c.id])}. Catch-up plan: pay ${c.contribution} + ${Math.round(c.contribution * 5) / 100} tUSDC late fee within ${fmt(late - now)} and the record shows "recovered", not a default.`,
        });
    }
  }
  for (const r of s.recoveries ?? []) {
    const c = s.circles.find((x) => x.id === r.circle);
    push(`rec:${r.sig}`, { circle: r.circle, circleName: c?.name ?? `#${r.circle}`, kind: "recovered", text: `${name(r.member)} caught up on round ${r.round + 1} with a ${r.penalty} tUSDC late fee: recovered, no default.` });
  }
  snap.seen = [...seen];
  snap.seeded = true;
  snap.notes.push(...fresh);
  write(snap);
  for (const n of fresh) await telegram(`${ICON[n.kind]} Kefil · ${n.circleName}\n${n.text}`);
  return snap.notes;
}

function fmt(secs: number) {
  if (secs >= 86400) return `${Math.round(secs / 86400)} days`;
  if (secs >= 3600) return `${Math.round(secs / 3600)} h`;
  if (secs >= 60) return `${Math.round(secs / 60)} min`;
  return `${Math.max(1, Math.round(secs))} s`;
}
