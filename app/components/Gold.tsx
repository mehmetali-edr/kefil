"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { GoldCircle } from "@/lib/gold/registry";
import type { GoldPrice } from "@/lib/gold/coingecko";
import { refreshChain } from "@/lib/useChain";
import { Toast } from "./Bits";

export function useGold() {
  const [d, setD] = useState<{ price: GoldPrice; circles: GoldCircle[] } | null>(null);
  useEffect(() => {
    const load = () => fetch("/api/gold/price", { cache: "no-store" }).then((r) => r.json()).then(setD).catch(() => {});
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);
  return d;
}

const CG = (
  <a href="https://www.coingecko.com/en/coins/pax-gold" target="_blank" rel="noreferrer" className="note">
    Data by CoinGecko
  </a>
);

function Coin() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
      <defs>
        <linearGradient id="gold-bar" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff1c9" />
          <stop offset=".5" stopColor="#f3c06b" />
          <stop offset="1" stopColor="#a8642a" />
        </linearGradient>
      </defs>
      <path d="M5 24 L10 12 H24 L29 24 Z" fill="url(#gold-bar)" stroke="#7a4a1a" strokeWidth="1" />
      <path d="M12 15 H22" stroke="#fff4d6" strokeOpacity=".6" />
    </svg>
  );
}

/** Shown on a gold-indexed circle: grams, today's tUSDC value and the locked rate. */
export function GoldStrip({ circleId, contribution, members }: { circleId: number; contribution: number; members: number }) {
  const d = useGold();
  const g = d?.circles.find((c) => c.id === circleId);
  if (!d || !g) return null;
  const today = Math.round(g.grams * d.price.usdPerGram * 100) / 100;
  const diff = ((today - contribution) / contribution) * 100;
  return (
    <div className="card pad row wrap gold-strip" style={{ gap: 18 }}>
      <Coin />
      <div style={{ flex: 1, minWidth: 220 }}>
        <div className="eyebrow">Gold-indexed altın günü</div>
        <b style={{ fontSize: 18 }}>
          Installment: {g.grams} g gold · pot {g.grams * members} g
        </b>
        <p className="note">
          Locked at {contribution} tUSDC per round when the circle opened ({g.usdPerGramAtCreate.toFixed(2)} $/g). Today {g.grams} g ≈ <b className="gold">{today} tUSDC</b>{" "}
          <span className={diff >= 0 ? "yes" : "no"}>({diff >= 0 ? "+" : ""}{diff.toFixed(1)}%)</span>.
        </p>
      </div>
      <div className="col" style={{ alignItems: "flex-end", gap: 2 }}>
        <span className="note">Gold (PAXG) {d.price.usdPerGram.toFixed(2)} $/g{d.price.source !== "coingecko" ? ` · ${d.price.source}` : ""}</span>
        {CG}
      </div>
    </div>
  );
}

/** Opens a new gold-indexed circle on devnet. */
export function GoldCreator() {
  const d = useGold();
  const router = useRouter();
  const [grams, setGrams] = useState(1);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; sig?: string; err?: boolean } | null>(null);
  const usd = d ? Math.round(grams * d.price.usdPerGram * 100) / 100 : null;
  async function create() {
    setBusy(true);
    try {
      const r = await fetch("/api/gold/circle", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grams }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      await refreshChain();
      router.push(`/circle/${j.id}`);
    } catch (e) {
      setToast({ text: (e as Error).message, err: true });
      setBusy(false);
    }
  }
  return (
    <div className="card pad row wrap gold-strip" style={{ gap: 18, marginBottom: 20 }}>
      <Coin />
      <div style={{ flex: 1, minWidth: 240 }}>
        <div className="eyebrow">New · gold-indexed circle</div>
        <b style={{ fontSize: 18 }}>Save in grams of gold, like a real altın günü</b>
        <p className="note">The installment is fixed in gold and converted to tUSDC at the live CoinGecko price when the circle opens.</p>
      </div>
      <div className="seg">
        {[0.5, 1, 2, 5].map((g) => (
          <button key={g} className={grams === g ? "on" : ""} onClick={() => setGrams(g)}>
            {g} g
          </button>
        ))}
      </div>
      <div className="col" style={{ alignItems: "flex-end", gap: 4 }}>
        <button className="btn" disabled={busy || !d} onClick={create}>
          {busy ? <span className="spinner" /> : null} Open · {usd ?? "…"} tUSDC / round
        </button>
        <span className="note">
          {d ? `${d.price.usdPerGram.toFixed(2)} $/g · ` : ""}
          {CG}
        </span>
      </div>
      <Toast msg={toast} onClose={() => setToast(null)} />
    </div>
  );
}
