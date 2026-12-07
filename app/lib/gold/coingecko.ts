// Gold price from CoinGecko (PAX Gold / Tether Gold, both 1 token = 1 troy oz).
// Standalone module: no Kefil imports, so it can be reused elsewhere.
// Cached 5 minutes in memory; falls back to the last good price, then a constant.
export const GRAMS_PER_OZ = 31.1034768;
export type GoldPrice = {
  usdPerOz: number;
  usdPerGram: number;
  change24h: number | null;
  source: "coingecko" | "cache" | "fallback";
  token: "pax-gold" | "tether-gold" | "none";
  at: number; // ms
  attribution: "Data by CoinGecko";
};

const FALLBACK_OZ = 3700;
let last: GoldPrice | null = null;

export async function getGoldPrice(maxAgeMs = 5 * 60_000): Promise<GoldPrice> {
  if (last && Date.now() - last.at < maxAgeMs && last.source === "coingecko") return last;
  try {
    const headers: Record<string, string> = { accept: "application/json" };
    if (process.env.COINGECKO_API_KEY) headers["x-cg-demo-api-key"] = process.env.COINGECKO_API_KEY;
    const r = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=pax-gold,tether-gold&vs_currencies=usd&include_24hr_change=true", {
      headers,
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`CoinGecko ${r.status}`);
    const j = await r.json();
    const token = j["pax-gold"]?.usd ? "pax-gold" : "tether-gold";
    const oz = Number(j[token]?.usd);
    if (!(oz > 0)) throw new Error("No gold price in response");
    last = {
      usdPerOz: oz,
      usdPerGram: oz / GRAMS_PER_OZ,
      change24h: j[token]?.usd_24h_change ?? null,
      source: "coingecko",
      token,
      at: Date.now(),
      attribution: "Data by CoinGecko",
    };
    return last;
  } catch (e) {
    console.warn("[gold]", (e as Error).message);
    if (last) return { ...last, source: "cache" };
    return { usdPerOz: FALLBACK_OZ, usdPerGram: FALLBACK_OZ / GRAMS_PER_OZ, change24h: null, source: "fallback", token: "none", at: Date.now(), attribution: "Data by CoinGecko" };
  }
}

/** USD (= tUSDC) for an installment of `grams` of gold, rounded to cents. */
export function gramsToUsd(grams: number, p: Pick<GoldPrice, "usdPerGram">) {
  return Math.round(grams * p.usdPerGram * 100) / 100;
}
