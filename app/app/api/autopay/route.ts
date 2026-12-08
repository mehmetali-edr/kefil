import { PublicKey } from "@solana/web3.js";
import { getState, invalidate } from "@/lib/server";
import { allowanceOf, autopayKey, dueFor, runAutopay } from "@/lib/autopay";

export const dynamic = "force-dynamic";
const ok = (w: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w);

// GET ?wallet= → the agent's address, this wallet's allowance and what it owes now.
export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  const agent = autopayKey().publicKey.toBase58();
  if (!ok(wallet)) return Response.json({ agent });
  const s = await getState();
  const due = dueFor(s, wallet).map((c) => ({ circle: c.id, name: c.name, amount: c.contribution }));
  return Response.json({ agent, allowance: await allowanceOf(new PublicKey(wallet)), due });
}

// POST {wallet} → the agent pays this wallet's due installments now (within the allowance).
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (!ok(String(b.wallet ?? ""))) return Response.json({ error: "Invalid wallet" }, { status: 400 });
  try {
    const results = await runAutopay(await getState(0), b.wallet);
    invalidate();
    return Response.json({ results });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
