import { getGoldPrice } from "@/lib/gold/coingecko";
import { readGold } from "@/lib/gold/registry";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ price: await getGoldPrice(), circles: readGold() });
}
