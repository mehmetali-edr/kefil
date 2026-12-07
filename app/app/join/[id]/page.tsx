"use client";
// One-tap invite: open the link (or scan the QR), see the gün (calendar,
// installment, members, your stake), then join with a wallet or a guest wallet.
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MINT, explorer, requiredStake } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { fundGuest, guestName, setGuestName, useActor } from "@/lib/actor";
import { joinIx, nameMemo } from "@/lib/clientIx";
import { periodLabel } from "@/lib/schedule";
import { Avatar, nameOf } from "@/components/Bits";
import { GunCalendar } from "@/components/Schedule";
import { VouchForMe } from "@/components/Invite";

export default function JoinPage() {
  const { id } = useParams<{ id: string }>();
  const { state } = useChain();
  const { connection } = useConnection();
  const { actor, becomeGuest } = useActor();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [sig, setSig] = useState("");
  const [bal, setBal] = useState<number | null>(null);
  useEffect(() => setName(guestName()), []);

  const c = state?.circles.find((x) => x.id === Number(id));
  const me = actor?.publicKey.toBase58();
  useEffect(() => {
    if (!actor) return;
    getAccount(connection, getAssociatedTokenAddressSync(MINT, actor.publicKey))
      .then((a) => setBal(Number(a.amount) / 1e6))
      .catch(() => setBal(0));
  }, [actor, connection, sig, busy]);

  if (!state) return <div className="empty">Reading the gün from devnet…</div>;
  if (!c) return <div className="empty">This gün was not found. <Link className="gold" href="/circles">All circles</Link></div>;
  const sch = state.schedules?.[c.id];
  const rep = me ? state.reputations.find((r) => r.wallet === me) : undefined;
  const stake = requiredStake(c.minStake, rep);
  const joined = !!me && c.members.includes(me);
  const full = c.members.length >= c.maxMembers;
  const need = stake + c.contribution;

  async function join() {
    if (!actor || !c) return;
    setBusy("join");
    setErr("");
    try {
      if (actor.kind === "guest" && (bal ?? 0) < stake) await fundGuest(actor.publicKey);
      const ixs = [await joinIx(connection, actor.publicKey, c, stake)];
      if (name.trim() && !state?.people[me!]) ixs.push(nameMemo(actor.publicKey, name.trim()));
      setSig(await actor.send(ixs));
      await refreshChain();
    } catch (e) {
      const m = (e as Error).message;
      setErr(/0x1\b|insufficient/i.test(m) ? "Not enough tUSDC or SOL. Tap “Get test money” and try again." : m);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="join-page">
      <div className="card pad join-hero">
        <div className="eyebrow">You&apos;re invited to a gün</div>
        <h1 className="serif" style={{ fontSize: 44, lineHeight: 1.05 }}>
          {c.name}
        </h1>
        <p className="muted">
          {sch?.gold ? `${sch.gold.grams} g gold (${c.contribution} tUSDC)` : `${c.contribution} tUSDC`} {sch ? periodLabel(sch) : "each round"} · {c.maxMembers} members · pot{" "}
          {Math.round(c.contribution * c.maxMembers)} tUSDC{sch?.place ? ` · ${sch.place}` : ""}
        </p>
        <div className="row wrap" style={{ gap: 8, margin: "10px 0" }}>
          {c.members.map((w) => (
            <span key={w} className="row" style={{ gap: 6 }}>
              <Avatar name={nameOf(state, w)} /> <span className="note">{nameOf(state, w)}</span>
            </span>
          ))}
          {Array.from({ length: c.maxMembers - c.members.length }).map((_, i) => (
            <span key={i} className="seat-empty">
              open seat
            </span>
          ))}
        </div>
        <p className="note">
          Each member puts a self-stake on themselves when they join. It opens the YES side of their trust market and comes back with a share of the
          pool if they pay every round. Friends can vouch to raise your trust; the payout order is set by trust when the gün starts.
        </p>
      </div>

      <div className="card pad join-box">
        {c.state !== "open" ? (
          <p>
            This gün has already started. <Link className="gold" href={`/circle/${c.id}`}>See it live →</Link>
          </p>
        ) : joined ? (
          <div className="col" style={{ gap: 10 }}>
            <b className="yes">✓ You&apos;re in.</b>
            {sig && (
              <a className="note gold" href={explorer("tx", sig)} target="_blank" rel="noreferrer">
                Join transaction ↗
              </a>
            )}
            <p className="note">Raise your trust before the order is locked: ask friends to vouch for you.</p>
            <VouchForMe circle={c.id} member={me!} name={state.people[me!] ?? (name || "me")} />
            <Link className="btn ghost" href={`/circle/${c.id}`}>
              Open the gün
            </Link>
          </div>
        ) : full ? (
          <p>All seats are taken.</p>
        ) : (
          <div className="col" style={{ gap: 12 }}>
            <div className="eyebrow">Join</div>
            <div className="row between">
              <span>Your self-stake</span>
              <b>
                {stake} tUSDC {stake < c.minStake ? <span className="chip yes">reduced by your reputation</span> : stake > c.minStake ? <span className="chip no">doubled after a default</span> : null}
              </b>
            </div>
            <div className="row between note">
              <span>Then each round</span>
              <span>{c.contribution} tUSDC</span>
            </div>
            {!actor ? (
              <>
                <p className="note">Have Phantom? Connect it with “Select Wallet” at the top. No wallet? Use a guest wallet: it is created in this browser in one tap (devnet test money only).</p>
                <input className="input" placeholder="Your name (shown to the group)" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
                <button
                  className="btn"
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy("guest");
                    setErr("");
                    try {
                      if (name.trim()) setGuestName(name.trim());
                      const kp = becomeGuest();
                      await fundGuest(kp.publicKey);
                    } catch (e) {
                      setErr((e as Error).message);
                    } finally {
                      setBusy("");
                    }
                  }}
                >
                  {busy === "guest" ? <span className="spinner" /> : null} Continue as guest
                </button>
              </>
            ) : (
              <>
                <div className="row between note">
                  <span>
                    {actor.kind === "guest" ? "Guest wallet (this browser)" : "Your wallet"} · {me!.slice(0, 4)}…{me!.slice(-4)}
                  </span>
                  <span>{bal === null ? "…" : `${bal} tUSDC`}</span>
                </div>
                {actor.kind === "guest" && !state.people[me!] && (
                  <input className="input" placeholder="Your name (shown to the group)" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
                )}
                {bal !== null && bal < need && (
                  <button
                    className="btn ghost"
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy("fund");
                      setErr("");
                      try {
                        await fundGuest(actor.publicKey);
                      } catch (e) {
                        setErr((e as Error).message);
                      } finally {
                        setBusy("");
                      }
                    }}
                  >
                    {busy === "fund" ? <span className="spinner" /> : null} Get test money (500 tUSDC)
                  </button>
                )}
                <button className="btn" disabled={!!busy} onClick={join}>
                  {busy === "join" ? <span className="spinner" /> : null} Join with {stake} tUSDC stake
                </button>
              </>
            )}
            {err && <div className="warn-box">{err}</div>}
          </div>
        )}
      </div>
      <div style={{ gridColumn: "1 / -1" }}>
        <GunCalendar circle={c} state={state} />
      </div>
    </div>
  );
}
