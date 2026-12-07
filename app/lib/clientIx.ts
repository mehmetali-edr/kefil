"use client";
// Instruction builders for the browser (wallet or guest wallet signs later).
import { AnchorProvider } from "@anchor-lang/core";
import { PublicKey, SystemProgram, TransactionInstruction, type Connection } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MINT, getProgram, marketPda, toUnits, vaultPda, type CircleView } from "./chain";
import { MEMO_PROGRAM } from "./schedule";

function program(conn: Connection, who: PublicKey) {
  const wallet = {
    publicKey: who,
    signTransaction: async () => {
      throw new Error("read-only");
    },
    signAllTransactions: async () => {
      throw new Error("read-only");
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return getProgram(new AnchorProvider(conn, wallet as any, { commitment: "confirmed" }));
}

export async function joinIx(conn: Connection, who: PublicKey, c: CircleView, stake: number): Promise<TransactionInstruction> {
  const circle = new PublicKey(c.pda);
  return program(conn, who)
    .methods.join(toUnits(stake))
    .accounts({ member: who, circle, mint: MINT, vault: vaultPda(circle), memberToken: getAssociatedTokenAddressSync(MINT, who), tokenProgram: TOKEN_PROGRAM_ID })
    .instruction();
}

export async function tradeIx(conn: Connection, who: PublicKey, c: CircleView, member: string, amount: number, yes: boolean): Promise<TransactionInstruction> {
  const circle = new PublicKey(c.pda);
  const p = program(conn, who);
  return (yes ? p.methods.vouch(toUnits(amount)) : p.methods.insure(toUnits(amount)))
    .accounts({ trader: who, circle, market: marketPda(circle, new PublicKey(member)), mint: MINT, vault: vaultPda(circle), traderToken: getAssociatedTokenAddressSync(MINT, who), tokenProgram: TOKEN_PROGRAM_ID })
    .instruction();
}

/** Display name for a wallet that is not a demo persona, as a memo next to the circle (devnet, unverified). */
export const nameMemo = (who: PublicKey, name: string) =>
  new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM), keys: [{ pubkey: who, isSigner: true, isWritable: false }], data: Buffer.from("kefil:name:" + JSON.stringify({ w: who.toBase58(), n: name.slice(0, 20) }), "utf8") });

// Friends: a friend request is a memo signed by the sender plus a 0-lamport
// transfer to the friend, so it shows up in both wallets' transaction history
// (getSignaturesForAddress). Two requests in opposite directions = friends.
export const FRIEND_PREFIX = "kefil:friend:";
export const INVITE_PREFIX = "kefil:invite:";
const signedMemo = (who: PublicKey, text: string) => new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM), keys: [{ pubkey: who, isSigner: true, isWritable: false }], data: Buffer.from(text, "utf8") });
export const friendIxs = (from: PublicKey, to: PublicKey, name?: string) => [
  SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: 0 }),
  signedMemo(from, FRIEND_PREFIX + JSON.stringify({ f: from.toBase58(), t: to.toBase58(), ...(name ? { n: name.slice(0, 20) } : {}) })),
];
/** Invite friends to a gün: they see it on their profile ("invites from friends"). */
export const inviteIxs = (from: PublicKey, circle: number, to: PublicKey[]) => [
  ...to.map((t) => SystemProgram.transfer({ fromPubkey: from, toPubkey: t, lamports: 0 })),
  signedMemo(from, INVITE_PREFIX + JSON.stringify({ f: from.toBase58(), c: circle })),
];

/** A gün chat message (or host announcement), signed by a member. */
export const chatIxs = (from: PublicKey, c: { id: number; pda: string }, text: string, announce: boolean) => [
  SystemProgram.transfer({ fromPubkey: from, toPubkey: new PublicKey(c.pda), lamports: 0 }),
  signedMemo(from, "kefil:msg:" + JSON.stringify({ c: c.id, f: from.toBase58(), t: text.slice(0, 280), ...(announce ? { a: 1 } : {}) })),
];
