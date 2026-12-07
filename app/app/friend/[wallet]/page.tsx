"use client";
// Personal friend link: shows who it is (trust score, record) and adds them
// as a friend in one tap, with a wallet or a guest wallet.
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Passport } from "@/lib/passport";
import { useChain } from "@/lib/useChain";
import { fundGuest, guestName, setGuestName, useActor } from "@/lib/actor";
import { addFriend, useFriends } from "@/components/Friends";
import { Avatar } from "@/components/Bits";

export default function FriendPage() {
  const { wallet } = useParams<{ wallet: string }>();
  const { state } = useChain();
  const { actor, becomeGuest } = useActor();
  const me = actor?.publicKey.toBase58();
  const { data, reload } = useFriends(me);
  const [p, setP] = useState<Passport | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => setName(guestName()), []);
  useEffect(() => {
    fetch(`/api/passport?wallet=${wallet}`)
      .then((r) => r.json())
      .then((j) => !j.error && setP(j));
  }, [wallet]);

  const them = p?.name ?? state?.people[wallet] ?? wallet.slice(0, 4) + "…";
  const isFriend = data?.friends.some((f) => f.wallet === wallet);
  const sent = data?.outgoing.some((f) => f.wallet === wallet);
  const theyAsked = data?.incoming.some((f) => f.wallet === wallet);
  const s = p?.summary;

  async function add() {
    if (!actor) return;
    setBusy("add");
    setErr("");
    try {
      await addFriend(actor, wallet, (state?.people[me!] ?? name.trim()) || undefined);
      await reload();
    } catch (e) {
      const m = (e as Error).message;
      setErr(/insufficient|0x1\b|no record of a prior credit/i.test(m) ? "Your wallet needs a little devnet SOL for the fee. Get test money on the Reputation page." : m);
    } finally {
      setBusy("");
    }
  }

  return (
    <div style={{ maxWidth: 560, margin: "20px auto" }} className="col">
      <div className="card pad col" style={{ gap: 14, alignItems: "center", textAlign: "center" }}>
        <div className="eyebrow">Friend request</div>
        <Avatar name={them} size="lg" />
        <h1 className="serif" style={{ fontSize: 40 }}>
          {them}
        </h1>
        {s ? (
          <div className="row" style={{ gap: 18, justifyContent: "center" }}>
            <div className="stat">
              <b className="gold">{s.score}</b>
              <span>Kefil score</span>
            </div>
            <div className="stat">
              <b className="yes">{s.completed}</b>
              <span>güns finished</span>
            </div>
            <div className="stat">
              <b className={s.defaults ? "no" : ""}>{s.defaults}</b>
              <span>defaults</span>
            </div>
          </div>
        ) : (
          <p className="note">No savings record yet.</p>
        )}
        {s && <span className={`chip ${s.defaults ? "no" : s.completed ? "yes" : ""}`}>{s.tier}</span>}
        <Link className="note gold" href={`/passport/${wallet}`}>
          Full trust passport →
        </Link>

        {me === wallet ? (
          <p className="note">This is your own friend link. Send it to people you want to save with.</p>
        ) : isFriend ? (
          <>
            <b className="yes">✓ You and {them} are friends</b>
            <Link className="btn" href="/profile">
              Your friends
            </Link>
          </>
        ) : sent ? (
          <p className="note">Request sent. You become friends when {them} adds you back.</p>
        ) : actor ? (
          <>
            {actor.kind === "guest" && !state?.people[me!] && <input className="input" placeholder="Your name (shown to friends)" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />}
            <button className="btn" disabled={!!busy || !data} onClick={add}>
              {busy === "add" ? <span className="spinner" /> : null} {theyAsked ? `Accept ${them}'s request` : `Add ${them} as a friend`}
            </button>
          </>
        ) : (
          <>
            <p className="note">Have Phantom? Connect it with “Select Wallet” at the top. No wallet? Continue as a guest: a devnet wallet is created in this browser.</p>
            <input className="input" placeholder="Your name (shown to friends)" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
            <button
              className="btn"
              disabled={!!busy}
              onClick={async () => {
                setBusy("guest");
                setErr("");
                try {
                  if (name.trim()) setGuestName(name.trim());
                  await fundGuest(becomeGuest().publicKey);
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
        )}
        {err && <div className="warn-box">{err}</div>}
      </div>
    </div>
  );
}
