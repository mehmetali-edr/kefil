"use client";
// Auto-pay: let Kefil's auto-pay agent pay your installments from your own
// wallet, up to a cap you choose. It is a standard SPL `approve`: the money
// never leaves your wallet until an installment is due, the token program
// enforces the cap, and you can revoke it at any time.
import { useCallback, useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { createApproveCheckedInstruction, createRevokeInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MINT, explorer } from "@/lib/chain";
import { useActor } from "@/lib/actor";
import { refreshChain } from "@/lib/useChain";

type Info = { agent: string; allowance?: { delegate: string | null; amount: number; balance: number; on: boolean }; due?: { circle: number; name: string; amount: number }[] };

export function AutoPayCard() {
  const { actor } = useActor();
  const me = actor?.publicKey.toBase58();
  const [info, setInfo] = useState<Info | null>(null);
  const [cap, setCap] = useState(300);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ text: string; sig?: string; err?: boolean } | null>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/autopay${me ? `?wallet=${me}` : ""}`);
    if (r.ok) setInfo(await r.json());
  }, [me]);
  useEffect(() => {
    load();
  }, [load]);

  async function run(kind: "on" | "off" | "pay") {
    if (!actor || !info) return;
    setBusy(kind);
    setMsg(null);
    try {
      const mine = getAssociatedTokenAddressSync(MINT, actor.publicKey);
      if (kind === "on") {
        const sig = await actor.send([createApproveCheckedInstruction(mine, MINT, new PublicKey(info.agent), actor.publicKey, BigInt(Math.round(cap * 1e6)), 6)]);
        setMsg({ text: `Auto-pay on: the agent may spend up to ${cap} tUSDC from your wallet for installments.`, sig });
      } else if (kind === "off") {
        const sig = await actor.send([createRevokeInstruction(mine, actor.publicKey)]);
        setMsg({ text: "Auto-pay revoked. The agent can no longer spend anything from your wallet.", sig });
      } else {
        const r = await fetch("/api/autopay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: me }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        const paid = (j.results as { paid: boolean; sig?: string; reason: string }[]) ?? [];
        setMsg({ text: paid.length ? paid.map((x) => x.reason).join(" ") : "Nothing is due right now.", sig: paid.find((x) => x.sig)?.sig });
        await refreshChain();
      }
      await load();
    } catch (e) {
      setMsg({ text: (e as Error).message, err: true });
    } finally {
      setBusy("");
    }
  }

  const al = info?.allowance;
  const on = !!al?.on;
  const other = !!al?.delegate && !on;
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    if (on && al) setCap(Math.round(al.amount));
  }, [on, al]);
  return (
    <section className="rp-card rp-auto">
      <div className="rp-auto-art" aria-hidden>
        <CrownBot />
      </div>
      <div className="rp-auto-copy">
        <span className="rp-chip-gold">✦ Auto-pay agent</span>
        <h2>Never miss a turn, start auto-pay!</h2>
        <p>
          Give Kefil&apos;s auto-pay agent a spending limit on your own wallet (a standard SPL <i>approve</i>). When an installment is due it pays with{" "}
          <span className="mono">contribute_for</span>, credited to you. The money stays in your wallet until then, and you can revoke at any time.
        </p>
        {info && (
          <a className="rp-mini-link" href={explorer("address", info.agent)} target="_blank" rel="noreferrer">
            Agent {info.agent.slice(0, 6)}…{info.agent.slice(-4)} ↗
          </a>
        )}
      </div>
      <div className="rp-auto-ctl">
        {!actor ? (
          <p className="rp-muted">Connect a wallet or continue as guest (Friends below) to turn on auto-pay.</p>
        ) : (
          <>
            <div className="rp-kv">
              <span>Status</span>
              <b className={`rp-status ${on ? "on" : other ? "warn" : "off"}`}>
                <i /> {on ? "Active" : other ? "Other delegate" : "Off"}
              </b>
            </div>
            <label className="rp-kv rp-limit">
              <span>Spending limit</span>
              <span className="rp-input">
                <input type="number" min={10} step={10} value={cap} onChange={(e) => setCap(Math.max(0, Number(e.target.value)))} aria-label="Spending limit in tUSDC" />
                <em>tUSDC</em>
              </span>
            </label>
            <div className="rp-kv">
              <span>Allowance left on chain</span>
              <b>{al ? `${al.amount} tUSDC` : "…"}</b>
            </div>
            <button className="rp-navy" onClick={() => setEdit((e) => !e)} aria-expanded={edit}>
              {edit ? "Close" : "Edit"} <span aria-hidden>→</span>
            </button>
            {edit && (
              <div className="rp-auto-actions">
                <button className="btn" disabled={!!busy || cap <= 0} onClick={() => run("on")}>
                  {busy === "on" ? <span className="spinner" /> : null} {on ? `Set limit to ${cap} tUSDC` : `Turn on with ${cap} tUSDC`}
                </button>
                {(on || other) && (
                  <button className="btn ghost" disabled={!!busy} onClick={() => run("off")}>
                    {busy === "off" ? <span className="spinner" /> : null} Revoke
                  </button>
                )}
                {on && !!info?.due?.length && (
                  <button className="btn ghost" disabled={!!busy} onClick={() => run("pay")}>
                    {busy === "pay" ? <span className="spinner" /> : null} Pay what is due now
                  </button>
                )}
              </div>
            )}
            {!!info?.due?.length && <div className="rp-muted">Due now: {info.due.map((d) => `${d.amount} tUSDC in ${d.name}`).join(", ")}</div>}
          </>
        )}
      </div>
      {msg && (
        <div className={`rp-msg ${msg.err ? "warn-box" : "note yes"}`}>
          {msg.text}{" "}
          {msg.sig && (
            <a className="gold" href={explorer("tx", msg.sig)} target="_blank" rel="noreferrer">
              tx ↗
            </a>
          )}
        </div>
      )}
    </section>
  );
}

function CrownBot() {
  return (
    <svg viewBox="0 0 200 200">
      <defs>
        <radialGradient id="rp-bot" cx=".35" cy=".25" r=".9">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".6" stopColor="#f6ecd8" />
          <stop offset="1" stopColor="#d8bd85" />
        </radialGradient>
        <linearGradient id="rp-goldg" x1="0" x2="1">
          <stop offset="0" stopColor="#b47c26" />
          <stop offset=".5" stopColor="#f4d488" />
          <stop offset="1" stopColor="#a8701f" />
        </linearGradient>
        <radialGradient id="rp-botglow">
          <stop offset="0" stopColor="#f3d48e" stopOpacity=".7" />
          <stop offset="1" stopColor="#f3d48e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="110" r="90" fill="url(#rp-botglow)" />
      <ellipse cx="100" cy="186" rx="52" ry="8" fill="#5a3c0c" opacity=".18" />
      <g className="rp-float">
        <path d="M70 44 80 58 100 36 120 58 130 44 127 72H73z" fill="url(#rp-goldg)" stroke="#fff0c4" strokeWidth="1.5" />
        <circle cx="100" cy="36" r="4" fill="#fff3cf" />
        <rect x="52" y="70" width="96" height="74" rx="30" fill="url(#rp-bot)" stroke="#c9a25a" strokeWidth="2.5" />
        <rect x="66" y="86" width="68" height="40" rx="18" fill="#141a2e" />
        <circle cx="86" cy="105" r="7" fill="#6fe3c4" />
        <circle cx="114" cy="105" r="7" fill="#6fe3c4" />
        <path d="M90 117q10 6 20 0" stroke="#6fe3c4" strokeWidth="3" fill="none" strokeLinecap="round" />
        <rect x="40" y="96" width="12" height="24" rx="6" fill="url(#rp-goldg)" />
        <rect x="148" y="96" width="12" height="24" rx="6" fill="url(#rp-goldg)" />
        <rect x="72" y="146" width="56" height="30" rx="14" fill="url(#rp-bot)" stroke="#c9a25a" strokeWidth="2" />
        <circle cx="100" cy="161" r="7" fill="url(#rp-goldg)" />
      </g>
    </svg>
  );
}
