"use client";
import { useSearch } from "@/lib/search";
import { useEffect, useState } from "react";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MINT, connection, explorer } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { Toast } from "@/components/Bits";
import { useActor } from "@/lib/actor";
import { FriendsPanel } from "@/components/Friends";
import { AutoPayCard } from "@/components/AutoPay";
import "./profile.css";

export default function Profile() {
  const { state } = useChain();
  const { actor } = useActor();
  const me = actor?.publicKey.toBase58();
  const [toast, setToast] = useState<{ text: string; sig?: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [q] = useSearch();
  const [bal, setBal] = useState<{ usdc: number; sol: number } | null>(null);
  const [top, setTop] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!actor) return;
    const conn = connection();
    let live = true;
    Promise.all([
      conn.getTokenAccountBalance(getAssociatedTokenAddressSync(MINT, actor.publicKey)).then((r) => r.value.uiAmount ?? 0).catch(() => 0),
      conn.getBalance(actor.publicKey).then((l) => l / 1e9).catch(() => 0),
    ]).then(([usdc, sol]) => live && setBal({ usdc, sol }));
    return () => {
      live = false;
    };
  }, [actor, tick]);

  useEffect(() => {
    const on = () => setTop(window.scrollY > 600);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  async function faucet() {
    if (!me) return;
    setBusy(true);
    try {
      const r = await fetch("/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: me }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      await refreshChain();
      setTick((t) => t + 1);
      setToast({ text: "500 tUSDC sent to your wallet.", sig: j.sig });
    } catch (e) {
      setToast({ text: (e as Error).message, err: true });
    } finally {
      setBusy(false);
    }
  }

  const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

  return (
    <div className="rp">
<section className="rp-card rp-wallet">
        <WalletArt />
        <div className="rp-wallet-main">
          <div className="rp-wallet-title">
            <h1>Your wallet</h1>
            {actor ? (
              <span className={`rp-conn ${actor.kind}`}>
                <i /> {actor.kind === "guest" ? "Guest" : "Connected"}
              </span>
            ) : (
              <span className="rp-conn off">
                <i /> Not connected
              </span>
            )}
          </div>
          {actor && me ? (
            <>
              <div className="rp-balance">
                <strong>{bal ? fmt(bal.usdc) : "…"}</strong>
                <span>tUSDC</span>
                <em>{bal ? `${bal.sol.toFixed(3)} SOL` : ""}</em>
              </div>
              <div className="rp-addr">
                <span className="mono">
                  {me.slice(0, 6)}…{me.slice(-6)}
                </span>
                <a href={explorer("address", me)} target="_blank" rel="noreferrer" aria-label="Open in Solana explorer" title="Open in Solana explorer">
                  <svg viewBox="0 0 24 24" aria-hidden>
                    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                  </svg>
                </a>
              </div>
              <p className="rp-muted">Need test money? The faucet sends 500 tUSDC (mock USDC) and a little devnet SOL for fees.</p>
            </>
          ) : (
            <p className="rp-muted">Connect a wallet (top right) or continue as guest in the Friends card below. Meanwhile you see a demo persona&apos;s friends.</p>
          )}
        </div>
        {actor && me && (
          <div className="rp-wallet-ctas">
            <a className="rp-outline-pill" href={explorer("address", me)} target="_blank" rel="noreferrer">
              View wallet <span aria-hidden>→</span>
            </a>
            <button className="rp-gold-btn" disabled={busy} onClick={faucet}>
              {busy ? <span className="spinner" /> : null} Get 500 tUSDC
            </button>
          </div>
        )}
      </section>

      <AutoPayCard />
      <FriendsPanel state={state} filter={q} />

      {top && (
        <button className="rp-backtop" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Back to top">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
          </svg>
        </button>
      )}
      <Toast msg={toast} onClose={() => setToast(null)} />
    </div>
  );
}

function WalletArt() {
  return (
    <div className="rp-wallet-art" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/art/wallet.webp" alt="" aria-hidden className="rp-art-img" width={433} height={157} decoding="async" />
    </div>
  );
}
