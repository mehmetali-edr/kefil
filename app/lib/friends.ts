// Friend graph from memos. Each wallet's own transaction history holds every
// friend request it sent or received (the 0-lamport transfer puts the friend
// in the transaction), so one getSignaturesForAddress call per wallet is
// enough. A request only counts if its sender really signed the transaction.
import "server-only";
import { PublicKey, SystemProgram, Transaction, TransactionInstruction, type Keypair } from "@solana/web3.js";
import type { ChainState } from "./chain";
import { rankWallets } from "./discover";
import { MEMO_PROGRAM } from "./schedule";

export const FRIEND_PREFIX = "kefil:friend:";
export const INVITE_PREFIX = "kefil:invite:";
type Edge = { f: string; t: string; n?: string; sig: string; at: number };
type Invite = { f: string; c: number; sig: string; at: number };
type Scan = { at: number; edges: Edge[]; invites: Invite[] };

// sig -> signers and memo texts (some RPCs only return the first memo in getSignaturesForAddress)
const verified = new Map<string, { signers: Set<string>; memos: string[] }>();
const scans = new Map<string, Scan>();
export const clearScans = () => scans.clear();


// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function signersOf(conn: any, sigs: string[]) {
  const todo = sigs.filter((s) => !verified.has(s));
  for (let i = 0; i < todo.length; i += 50) {
    const txs = await conn.getParsedTransactions(todo.slice(i, i + 50), { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    txs.forEach((tx: any, k: number) => {
      if (!tx || tx.meta?.err) return verified.set(todo[i + k], { signers: new Set(), memos: [] });
      verified.set(todo[i + k], {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        signers: new Set(tx.transaction.message.accountKeys.filter((a: any) => a.signer).map((a: any) => a.pubkey.toBase58())),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        memos: tx.transaction.message.instructions.filter((x: any) => x.programId?.toBase58() === MEMO_PROGRAM && typeof x.parsed === "string").map((x: any) => x.parsed),
      });
    });
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function scanWallet(conn: any, wallet: string, maxAgeMs = 8000): Promise<Scan> {
  const c = scans.get(wallet);
  if (c && Date.now() - c.at < maxAgeMs) return c;
  const sigs: { signature: string; memo: string | null; blockTime?: number | null; err: unknown }[] = await conn.getSignaturesForAddress(new PublicKey(wallet), { limit: 500 });
  const hits = sigs.filter((s) => s.memo && !s.err && (s.memo.includes(FRIEND_PREFIX) || s.memo.includes(INVITE_PREFIX)));
  await signersOf(conn, hits.map((s) => s.signature));
  const raw: (Edge | (Invite & { kind: "inv" }))[] = [];
  for (const s of hits) {
    const v = verified.get(s.signature);
    if (!v) continue;
    const at = (s.blockTime ?? 0) * 1000;
    for (const text of v.memos) {
      if (text.startsWith(FRIEND_PREFIX))
        try {
          const x = JSON.parse(text.slice(FRIEND_PREFIX.length));
          if (typeof x.f === "string" && typeof x.t === "string" && x.f !== x.t) raw.push({ f: x.f, t: x.t, n: typeof x.n === "string" ? x.n.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 20) : undefined, sig: s.signature, at });
        } catch {}
      if (text.startsWith(INVITE_PREFIX))
        try {
          const x = JSON.parse(text.slice(INVITE_PREFIX.length));
          if (typeof x.f === "string" && Number.isFinite(x.c)) raw.push({ kind: "inv", f: x.f, c: Number(x.c), sig: s.signature, at });
        } catch {}
    }
  }
  const ok = (r: { f: string; sig: string }) => verified.get(r.sig)?.signers.has(r.f);
  const scan: Scan = {
    at: Date.now(),
    edges: raw.filter((r): r is Edge => !("kind" in r) && !!ok(r)),
    invites: raw.filter((r): r is Invite & { kind: "inv" } => "kind" in r && !!ok(r)).map(({ f, c, sig, at }) => ({ f, c, sig, at })),
  };
  scans.set(wallet, scan);
  return scan;
}

export type FriendCard = {
  wallet: string;
  name: string;
  score: number;
  tier: string;
  completed: number;
  defaults: number;
  since: number;
  vouch: { circle: number; circleName: string } | null;
};
export type Friends = {
  wallet: string;
  friends: FriendCard[];
  incoming: FriendCard[];
  outgoing: FriendCard[];
  invites: { from: string; fromName: string; circle: number; circleName: string; at: number }[];
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function friendsOf(conn: any, s: ChainState, wallet: string, fresh = false): Promise<Friends> {
  const scan = await scanWallet(conn, wallet, fresh ? 0 : 8000);
  const names: Record<string, string> = {};
  const out = new Map<string, number>();
  const inn = new Map<string, number>();
  for (const e of scan.edges) {
    if (e.n && !names[e.f]) names[e.f] = e.n;
    if (e.f === wallet) out.set(e.t, Math.max(out.get(e.t) ?? 0, e.at));
    if (e.t === wallet) inn.set(e.f, Math.max(inn.get(e.f) ?? 0, e.at));
  }
  const ranking = new Map(rankWallets(s).map((r) => [r.wallet, r]));
  const nameOf = (w: string) => s.people[w] ?? names[w] ?? w.slice(0, 4) + "…" + w.slice(-4);
  const card = (w: string, since: number): FriendCard => {
    const r = ranking.get(w);
    const c = [...s.circles].sort((a, b) => b.createdAt - a.createdAt).find((c) => c.state !== "completed" && c.markets.some((m) => m.member === w && m.outcome === "open" && !m.defaulted));
    return { wallet: w, name: nameOf(w), score: r?.score ?? 0, tier: r?.tier ?? "No record yet", completed: r?.completed ?? 0, defaults: r?.defaults ?? 0, since, vouch: c ? { circle: c.id, circleName: c.name } : null };
  };
  const friends = [...out.keys()].filter((w) => inn.has(w)).map((w) => card(w, Math.max(out.get(w)!, inn.get(w)!)));
  const incoming = [...inn.keys()].filter((w) => !out.has(w)).map((w) => card(w, inn.get(w)!));
  const outgoing = [...out.keys()].filter((w) => !inn.has(w)).map((w) => card(w, out.get(w)!));
  const invites = scan.invites
    .filter((i) => i.f !== wallet)
    .map((i) => ({ i, c: s.circles.find((c) => c.id === i.c) }))
    .filter(({ c }) => c && c.state === "open" && !c.members.includes(wallet) && c.members.length < c.maxMembers)
    .map(({ i, c }) => ({ from: i.f, fromName: nameOf(i.f), circle: c!.id, circleName: c!.name, at: i.at }));
  friends.sort((a, b) => b.score - a.score);
  return { wallet, friends, incoming, outgoing, invites };
}

/** Server-signed mutual friendship between two demo personas (one transaction, both sign). */
export function mutualTx(a: Keypair, b: Keypair) {
  const memo = (k: Keypair, to: Keypair) =>
    new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM), keys: [{ pubkey: k.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(FRIEND_PREFIX + JSON.stringify({ f: k.publicKey.toBase58(), t: to.publicKey.toBase58() }), "utf8") });
  return new Transaction().add(
    SystemProgram.transfer({ fromPubkey: a.publicKey, toPubkey: b.publicKey, lamports: 0 }),
    SystemProgram.transfer({ fromPubkey: b.publicKey, toPubkey: a.publicKey, lamports: 0 }),
    memo(a, b),
    memo(b, a)
  );
}
export function requestTx(a: Keypair, b: PublicKey) {
  return new Transaction().add(
    SystemProgram.transfer({ fromPubkey: a.publicKey, toPubkey: b, lamports: 0 }),
    new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM), keys: [{ pubkey: a.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(FRIEND_PREFIX + JSON.stringify({ f: a.publicKey.toBase58(), t: b.toBase58() }), "utf8") })
  );
}
