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
  return (
    <div className="card pad autopay" style={{ marginBottom: 20 }}>
      <div className="row between wrap" style={{ gap: 12 }}>
        <div style={{ maxWidth: 640 }}>
          <div className="eyebrow">Auto-pay agent</div>
          <h3 style={{ fontSize: 22 }}>Never miss an installment</h3>
          <p className="note">
            Give Kefil&apos;s auto-pay agent a spending cap on your own wallet (a standard SPL <i>approve</i>). When an installment is due, the agent pays it
            with <span className="mono">contribute_for</span>. The payment counts for you: your market, your reputation. The money stays in your wallet until then, the
            token program enforces the cap, and you can revoke it at any time.
          </p>
          {info && <p className="note mono">Agent: <a className="gold" href={explorer("address", info.agent)} target="_blank" rel="noreferrer">{info.agent.slice(0, 6)}…{info.agent.slice(-4)} ↗</a></p>}
        </div>
        <div className="col" style={{ gap: 8, minWidth: 260 }}>
          {!actor ? (
            <p className="note">Connect a wallet or continue as guest (Friends section below) to turn on auto-pay.</p>
          ) : (
            <>
              <div className="row between">
                <span>Status</span>
                <b className={on ? "yes" : ""}>{on ? "ON" : other ? "another delegate is set" : "off"}</b>
              </div>
              <div className="row between">
                <span>Allowance left</span>
                <b>{al ? `${al.amount} tUSDC` : "…"}</b>
              </div>
              {!!info?.due?.length && (
                <div className="note">Due now: {info.due.map((d) => `${d.amount} tUSDC in ${d.name}`).join(", ")}</div>
              )}
              <div className="row" style={{ gap: 8 }}>
                <input className="input" type="number" min={10} step={10} value={cap} onChange={(e) => setCap(Math.max(0, Number(e.target.value)))} style={{ width: 110 }} aria-label="Cap in tUSDC" />
                <button className="btn" disabled={!!busy || cap <= 0} onClick={() => run("on")}>
                  {busy === "on" ? <span className="spinner" /> : null} {on ? "Change cap" : "Turn on"}
                </button>
              </div>
              {(on || other) && (
                <button className="btn ghost" disabled={!!busy} onClick={() => run("off")}>
                  {busy === "off" ? <span className="spinner" /> : null} Revoke
                </button>
              )}
              {on && !!info?.due?.length && (
                <button className="btn ghost" disabled={!!busy} onClick={() => run("pay")}>
                  {busy === "pay" ? <span className="spinner" /> : null} Let the agent pay what is due now
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {msg && (
        <div className={msg.err ? "warn-box" : "note yes"} style={{ marginTop: 10 }}>
          {msg.text}{" "}
          {msg.sig && (
            <a className="gold" href={explorer("tx", msg.sig)} target="_blank" rel="noreferrer">
              tx ↗
            </a>
          )}
        </div>
      )}
    </div>
  );
}
