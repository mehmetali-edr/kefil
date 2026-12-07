import { getGoldPrice } from "@/lib/gold/coingecko";
import { readGold } from "@/lib/gold/registry";
import { getState } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const local = readGold();
  // Gold circles opened with a calendar carry their grams in the on-chain schedule memo.
  const s = await getState().catch(() => null);
  const fromMemo = Object.entries(s?.schedules ?? {})
    .filter(([id, x]) => x.gold && !local.some((g) => g.id === Number(id)))
    .map(([id, x]) => ({ id: Number(id), grams: x.gold!.grams, usdPerGramAtCreate: x.gold!.usdPerGram, createdAt: 0 }));
  return Response.json({ price: await getGoldPrice(), circles: [...local, ...fromMemo] });
}
