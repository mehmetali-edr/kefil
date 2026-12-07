"use client";
// Instruction builders for the browser (wallet or guest wallet signs later).
import { AnchorProvider } from "@anchor-lang/core";
import { PublicKey, TransactionInstruction, type Connection } from "@solana/web3.js";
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
