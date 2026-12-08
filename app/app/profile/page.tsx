"use client";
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
  const [q, setQ] = useState("");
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
      <div className="rp-topbar">
        <label className="rp-search">
          <svg viewBox="0 0 24 24" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
          <input placeholder="Search friends…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {actor && bal && (
          <span className="rp-balpill" title={me}>
            <span className="rp-sol" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <b>{fmt(bal.usdc)} tUSDC</b>
            <span>{bal.sol.toFixed(2)} SOL</span>
          </span>
        )}
      </div>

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
  const beads = [0, 1, 2, 3, 4].map((i) => {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    return { x: 128 + Math.cos(a) * 9, y: 124 + Math.sin(a) * 9, r: i === 0 ? 2.6 : 1.9 };
  });
  return (
    <div className="rp-wallet-art" aria-hidden>
      <svg viewBox="0 0 260 200">
        <defs>
          <linearGradient id="rp-leather" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3a3a44" />
            <stop offset=".5" stopColor="#1b1b22" />
            <stop offset="1" stopColor="#0d0d12" />
          </linearGradient>
          <linearGradient id="rp-flap" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2c2c35" />
            <stop offset="1" stopColor="#121218" />
          </linearGradient>
          <radialGradient id="rp-coin" cx=".35" cy=".3" r=".9">
            <stop offset="0" stopColor="#fff6d8" />
            <stop offset=".5" stopColor="#efc978" />
            <stop offset="1" stopColor="#b47c26" />
          </radialGradient>
          <radialGradient id="rp-wglow">
            <stop offset="0" stopColor="#f3d48e" stopOpacity=".65" />
            <stop offset="1" stopColor="#f3d48e" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="rp-emb" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe3a8" />
            <stop offset="1" stopColor="#e89a4c" />
          </linearGradient>
        </defs>
        <ellipse cx="130" cy="110" rx="125" ry="90" fill="url(#rp-wglow)" />
        <path className="rp-swirl" d="M20 150c40-60 90 20 140-30s70-40 90-10" />
        <path className="rp-swirl" d="M30 60c50 30 80-30 130 0s60 40 80 10" />
        <ellipse cx="128" cy="178" rx="78" ry="9" fill="#5a3c0c" opacity=".2" />
        <rect x="52" y="62" width="152" height="108" rx="18" fill="url(#rp-leather)" />
        <rect x="58" y="68" width="140" height="96" rx="14" fill="none" stroke="#c9a25a" strokeOpacity=".55" strokeDasharray="4 4" />
        <path d="M52 92h152v26a10 10 0 0 1-10 10h-56l-12 12-12-12H62a10 10 0 0 1-10-10z" fill="url(#rp-flap)" />
        <circle cx="128" cy="124" r="15" fill="#141a2e" stroke="#e2c27d" strokeWidth="2" />
        <circle cx="128" cy="124" r="9" fill="none" stroke="url(#rp-emb)" strokeWidth="1.2" opacity=".6" />
        {beads.map((b, i) => (
          <circle key={i} cx={b.x} cy={b.y} r={b.r} fill="url(#rp-emb)" />
        ))}
        <circle cx="128" cy="124" r="3.2" fill="url(#rp-emb)" />
        <g className="rp-float">
          <circle cx="58" cy="44" r="20" fill="url(#rp-coin)" stroke="#fff0c4" />
          <path d="M49 38h16l-3 3H46zM49 44h16l-3 3H46zM52 50h16l-3 3H49z" fill="#7a4f12" opacity=".75" />
        </g>
        <g className="rp-float d2">
          <circle cx="214" cy="52" r="15" fill="url(#rp-coin)" stroke="#fff0c4" />
          <path d="M207 47h12l-2 2.5h-12zM207 52h12l-2 2.5h-12zM209 57h12l-2 2.5h-12z" fill="#7a4f12" opacity=".75" />
        </g>
        <g className="rp-float d3">
          <circle cx="228" cy="134" r="11" fill="url(#rp-coin)" stroke="#fff0c4" />
        </g>
        <path d="M30 100l3 7 7 3-7 3-3 7-3-7-7-3 7-3z M236 92l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2z" fill="#e2b95e" />
      </svg>
    </div>
  );
}
