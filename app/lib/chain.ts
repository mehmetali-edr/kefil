// Shared (browser + server) chain helpers. No secrets here.
import { AnchorProvider, Program, BN } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import idl from "./idl/kefil.json";
import cfg from "./chain-config.json";

export const PROGRAM_ID = new PublicKey(idl.address);
/** Kefil treasury: receives the 1% platform fee on trust-market winnings. */
export const TREASURY = new PublicKey("79EQezEMt97EfMjMbfguBhWCiNUdbZYWoSWuerk592ps");
export const FEE_BPS = 100;
export const MINT = new PublicKey(cfg.mint);
export const DECIMALS = 6;
export const RPC = process.env.NEXT_PUBLIC_KEFIL_RPC || cfg.rpc;
export const CHAIN = cfg;
export const TOKEN = "tUSDC";

export const explorer = (kind: "tx" | "address", v: string) => `https://explorer.solana.com/${kind}/${v}?cluster=devnet`;

const pda = (seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
export const circlePda = (id: number) => pda([Buffer.from("circle"), new BN(id).toArrayLike(Buffer, "le", 8)]);
export const vaultPda = (circle: PublicKey) => pda([Buffer.from("vault"), circle.toBuffer()]);
export const marketPda = (circle: PublicKey, member: PublicKey) => pda([Buffer.from("market"), circle.toBuffer(), member.toBuffer()]);
export const positionPda = (market: PublicKey, owner: PublicKey) => pda([Buffer.from("position"), market.toBuffer(), owner.toBuffer()]);
export const reputationPda = (wallet: PublicKey) => pda([Buffer.from("reputation"), wallet.toBuffer()]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getProgram(provider: AnchorProvider): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Program(idl as any, provider);
}

export function connection() {
  return new Connection(RPC, "confirmed");
}

/** Waits for a transaction over plain HTTP polling (devnet websockets drop often). */
export async function confirmTx(conn: Connection, sig: string, timeoutMs = 60_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const { value } = await conn.getSignatureStatuses([sig]);
    const s = value[0];
    if (s?.err) throw new Error(`Transaction failed: ${JSON.stringify(s.err)}`);
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return;
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error("Devnet is slow to confirm. Check the transaction in the explorer in a moment.");
}

export const toUnits = (n: number) => new BN(Math.round(n * 10 ** DECIMALS));
export const fromUnits = (v: { toString(): string } | number) => Number(v.toString()) / 10 ** DECIMALS;
export const money = (n: number, digits = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + " " + TOKEN;
export const short = (k: string) => k.slice(0, 4) + "…" + k.slice(-4);

export const STATE = ["open", "active", "completed"] as const;
export const OUTCOME = ["open", "yes", "no"] as const;

// ---- shapes the API sends to the browser ----
export type MarketView = {
  pda: string;
  member: string;
  index: number;
  selfStake: number;
  yes: number;
  no: number;
  /** 0..1 */
  trust: number;
  outcome: (typeof OUTCOME)[number];
  paidRounds: number[];
  defaulted: boolean;
  refund: number;
  backers: number;
};
export type PositionView = { pda: string; market: string; owner: string; yes: number; no: number; claimed: boolean };
export type CircleView = {
  id: number;
  pda: string;
  vault: string;
  admin: string;
  name: string;
  contribution: number;
  maxMembers: number;
  roundSecs: number;
  graceSecs: number;
  minStake: number;
  state: (typeof STATE)[number];
  members: string[];
  /** order[round] = index into members */
  order: number[];
  currentRound: number;
  roundStartedAt: number;
  pot: number;
  defaults: number;
  createdAt: number;
  markets: MarketView[];
  positions: PositionView[];
  /** YES+NO across all markets */
  poolTotal: number;
};
export type ReputationView = {
  pda: string;
  wallet: string;
  joined: number;
  completed: number;
  defaults: number;
  totalContributed: number;
  lastCircle: string;
};
export type ChainState = {
  circles: CircleView[];
  reputations: ReputationView[];
  /** Demo personas: wallet -> name */
  people: Record<string, string>;
  /** wallet -> "human" | "agent" (off-chain label; on-chain both are just wallets) */
  kinds: Record<string, "human" | "agent">;
  /** AI agent wallets: role and starting treasury */
  agents: Record<string, { name: string; role: string; key: string; treasury: number }>;
  /** Catch-up payments made in the grace period (recovery plan, off-chain record) */
  recoveries: { circle: number; member: string; round: number; penalty: number; sig: string; at: number }[];
  /** Gün calendars, from the memo in each circle's creation transaction */
  schedules: Record<number, import("./schedule").Schedule>;
  /** Unix seconds from the cluster clock (deadlines use it). */
  chainTime: number;
  fetchedAt: number;
};

/** Required self-stake, mirrored from the program. */
export function requiredStake(min: number, rep?: Pick<ReputationView, "completed" | "defaults"> | null) {
  if (!rep) return min;
  if (rep.defaults > 0) return min * 2;
  return min / 2 ** Math.min(rep.completed, 2);
}

export function deadline(c: CircleView) {
  return c.roundStartedAt + c.roundSecs;
}
export function lateAfter(c: CircleView) {
  return c.roundStartedAt + c.roundSecs + c.graceSecs;
}
/** Who receives round r (wallet), or null before the order is locked. */
export function recipientOf(c: CircleView, r: number) {
  const i = c.order[r];
  return i === undefined ? null : c.members[i];
}
