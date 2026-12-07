// Solana Action: "Vouch for <member>" = buy YES on their trust market.
// GET  -> Blink metadata (title, icon, buttons)
// POST -> an unsigned transaction for the visitor's wallet. If they have no
//         tUSDC yet, the server co-signs a small mint so the first vouch works.
import { PublicKey, Transaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MINT, marketPda, toUnits, vaultPda } from "@/lib/chain";
import { actionJson, ACTION_HEADERS } from "@/lib/actions";
import { adminKey, conn, getState, programAs } from "@/lib/server";
import { programError } from "@/lib/errors";

export const dynamic = "force-dynamic";

async function load(req: Request) {
  const u = new URL(req.url);
  const id = Number(u.searchParams.get("circle"));
  const member = u.searchParams.get("member") ?? "";
  const s = await getState();
  const c = s.circles.find((x) => x.id === id);
  const m = c?.markets.find((x) => x.member === member);
  if (!c || !m) throw new Error("Unknown circle or member");
  return { u, c, m, name: s.people[member] ?? member.slice(0, 4) + "…" + member.slice(-4) };
}

export async function GET(req: Request) {
  try {
    const { u, c, m, name } = await load(req);
    const base = `${u.origin}/api/actions/vouch?circle=${c.id}&member=${m.member}`;
    const closed = m.defaulted || m.outcome !== "open" || c.state === "completed";
    return actionJson({
      type: "action",
      icon: `${u.origin}/api/actions/card?circle=${c.id}&member=${m.member}&v=${Math.round(m.trust * 100)}`,
      title: `Vouch for ${name} in "${c.name}"`,
      description: `Kefil savings circle on Solana devnet. Will ${name} pay every ${c.contribution} tUSDC installment? Trust score ${Math.round(m.trust * 100)}% (${m.yes} YES vs ${m.no} NO). Vouching buys YES: if ${name} pays every round, YES holders split the whole pool.`,
      label: "Vouch",
      disabled: closed,
      ...(closed ? { error: { message: m.defaulted ? `${name} defaulted: this market settled NO.` : "This market is closed." } } : {}),
      links: {
        actions: [
          { type: "transaction", label: "Vouch 10 tUSDC", href: `${base}&amount=10` },
          { type: "transaction", label: "Vouch 25 tUSDC", href: `${base}&amount=25` },
          { type: "transaction", label: "Vouch", href: `${base}&amount={amount}`, parameters: [{ type: "number", name: "amount", label: "tUSDC amount (1-200)", required: true, min: 1, max: 200 }] },
        ],
      },
    });
  } catch (e) {
    return actionJson({ message: (e as Error).message }, 400);
  }
}

export async function OPTIONS() {
  return new Response(null, { headers: ACTION_HEADERS });
}

export async function POST(req: Request) {
  try {
    const { u, c, m, name } = await load(req);
    const amount = Number(u.searchParams.get("amount"));
    if (!(amount >= 1 && amount <= 200)) throw new Error("Amount must be between 1 and 200 tUSDC.");
    const body = await req.json();
    const account = new PublicKey(body.account);
    const circle = new PublicKey(c.pda);
    const ata = getAssociatedTokenAddressSync(MINT, account);
    const tx = new Transaction();
    const admin = adminKey();
    let bal = 0;
    try {
      bal = Number((await getAccount(conn, ata)).amount) / 1e6;
    } catch {}
    let gift = 0;
    if (bal < amount) {
      gift = Math.max(50, amount);
      tx.add(createAssociatedTokenAccountIdempotentInstruction(account, ata, account, MINT));
      tx.add(createMintToInstruction(MINT, ata, admin.publicKey, toUnits(gift).toNumber()));
    }
    tx.add(
      await programAs(admin)
        .methods.vouch(toUnits(amount))
        .accounts({ trader: account, circle, market: marketPda(circle, new PublicKey(m.member)), mint: MINT, vault: vaultPda(circle), traderToken: ata, tokenProgram: TOKEN_PROGRAM_ID })
        .instruction()
    );
    tx.feePayer = account;
    tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
    if (gift) tx.partialSign(admin);
    return actionJson({
      type: "transaction",
      transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
      message: `You vouched ${amount} tUSDC for ${name}${gift ? ` (includes a ${gift} tUSDC devnet gift)` : ""}.`,
    });
  } catch (e) {
    return actionJson({ message: programError(e) }, 400);
  }
}
