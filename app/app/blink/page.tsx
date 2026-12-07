"use client";
// In-app Blink renderer: reads the Solana Action (GET), asks the API for the
// transaction (POST) and has the connected wallet sign it. Same flow dial.to uses.
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Transaction } from "@solana/web3.js";
import { dialUrl } from "@/lib/actions";
import { refreshChain } from "@/lib/useChain";
import { fundGuest, useActor } from "@/lib/actor";
import { Toast } from "@/components/Bits";

type Act = { label: string; href: string; parameters?: { name: string; label: string }[] };
type Meta = { icon: string; title: string; description: string; disabled?: boolean; error?: { message: string }; links: { actions: Act[] } };

function BlinkInner() {
  const q = useSearchParams();
  const url = `/api/actions/vouch?circle=${q.get("circle")}&member=${q.get("member")}`;
  const [meta, setMeta] = useState<Meta | null>(null);
  const [amt, setAmt] = useState("15");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState<{ text: string; sig?: string; err?: boolean } | null>(null);
  const { actor, becomeGuest } = useActor();
  const publicKey = actor?.publicKey;
  useEffect(() => {
    fetch(url).then((r) => r.json()).then(setMeta);
  }, [url]);

  async function run(a: Act) {
    if (!actor || !publicKey) return setToast({ text: "Connect a wallet (top right) or continue as guest first.", err: true });
    setBusy(a.label);
    try {
      const r = await fetch(a.href.replace("{amount}", amt), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: publicKey.toBase58() }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message);
      const tx = Transaction.from(Buffer.from(j.transaction, "base64"));
      const sig = await actor.sendTx(tx);
      await refreshChain();
      setToast({ text: j.message, sig });
      fetch(url).then((r) => r.json()).then(setMeta);
    } catch (e) {
      setToast({ text: (e as Error).message, err: true });
    } finally {
      setBusy("");
    }
  }

  if (!meta) return <div className="empty">Loading the Action…</div>;
  const abs = typeof window !== "undefined" ? window.location.origin + url : url;
  return (
    <div style={{ maxWidth: 480, margin: "10px auto" }} className="col">
      <div className="eyebrow">Blink preview · Solana Action</div>
      <div className="card" style={{ overflow: "hidden" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={meta.icon} alt="" style={{ width: "100%", display: "block" }} />
        <div className="pad col" style={{ gap: 10 }}>
          <span className="note">{typeof window !== "undefined" ? window.location.host : ""}</span>
          <h3 style={{ fontSize: 20 }}>{meta.title}</h3>
          <p className="note">{meta.description}</p>
          {meta.error && <div className="warn-box">{meta.error.message}</div>}
          {!actor && (
            <button
              className="btn ghost"
              disabled={!!busy}
              onClick={async () => {
                setBusy("guest");
                try {
                  await fundGuest(becomeGuest().publicKey);
                  setToast({ text: "Guest wallet ready with 500 test tUSDC." });
                } catch (e) {
                  setToast({ text: (e as Error).message, err: true });
                } finally {
                  setBusy("");
                }
              }}
            >
              {busy === "guest" ? <span className="spinner" /> : null} No wallet? Continue as guest
            </button>
          )}
          <div className="row">
            {meta.links.actions.filter((a) => !a.parameters).map((a) => (
              <button key={a.label} className="btn yes" style={{ flex: 1 }} disabled={meta.disabled || !!busy} onClick={() => run(a)}>
                {busy === a.label ? <span className="spinner" /> : null} {a.label}
              </button>
            ))}
          </div>
          {meta.links.actions.filter((a) => a.parameters).map((a) => (
            <div className="row" key={a.label}>
              <input className="input" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder={a.parameters![0].label} />
              <button className="btn" disabled={meta.disabled || !!busy} onClick={() => run(a)}>{a.label}</button>
            </div>
          ))}
        </div>
      </div>
      <a className="note gold" href={dialUrl(abs)} target="_blank" rel="noreferrer">Open on dial.to ↗ (works once the app is publicly hosted)</a>
      <Toast msg={toast} onClose={() => setToast(null)} />
    </div>
  );
}

export default function BlinkPage() {
  return (
    <Suspense>
      <BlinkInner />
    </Suspense>
  );
}
