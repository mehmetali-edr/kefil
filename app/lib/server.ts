// Server-only helpers: demo keys, cached chain reads, signed actions.
// Keys live in ../.keys (gitignored) or the KEFIL_KEYS env var. Devnet only.
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import {
  CHAIN,
  MINT,
  OUTCOME,
  STATE,
  circlePda,
  connection,
  confirmTx,
  fromUnits,
  getProgram,
  marketPda,
  positionPda,
  reputationPda,
  toUnits,
  vaultPda,
  TREASURY,
  type ChainState,
  type CircleView,
  type MarketView,
  type PositionView,
  type ReputationView,
} from "./chain";

import { circleMemos } from "./memos";

const KEYS_DIR = path.resolve(process.cwd(), "..", ".keys");
export const DATA_DIR = process.env.VERCEL ? "/tmp/kefil-data" : path.resolve(process.cwd(), ".data");

export const PEOPLE = ["Ali", "Ayşe", "Can", "Deniz", "Ece"] as const;
/** Extra seeded wallets with history (discovery page). */
export const EXTRAS = ["Selin", "Mert", "Zeynep", "Burak"] as const;
export const ALL_PERSONAS: readonly string[] = [...PEOPLE, ...EXTRAS];
export type Person = (typeof PEOPLE)[number];
const keyName = (p: string) => p.toLowerCase().replace("ş", "s");

let envKeys: Record<string, number[]> | null | undefined;
export function loadKey(name: string): Keypair {
  if (envKeys === undefined) envKeys = process.env.KEFIL_KEYS ? JSON.parse(process.env.KEFIL_KEYS) : null;
  const secret = envKeys ? envKeys[name] : JSON.parse(fs.readFileSync(path.join(KEYS_DIR, name + ".json"), "utf8"));
  if (!secret) throw new Error(`Missing demo key "${name}"`);
  return Keypair.fromSecretKey(Uint8Array.from(secret));
}
export const adminKey = () => loadKey("admin");
export const personKey = (p: string) => loadKey(keyName(p));

export const conn = connection();
function readJson<T>(p: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
}
export function programAs(kp: Keypair) {
  return getProgram(new AnchorProvider(conn, new Wallet(kp), { commitment: "confirmed" }));
}
const reader = () => programAs(Keypair.generate());
export const ata = (owner: PublicKey) => getAssociatedTokenAddressSync(MINT, owner);

// ---------------------------------------------------------------- reads
let cache: { at: number; state: ChainState } | null = null;
let inflight: Promise<ChainState> | null = null;
export function invalidate() {
  cache = null;
}

