// Devnet faucet: 500 tUSDC (mock USDC) + a little SOL for fees.
import { PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MINT, toUnits } from "@/lib/chain";
import { adminKey, conn, sendTx } from "@/lib/server";

const last = new Map<string, number>();

export async function POST(req: Request) {
  let owner: PublicKey;
  try {
    owner = new PublicKey((await req.json()).wallet);
  } catch {
    return Response.json({ error: "Invalid wallet address" }, { status: 400 });
  }
  const k = owner.toBase58();
  if (Date.now() - (last.get(k) ?? 0) < 60_000) return Response.json({ error: "One top-up per minute, please." }, { status: 429 });
  last.set(k, Date.now());
  const admin = adminKey();
  const ata = getAssociatedTokenAddressSync(MINT, owner);
  const tx = new Transaction()
    .add(createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, ata, owner, MINT))
    .add(createMintToInstruction(MINT, ata, admin.publicKey, toUnits(500).toNumber()));
  if ((await conn.getBalance(owner)) < 0.01 * LAMPORTS_PER_SOL)
    tx.add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: owner, lamports: 0.02 * LAMPORTS_PER_SOL }));
  try {
    return Response.json({ sig: await sendTx(tx, [admin]) });
  } catch (e) {
    last.delete(k);
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
