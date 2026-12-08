"use client";
import { useCallback, useEffect, useState } from "react";
import type { Candidate } from "@/lib/discover";
import { refreshChain, useChain } from "@/lib/useChain";
import { Avatar, Toast } from "./Bits";

export type Rec = Candidate & { stakeHere: number; why: string };

export function useDiscover(circleId?: number, version = "") {
  const [data, setData] = useState<{ ranking: Candidate[]; recommended: Rec[] } | null>(null);
  useEffect(() => {
    let stop = false;
    fetch(`/api/discover${circleId ? `?circle=${circleId}` : ""}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => !stop && !j.error && setData(j))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [circleId, version]);
  return data;
}

export function RisingChip({ why }: { why?: string }) {
  return (
    <span className="chip rising" title={why}>
      ▲ rising
    </span>
  );
}

/** Invite a wallet into an open circle. Demo personas accept on the spot (real join tx). */
export function InviteButton({ who, circleId, small }: { who: Candidate; circleId?: number; small?: boolean }) {
  const { state } = useChain();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; sig?: string; err?: boolean } | null>(null);
  const close = useCallback(() => setToast(null), []);
  const openCircles = (state?.circles ?? []).filter((c) => c.state === "open" && c.members.length < c.maxMembers && !c.members.includes(who.wallet));
  const persona = !!state?.people[who.wallet];

  async function invite(id: number) {
    setOpen(false);
    if (!persona) {
      await navigator.clipboard?.writeText(`${location.origin}/circle/${id}?invite=${who.wallet}`);
      setToast({ text: "Invite link copied. Send it to them." });
      return;
    }
    setBusy(true);
    try {
      const r = await fetch("/api/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ as: who.name, action: "join", circle: id }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      await refreshChain();
      setToast({ text: `${who.name} accepted and joined with a ${who.nextStake < 20 ? "reduced " : ""}self-stake.`, sig: j.sig });
    } catch (e) {
      setToast({ text: (e as Error).message, err: true });
    } finally {
      setBusy(false);
    }
  }

  if (who.defaults > 0) return <span className="note">Not recommended</span>;
  return (
    <div style={{ position: "relative" }}>
      <button
        className={`btn ${small ? "sm" : ""}`}
        disabled={busy || (!circleId && !openCircles.length)}
        onClick={() => (circleId ? invite(circleId) : setOpen((o) => !o))}
        title={!circleId && !openCircles.length ? "No open circle has a free seat" : undefined}
      >
        {busy ? <span className="spinner" /> : null} Invite to circle
      </button>
      {open && (
        <div className="card menu">
          {openCircles.map((c) => (
            <button key={c.id} onClick={() => invite(c.id)}>
              {c.name} <span className="note">{c.members.length}/{c.maxMembers}</span>
            </button>
          ))}
        </div>
      )}
      <Toast msg={toast} onClose={close} />
    </div>
  );
}

export function ScoreRing({ score }: { score: number }) {
  const C = 2 * Math.PI * 22;
  const color = score >= 70 ? "#5fd3a0" : score >= 40 ? "#f3c06b" : "#ff7a6b";
  return (
    <svg width="58" height="58" viewBox="0 0 58 58" aria-label={`Kefil score ${score}`}>
      <circle cx="29" cy="29" r="22" fill="none" stroke="rgba(20,26,46,.08)" strokeWidth="5" />
      <circle cx="29" cy="29" r="22" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(C * score) / 100} ${C}`} transform="rotate(-90 29 29)" />
      <text x="29" y="34" textAnchor="middle" fontSize="15" fontWeight="800" style={{ fill: "var(--text)" }}>
        {score}
      </text>
    </svg>
  );
}

export function RecommendedPanel({ circleId, minStake, version }: { circleId: number; minStake: number; version: string }) {
  const d = useDiscover(circleId, version);
  if (!d) return null;
  return (
    <div className="card pad col" style={{ gap: 12, borderColor: "rgba(243,192,107,.35)" }}>
      <div className="row between">
        <div>
          <div className="eyebrow">Recommended for this circle</div>
          <p className="note">Wallets whose on-chain reputation is rising. They are low-risk and need less self-stake.</p>
        </div>
        <span className="chip">Risk agent</span>
      </div>
      {!d.recommended.length && <p className="note">Nobody outside the circle qualifies yet.</p>}
      {d.recommended.map((r) => (
        <div key={r.wallet} className="rec">
          <Avatar name={r.name} />
          <div style={{ minWidth: 0 }}>
            <div className="row wrap" style={{ gap: 8 }}>
              <b>{r.name}</b>
              <span className="chip gold">{r.tier}</span>
              {r.rising && <RisingChip why={r.risingWhy} />}
              <span className="chip yes">stake {r.stakeHere}{r.stakeHere < minStake ? ` (not ${minStake})` : ""}</span>
            </div>
            <p className="note" style={{ marginTop: 4 }}>{r.why}</p>
          </div>
          <div className="row" style={{ gap: 10 }}>
            <ScoreRing score={r.score} />
            <InviteButton who={r} circleId={circleId} small />
          </div>
        </div>
      ))}
    </div>
  );
}
