// Recovery plan (catch-up): a member who missed the deadline can still pay
// during the grace period with a small late penalty that goes straight to the
// round's recipient. One atomic transaction: contribute + penalty transfer.
// The program already accepts payments until deadline + grace, so the member's
// market stays on track to settle YES. Kefil records the catch-up off-chain and
// shows a "recovered" mark instead of a default.
// (A catch-up AFTER the grace period would need a new program instruction.)
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { PublicKey, type Keypair } from "@solana/web3.js";
import { createTransferCheckedInstruction } from "@solana/spl-token";
import { DECIMALS, MINT, recipientOf, toUnits, type CircleView } from "./chain";
import { DATA_DIR, ata, ix, sendIxs } from "./server";
import { recoveryMemo } from "./memos";

export type Recovery = { circle: number; member: string; round: number; penalty: number; recipient: string; sig: string; at: number };
const FILE = path.join(DATA_DIR, "recoveries.json");
export const PENALTY_RATE = 0.05;
export const penaltyOf = (c: Pick<CircleView, "contribution">) => Math.round(c.contribution * PENALTY_RATE * 100) / 100;

export function readRecoveries(): Recovery[] {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return [];
  }
}

export async function recover(kp: Keypair, c: CircleView, now: number) {
  const member = kp.publicKey.toBase58();
  const m = c.markets.find((x) => x.member === member);
  if (!m) throw new Error("Not a member of this circle.");
  if (m.defaulted) throw new Error("Already defaulted: a catch-up is only possible during the grace period.");
  if (m.paidRounds.includes(c.currentRound)) throw new Error("This round is already paid.");
  if (now <= c.roundStartedAt + c.roundSecs) throw new Error("Not late yet: just pay normally.");
  const rcp = recipientOf(c, c.currentRound);
  const penalty = penaltyOf(c);
  const ixs = [await ix.contribute(kp, c)];
  if (rcp && rcp !== member)
    ixs.push(createTransferCheckedInstruction(ata(kp.publicKey), MINT, ata(new PublicKey(rcp)), kp.publicKey, toUnits(penalty).toNumber(), DECIMALS));
  ixs.push(recoveryMemo(member, c.currentRound, rcp && rcp !== member ? penalty : 0));
  const sig = await sendIxs(ixs, [kp]);
  const all = readRecoveries();
  all.push({ circle: c.id, member, round: c.currentRound, penalty: rcp && rcp !== member ? penalty : 0, recipient: rcp ?? "", sig, at: Date.now() });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(all, null, 2));
  return { sig, penalty };
}
