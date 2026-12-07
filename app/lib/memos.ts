// Reads the Kefil memos attached to a circle's transactions: the gün schedule
// (written when the circle is created) and catch-up recoveries. They come from
// getSignaturesForAddress, which returns each transaction's memo, so it takes
// one RPC call per circle and works on any server instance (no local files).
import "server-only";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import type { CircleView } from "./chain";
import { MEMO_PREFIX, MEMO_PROGRAM, parseSchedule, type Schedule } from "./schedule";

export const RECOVERY_PREFIX = "kefil:recovered:";
export type MemoRecovery = { circle: number; member: string; round: number; penalty: number; sig: string; at: number };
type Entry = { at: number; schedule: Schedule | null; recoveries: MemoRecovery[]; names: Record<string, string> };
export const NAME_PREFIX = "kefil:name:";
const cache = new Map<number, Entry>();
let refreshing: Promise<void> | null = null;

export const memoIx = (text: string, signer?: PublicKey) =>
  new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM), keys: signer ? [{ pubkey: signer, isSigner: true, isWritable: false }] : [], data: Buffer.from(text, "utf8") });
export const scheduleMemo = (s: Schedule) => memoIx(MEMO_PREFIX + JSON.stringify(s));
export const recoveryMemo = (member: string, round: number, penalty: number) => memoIx(RECOVERY_PREFIX + JSON.stringify({ m: member, r: round, p: penalty }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function load(conn: any, c: CircleView): Promise<Entry> {
  const sigs: { signature: string; memo: string | null; blockTime?: number | null }[] = await conn.getSignaturesForAddress(new PublicKey(c.pda), { limit: 1000 });
  let schedule: Schedule | null = cache.get(c.id)?.schedule ?? null;
  const recoveries: MemoRecovery[] = [];
  const names: Record<string, string> = {};
  for (const s of sigs) {
    if (!s.memo) continue;
    const k = s.memo.indexOf(NAME_PREFIX);
    if (k >= 0)
      try {
        const x = JSON.parse(s.memo.slice(k + NAME_PREFIX.length));
        if (typeof x.w === "string" && typeof x.n === "string" && !names[x.w]) names[x.w] = x.n.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 20);
      } catch {}
    if (!schedule && s.memo.includes(MEMO_PREFIX)) schedule = parseSchedule(s.memo);
    const i = s.memo.indexOf(RECOVERY_PREFIX);
    if (i >= 0)
      try {
        const x = JSON.parse(s.memo.slice(i + RECOVERY_PREFIX.length));
        recoveries.push({ circle: c.id, member: x.m, round: x.r, penalty: x.p, sig: s.signature, at: (s.blockTime ?? 0) * 1000 });
      } catch {}
  }
  return { at: Date.now(), schedule, recoveries, names };
}

/** Schedules and recoveries for the given circles, refreshed in the background (bounded wait). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function circleMemos(conn: any, circles: CircleView[]) {
  const stale = circles.filter((c) => {
    const e = cache.get(c.id);
    if (!e) return true;
    if (c.state === "completed") return false;
    return Date.now() - e.at > 15_000;
  });
  if (stale.length && !refreshing) {
    refreshing = (async () => {
      for (let i = 0; i < stale.length; i += 6)
        await Promise.all(
          stale.slice(i, i + 6).map(async (c) => {
            try {
              cache.set(c.id, await load(conn, c));
            } catch {}
          })
        );
    })().finally(() => (refreshing = null));
  }
  if (refreshing) await Promise.race([refreshing, new Promise((r) => setTimeout(r, 2500))]);
  const schedules: Record<number, Schedule> = {};
  const recoveries: MemoRecovery[] = [];
  const names: Record<string, string> = {};
  for (const c of circles) {
    const e = cache.get(c.id);
    if (e?.schedule) schedules[c.id] = e.schedule;
    if (e) recoveries.push(...e.recoveries);
    if (e) for (const [w, n] of Object.entries(e.names)) if (c.members.includes(w) || c.positions.some((p) => p.owner === w)) names[w] ??= n;
  }
  return { schedules, recoveries, names };
}
