// Gün chat and host announcements. A message is a memo signed by a member,
// sent with a 0-lamport transfer to the circle account so it shows up in the
// circle's own transaction history. Only members' signed messages are shown.
import "server-only";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction, type Keypair } from "@solana/web3.js";
import type { ChainState, CircleView } from "./chain";
import { MEMO_PROGRAM, turns } from "./schedule";

export const CHAT_PREFIX = "kefil:msg:";
export type ChatMsg = { sig: string; at: number; from: string; name: string; text: string; announce: boolean; host: boolean };

const parsed = new Map<string, { signers: Set<string>; memos: string[] }>();
const cache = new Map<number, { at: number; msgs: Omit<ChatMsg, "name" | "host">[] }>();
export const clearChat = (id: number) => cache.delete(id);

/** Who may post announcements: the host of the current (or first) turn, and the organizer (first member). */
export function hostsOf(s: ChainState, c: CircleView): string[] {
  const out = new Set<string>();
  if (c.members[0]) out.add(c.members[0]);
  const sch = s.schedules?.[c.id];
  const r = c.state === "active" ? c.currentRound : 0;
  if (sch) {
    const t = turns(c, sch, s.people)[r];
    const byName = Object.entries(s.people).find(([w, n]) => n === t?.host && c.members.includes(w));
    if (byName) out.add(byName[0]);
    else if (t?.recipient) out.add(t.recipient);
  } else if (c.state === "active") {
    const i = c.order[c.currentRound];
    if (i !== undefined) out.add(c.members[i]);
  }
  return [...out];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function chatOf(conn: any, s: ChainState, c: CircleView, fresh = false): Promise<ChatMsg[]> {
  const hit = cache.get(c.id);
  if (!hit || fresh || Date.now() - hit.at > 6000) {
    const sigs: { signature: string; memo: string | null; blockTime?: number | null; err: unknown }[] = await conn.getSignaturesForAddress(new PublicKey(c.pda), { limit: 1000 });
    const want = sigs.filter((x) => !x.err && x.memo?.includes(CHAT_PREFIX));
    const todo = want.map((x) => x.signature).filter((x) => !parsed.has(x));
    for (let i = 0; i < todo.length; i += 50) {
      const txs = await conn.getParsedTransactions(todo.slice(i, i + 50), { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      txs.forEach((tx: any, k: number) =>
        parsed.set(todo[i + k], {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          signers: new Set(tx ? tx.transaction.message.accountKeys.filter((a: any) => a.signer).map((a: any) => a.pubkey.toBase58()) : []),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          memos: tx ? tx.transaction.message.instructions.filter((x: any) => x.programId?.toBase58() === MEMO_PROGRAM && typeof x.parsed === "string").map((x: any) => x.parsed) : [],
        })
      );
    }
    const msgs: Omit<ChatMsg, "name" | "host">[] = [];
    for (const x of want) {
      const p = parsed.get(x.signature);
      for (const m of p?.memos ?? []) {
        if (!m.startsWith(CHAT_PREFIX)) continue;
        try {
          const j = JSON.parse(m.slice(CHAT_PREFIX.length));
          if (j.c !== c.id || typeof j.f !== "string" || typeof j.t !== "string" || !p!.signers.has(j.f)) continue;
          msgs.push({ sig: x.signature, at: (x.blockTime ?? 0) * 1000, from: j.f, text: j.t.slice(0, 280), announce: !!j.a });
        } catch {}
      }
    }
    cache.set(c.id, { at: Date.now(), msgs });
  }
  const hosts = new Set(hostsOf(s, c));
  return cache
    .get(c.id)!
    .msgs.filter((m) => c.members.includes(m.from))
    .map((m) => ({ ...m, name: s.people[m.from] ?? m.from.slice(0, 4) + "…", host: hosts.has(m.from), announce: m.announce }))
    .sort((a, b) => a.at - b.at);
}

export function chatTx(kp: Keypair, c: CircleView, text: string, announce: boolean) {
  return new Transaction().add(
    SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: new PublicKey(c.pda), lamports: 0 }),
    new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM), keys: [{ pubkey: kp.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(CHAT_PREFIX + JSON.stringify({ c: c.id, f: kp.publicKey.toBase58(), t: text.slice(0, 280), ...(announce ? { a: 1 } : {}) }), "utf8") })
  );
}