export async function getState(maxAgeMs = 3000): Promise<ChainState> {
  if (cache && Date.now() - cache.at < maxAgeMs) return cache.state;
  if (!inflight) {
    inflight = fetchState()
      .then((s) => {
        cache = { at: Date.now(), state: s };
        return s;
      })
      .finally(() => (inflight = null));
  }
  try {
    return await inflight;
  } catch (e) {
    if (cache) return cache.state;
    throw e;
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function chainTime() {
  try {
    const slot = await conn.getSlot("confirmed");
    const t = await conn.getBlockTime(slot);
    if (t) return t;
  } catch {}
  return Math.floor(Date.now() / 1000);
}

async function fetchState(): Promise<ChainState> {
  const p = reader();
  const [cs, ms, ps, rs, now] = await Promise.all([
    p.account.circle.all(),
    p.account.market.all(),
    p.account.position.all(),
    p.account.reputation.all(),
    chainTime(),
  ]);
  const markets: (MarketView & { circle: string })[] = ms.map(({ publicKey, account: a }: any) => {
    const yes = fromUnits(a.yesPool);
    const no = fromUnits(a.noPool);
    const paid: number[] = [];
    for (let r = 0; r < 16; r++) if (a.paidMask & (1 << r)) paid.push(r);
    return {
      pda: publicKey.toBase58(),
      circle: a.circle.toBase58(),
      member: a.member.toBase58(),
      index: a.index,
      selfStake: fromUnits(a.selfStake),
      yes,
      no,
      trust: yes + no > 0 ? yes / (yes + no) : 0,
      outcome: OUTCOME[a.outcome] ?? "open",
      paidRounds: paid,
      defaulted: a.defaulted,
      refund: fromUnits(a.refund),
      backers: a.backers,
    };
  });
  const positions: PositionView[] = ps.map(({ publicKey, account: a }: any) => ({
    pda: publicKey.toBase58(),
    market: a.market.toBase58(),
    owner: a.owner.toBase58(),
    yes: fromUnits(a.yes),
    no: fromUnits(a.no),
    claimed: a.claimed,
  }));
  const circles: CircleView[] = cs.map(({ publicKey, account: a }: any) => {
    const pda = publicKey.toBase58();
    const mk = markets.filter((m) => m.circle === pda).sort((x, y) => x.index - y.index);
    const mkSet = new Set(mk.map((m) => m.pda));
    return {
      id: a.id.toNumber(),
      pda,
      vault: a.vault.toBase58(),
      admin: a.admin.toBase58(),
      name: a.name,
      contribution: fromUnits(a.contribution),
      maxMembers: a.maxMembers,
      roundSecs: a.roundSecs.toNumber(),
      graceSecs: a.graceSecs.toNumber(),
      minStake: fromUnits(a.minStake),
      state: STATE[a.state] ?? "open",
      members: a.members.map((m: PublicKey) => m.toBase58()),
      order: Array.from(a.order as number[]),
      currentRound: a.currentRound,
      roundStartedAt: a.roundStartedAt.toNumber(),
      pot: fromUnits(a.pot),
      defaults: a.defaults,
      createdAt: a.createdAt.toNumber(),
      markets: mk.map(({ circle: _c, ...m }) => m),
      positions: positions.filter((x) => mkSet.has(x.market)),
      poolTotal: mk.reduce((s, m) => s + m.yes + m.no, 0),
    };
  });
  const reputations: ReputationView[] = rs.map(({ publicKey, account: a }: any) => ({
    pda: publicKey.toBase58(),
    wallet: a.wallet.toBase58(),
    joined: a.circlesJoined,
    completed: a.circlesCompleted,
    defaults: a.defaults,
    totalContributed: fromUnits(a.totalContributed),
    lastCircle: a.lastCircle.toBase58(),
  }));
  const visible = circles.filter((x) => !x.name.includes("�"));
  const memos = await circleMemos(conn, visible);
  const local: { sig: string }[] = readJson(path.join(DATA_DIR, "recoveries.json"), []);
  const recoveries = [...memos.recoveries, ...local.filter((l) => !memos.recoveries.some((m) => m.sig === l.sig))];
  return {
    // hide a circle whose name was garbled by a wrong client encoding
    circles: circles.filter((x) => !x.name.includes("�")).sort((a, b) => b.createdAt - a.createdAt),
    reputations,
    // guests and wallets named themselves in a memo; demo personas win
    people: { ...memos.names, ...((CHAIN as any).people ?? {}) },
    kinds: (CHAIN as any).kinds ?? {},
    agents: (CHAIN as any).agents ?? {},
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recoveries: recoveries as any,
    schedules: memos.schedules,
    chainTime: now,
    fetchedAt: Date.now(),
  };
}

export async function getCircle(id: number) {
  const s = await getState(0);
  const c = s.circles.find((x) => x.id === id);
  if (!c) throw new Error("Circle not found");
  return c;
}

// ---------------------------------------------------------------- writes
export async function sendTx(tx: Transaction, signers: Keypair[]) {
  for (let attempt = 1; ; attempt++) {
    try {
      const { blockhash } = await conn.getLatestBlockhash();
      tx.feePayer = signers[0].publicKey;
      tx.recentBlockhash = blockhash;
      tx.signatures = [];
      tx.sign(...signers);
      const sig = await conn.sendRawTransaction(tx.serialize(), { maxRetries: 5 });
      await confirmTx(conn, sig);
      invalidate();
      return sig;
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (attempt >= 3 || /custom program error|Transaction failed|already in use|0x1/.test(msg)) throw e;
      await new Promise((r) => setTimeout(r, 1200 * attempt));
    }
  }
}
export const sendIxs = (ixs: TransactionInstruction[], signers: Keypair[]) => sendTx(new Transaction().add(...ixs), signers);

/** Instruction builders, signed by whoever `kp` is. */
export const ix = {
  async join(kp: Keypair, c: CircleView, stake: number) {
    const circle = new PublicKey(c.pda);
    return programAs(kp)
      .methods.join(toUnits(stake))
      .accounts({ member: kp.publicKey, circle, mint: MINT, vault: vaultPda(circle), memberToken: ata(kp.publicKey), tokenProgram: TOKEN_PROGRAM_ID })
      .instruction();
  },
  async trade(kp: Keypair, c: CircleView, member: string, amount: number, yes: boolean) {
    const circle = new PublicKey(c.pda);
    const m = programAs(kp).methods;
    return (yes ? m.vouch(toUnits(amount)) : m.insure(toUnits(amount)))
      .accounts({
        trader: kp.publicKey,
        circle,
        market: marketPda(circle, new PublicKey(member)),
        mint: MINT,
        vault: vaultPda(circle),
        traderToken: ata(kp.publicKey),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
  },
  async start(admin: Keypair, c: CircleView) {
    const circle = new PublicKey(c.pda);
    return programAs(admin)
      .methods.startCircle()
      .accounts({ admin: admin.publicKey, circle })
      .remainingAccounts(c.members.map((m) => ({ pubkey: marketPda(circle, new PublicKey(m)), isSigner: false, isWritable: false })))
      .instruction();
  },
  async contribute(kp: Keypair, c: CircleView) {
    const circle = new PublicKey(c.pda);
    return programAs(kp)
      .methods.contribute()
      .accounts({ member: kp.publicKey, circle, market: marketPda(circle, kp.publicKey), mint: MINT, vault: vaultPda(circle), memberToken: ata(kp.publicKey), tokenProgram: TOKEN_PROGRAM_ID })
      .instruction();
  },
  /** A delegate (auto-pay agent) pays a member's installment under the member's SPL allowance. */
  async contributeFor(delegate: Keypair, member: PublicKey, c: CircleView) {
    const circle = new PublicKey(c.pda);
    return programAs(delegate)
      .methods.contributeFor()
      .accounts({ delegate: delegate.publicKey, member, circle, market: marketPda(circle, member), mint: MINT, vault: vaultPda(circle), memberToken: ata(member), tokenProgram: TOKEN_PROGRAM_ID })
      .instruction();
  },
  async markDefault(caller: Keypair, c: CircleView, member: string) {
    const circle = new PublicKey(c.pda);
    return programAs(caller)
      .methods.markDefault()
      .accounts({ caller: caller.publicKey, circle, market: marketPda(circle, new PublicKey(member)) })
      .instruction();
  },
  async payout(caller: Keypair, c: CircleView, recipient: string | null) {
    const circle = new PublicKey(c.pda);
    return programAs(caller)
      .methods.payout()
      .accounts({
        caller: caller.publicKey,
        circle,
        mint: MINT,
        vault: vaultPda(circle),
        recipientToken: recipient ? ata(new PublicKey(recipient)) : null,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .remainingAccounts(c.members.map((m) => ({ pubkey: marketPda(circle, new PublicKey(m)), isSigner: false, isWritable: true })))
      .instruction();
  },
  async resolve(caller: Keypair, c: CircleView, member: string) {
    const circle = new PublicKey(c.pda);
    const mp = new PublicKey(member);
    return programAs(caller)
      .methods.resolveMarket()
      .accounts({ caller: caller.publicKey, circle, market: marketPda(circle, mp), reputation: reputationPda(mp) })
      .instruction();
  },
  async claim(kp: Keypair, c: CircleView, member: string) {
    const circle = new PublicKey(c.pda);
    const market = marketPda(circle, new PublicKey(member));
    return programAs(kp)
      .methods.claim()
      .accounts({
        owner: kp.publicKey,
        circle,
        market,
        position: positionPda(market, kp.publicKey),
        mint: MINT,
        vault: vaultPda(circle),
        ownerToken: ata(kp.publicKey),
        treasuryToken: ata(TREASURY),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
  },
};

export { circlePda };
