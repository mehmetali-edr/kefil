"use client";
import { useState } from "react";
import { explorer, reputationPda, requiredStake, type ReputationView } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { Avatar, Medal, Toast, nameOf } from "@/components/Bits";
import { PublicKey } from "@solana/web3.js";
import { useActor } from "@/lib/actor";
import { FriendsPanel } from "@/components/Friends";
import { AutoPayCard } from "@/components/AutoPay";

function Badge({ name, rep, wallet }: { name: string; rep?: ReputationView; wallet: string }) {
  const completed = rep?.completed ?? 0;
  const defaults = rep?.defaults ?? 0;
  const factor = requiredStake(100, rep) / 100;
  const title = defaults > 0 ? "Defaulted" : completed >= 2 ? "Trusted saver" : completed === 1 ? "Circle finisher" : rep ? "Member" : "No record yet";
  return (
    <div className={`card badge ${defaults ? "bad" : ""}`}>
      <Medal ok={!defaults} />
      <div className="row" style={{ justifyContent: "center", gap: 8 }}>
        <Avatar name={name} size="sm" /> <b style={{ fontSize: 17 }}>{name}</b>
      </div>
      <div className={defaults ? "no" : "gold"} style={{ fontWeight: 800, marginTop: 4 }}>
        {title}
      </div>
      <div className="row" style={{ justifyContent: "space-around", marginTop: 14 }}>
        <div className="stat">
          <b>{rep?.joined ?? 0}</b>
          <span>joined</span>
        </div>
        <div className="stat">
          <b className="yes">{completed}</b>
          <span>completed</span>
        </div>
        <div className="stat">
          <b className={defaults ? "no" : ""}>{defaults}</b>
          <span>defaults</span>
        </div>
      </div>
      <p className="note" style={{ marginTop: 12 }}>
        Next self-stake: <b className={factor > 1 ? "no" : factor < 1 ? "yes" : ""}>{factor === 1 ? "standard" : factor > 1 ? `×${factor} (default on record)` : `${Math.round(factor * 100)}% of minimum`}</b>
      </p>
      <a className="note" href={explorer("address", rep?.pda ?? reputationPda(new PublicKey(wallet)).toBase58())} target="_blank" rel="noreferrer">
        Soulbound record ↗
      </a>
    </div>
  );
}

export default function Profile() {
  const { state } = useChain();
  const { actor } = useActor();
  const publicKey = actor?.publicKey;
  const [toast, setToast] = useState<{ text: string; sig?: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const me = publicKey?.toBase58();

  async function faucet() {
    if (!me) return;
    setBusy(true);
    try {
      const r = await fetch("/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: me }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      await refreshChain();
      setToast({ text: "500 tUSDC sent to your wallet.", sig: j.sig });
    } catch (e) {
      setToast({ text: (e as Error).message, err: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="section-title" style={{ marginTop: 10 }}>
        <div>
          <div className="eyebrow">Soulbound reputation</div>
          <h2>Trust badges</h2>
          <p className="muted" style={{ maxWidth: 640, marginTop: 6 }}>
            Every wallet has one Reputation account owned by the Kefil program. It has no transfer instruction, so it cannot be sold or moved. Completing a circle halves the next required self-stake (down to a quarter); a default doubles it.
          </p>
        </div>
      </div>
      {me && (
        <div className="card pad row between wrap" style={{ marginBottom: 20 }}>
          <div>
            <b>{actor?.kind === "guest" ? "Your guest wallet" : "Your wallet"}</b> <span className="mono muted">{me}</span>
            <p className="note">Need test money? The faucet sends 500 tUSDC (mock USDC) and a little devnet SOL for fees.</p>
          </div>
          <button className="btn" disabled={busy} onClick={faucet}>
            {busy ? <span className="spinner" /> : null} Get 500 tUSDC
          </button>
        </div>
      )}
      <AutoPayCard />
      <FriendsPanel state={state} />
      <div className="badges">
        {me && <Badge name="You" wallet={me} rep={state?.reputations.find((r) => r.wallet === me)} />}
        {state &&
          Object.keys(state.people).map((w) => <Badge key={w} name={nameOf(state, w)} wallet={w} rep={state.reputations.find((r) => r.wallet === w)} />)}
      </div>
      <Toast msg={toast} onClose={() => setToast(null)} />
    </>
  );
}
