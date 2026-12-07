// Opens a gold-indexed circle: the installment is fixed in grams of gold and
// converted to tUSDC at the live CoinGecko price when the circle is created.
import { BN } from "@anchor-lang/core";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { MINT, toUnits } from "@/lib/chain";
import { getGoldPrice, gramsToUsd } from "@/lib/gold/coingecko";
import { addGold } from "@/lib/gold/registry";
import { adminKey, programAs, sendIxs } from "@/lib/server";
import { programError } from "@/lib/errors";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const grams = Number(b.grams);
  if (![0.5, 1, 2, 5].includes(grams)) return Response.json({ error: "Pick 0.5, 1, 2 or 5 grams" }, { status: 400 });
  const members = Math.min(8, Math.max(3, Number(b.members) || 5));
  try {
    const price = await getGoldPrice();
    const usd = gramsToUsd(grams, price);
    const id = Math.floor(Date.now() / 1000);
    const name = String(b.name || `Altın Günü · ${grams} g gold`).slice(0, 48);
    const admin = adminKey();
    const ix = await programAs(admin)
      .methods.createCircle(new BN(id), toUnits(usd), members, new BN(7 * 86400), new BN(86400), toUnits(20), name)
      .accounts({ admin: admin.publicKey, mint: MINT, tokenProgram: TOKEN_PROGRAM_ID })
      .instruction();
    const sig = await sendIxs([ix], [admin]);
    addGold({ id, grams, usdPerGramAtCreate: price.usdPerGram, createdAt: Date.now() });
    return Response.json({ id, sig, usd, price });
  } catch (e) {
    return Response.json({ error: programError(e) }, { status: 500 });
  }
}
