// Kefil auto-pay agent. A member signs an SPL `approve` that lets this agent
// spend up to a cap from the member's own token account. The member keeps
// custody and can revoke at any time; the token program enforces the cap.
// When an installment is due, the agent calls `contribute_for`, which credits
// the payment to the member's own market and reputation.
import "server-only";
import crypto from "node:crypto";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import { lateAfter, type ChainState, type CircleView } from "./chain";
import { adminKey, ata, conn, ix, sendIxs, sendTx } from "./server";

let cached: Keypair | null = null;
/** The agent's own keypair, derived from the server's admin key (no extra secret to store). */
export function autopayKey(): Keypair {
  if (!cached) cached = Keypair.fromSeed(crypto.createHash("sha256").update("kefil-autopay:").update(adminKey().secretKey).digest().subarray(0, 32));
  return cached;
}

export type Allowance = { delegate: string | null; amount: number; balance: number; on: boolean };
export async function allowanceOf(member: PublicKey): Promise<Allowance> {
  try {
    const a = await getAccount(conn, ata(member));
    const delegate = a.delegate ? a.delegate.toBase58() : null;
    const amount = Number(a.delegatedAmount) / 1e6;
    return { delegate, amount, balance: Number(a.amount) / 1e6, on: delegate === autopayKey().publicKey.toBase58() && amount > 0 };
  } catch {
    return { delegate: null, amount: 0, balance: 0, on: false };
  }
}

async function ensureFees() {
  const agent = autopayKey();
  if ((await conn.getBalance(agent.publicKey)) < 0.01 * LAMPORTS_PER_SOL) {
    const admin = adminKey();
    await sendTx(new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: agent.publicKey, lamports: 0.03 * LAMPORTS_PER_SOL })), [admin]);
  }
}

const inflight = new Set<string>();
export type AutopayResult = { circle: number; name: string; member: string; paid: boolean; sig?: string; reason: string };

/** Installments this member owes right now (active circle, unpaid round, before deadline + grace). */
export function dueFor(s: ChainState, member: string): CircleView[] {
  return s.circles.filter((c) => {
    if (c.state !== "active") return false;
    const m = c.markets.find((x) => x.member === member);
    return !!m && !m.defaulted && !m.paidRounds.includes(c.currentRound) && s.chainTime <= lateAfter(c);
  });
}

/** Pay every due installment of `member` that its allowance covers. */
export async function runAutopay(s: ChainState, member: string): Promise<AutopayResult[]> {
  const due = dueFor(s, member);
  if (!due.length) return [];
  const out: AutopayResult[] = [];
  let al = await allowanceOf(new PublicKey(member));
  for (const c of due) {
    const name = s.people[member] ?? member.slice(0, 4) + "…";
    if (!al.on) {
      out.push({ circle: c.id, name, member, paid: false, reason: "Auto-pay is off (no allowance for the agent)." });
      continue;
    }
    if (al.amount < c.contribution) {
      out.push({ circle: c.id, name, member, paid: false, reason: `Allowance left ${al.amount} tUSDC < installment ${c.contribution}. Ask ${name} to raise the cap.` });
      continue;
    }
    if (al.balance < c.contribution) {
      out.push({ circle: c.id, name, member, paid: false, reason: `${name}'s balance ${al.balance} tUSDC can't cover ${c.contribution}.` });
      continue;
    }
    const key = `${c.id}:${member}:${c.currentRound}`;
    if (inflight.has(key)) {
      out.push({ circle: c.id, name, member, paid: true, reason: "The agent is paying this installment right now." });
      continue;
    }
    inflight.add(key);
    try {
      await ensureFees();
      const sig = await sendIxs([await ix.contributeFor(autopayKey(), new PublicKey(member), c)], [autopayKey()]);
      al = await allowanceOf(new PublicKey(member));
      out.push({ circle: c.id, name, member, paid: true, sig, reason: `Paid ${c.contribution} tUSDC for ${name} from their own wallet. Allowance left ${al.amount} tUSDC.` });
    } catch (e) {
      if (!/AlreadyPaid|Already paid/i.test(String((e as Error)?.message ?? e))) throw e;
      out.push({ circle: c.id, name, member, paid: true, reason: "Already paid this round (the agent's sweep got there first)." });
    } finally {
      setTimeout(() => inflight.delete(key), 30_000);
    }
  }
  return out;
}

let lastSweep = 0;
/** The collection agent's first move: pay what auto-pay members owe before sending reminders. */
export async function sweepAutopay(s: ChainState) {
  if (Date.now() - lastSweep < 20_000) return [];
  lastSweep = Date.now();
  const owing = new Set<string>();
  for (const c of s.circles) if (c.state === "active") for (const m of c.markets) if (!m.defaulted && !m.paidRounds.includes(c.currentRound) && s.chainTime <= lateAfter(c)) owing.add(m.member);
  if (!owing.size) return [];
  const agent = autopayKey().publicKey;
  const wallets = [...owing];
  const infos = await conn.getMultipleParsedAccounts(wallets.map((w) => ata(new PublicKey(w))));
  const out: AutopayResult[] = [];
  for (let i = 0; i < wallets.length; i++) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const info = (infos.value[i]?.data as any)?.parsed?.info;
    if (info?.delegate !== agent.toBase58()) continue;
    try {
      out.push(...(await runAutopay(s, wallets[i])));
    } catch {}
  }
  return out;
}
