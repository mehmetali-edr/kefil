"use client";
// Friends: add by link/QR, wallet address or name; requests need the other
// side to accept (two signed memos = friends). Each friend shows their trust
// score and badge, with a one-tap vouch and "start a gün with friends".
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import type { ChainState } from "@/lib/chain";
import type { FriendCard, Friends } from "@/lib/friends";
import { fundGuest, guestName, setGuestName, useActor, type Actor } from "@/lib/actor";
import { friendIxs } from "@/lib/clientIx";
import { Avatar, nameOf } from "./Bits";
import { ShareRow, useQr } from "./Invite";

const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DEMO = ["Ali", "Ayşe", "Can", "Deniz", "Ece", "Selin", "Mert", "Zeynep", "Burak"];

export function useFriends(wallet?: string) {
  const [data, setData] = useState<Friends | null>(null);
  const load = useCallback(
    async (fresh = false) => {
      if (!wallet) return setData(null);
      const r = await fetch(`/api/friends?wallet=${wallet}${fresh ? "&fresh=1" : ""}`);
      if (r.ok) setData(await r.json());
    },
    [wallet]
  );
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  return { data, reload: () => load(true) };
}

/** Send a friend request (or accept one): one memo signed by the sender. */
export async function addFriend(actor: Actor, to: string, myName?: string) {
  const sig = await actor.send(friendIxs(actor.publicKey, new PublicKey(to), myName));
  // Demo personas (Ali, Ayşe, …) accept right away; real people accept from their own Friends page.
  await fetch("/api/friends", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "persona-accept", from: actor.publicKey.toBase58(), to }) }).catch(() => {});
  return sig;
}

function Tier({ f }: { f: FriendCard }) {
  return <span className={`chip ${f.defaults ? "no" : f.completed ? "yes" : ""}`}>{f.tier}</span>;
}

function FriendRow({ f, pick, onPick, action }: { f: FriendCard; pick?: boolean; onPick?: () => void; action?: React.ReactNode }) {
  return (
    <div className={`friend ${pick ? "picked" : ""}`}>
      {onPick && <input type="checkbox" checked={!!pick} onChange={onPick} aria-label={`Pick ${f.name}`} />}
      <Avatar name={f.name} />
      <div className="col" style={{ gap: 2, minWidth: 0, flex: 1 }}>
        <Link className="name-link" href={`/passport/${f.wallet}`}>
          <b>{f.name}</b>
        </Link>
        <span className="note">
          <Tier f={f} /> {f.completed} finished · {f.defaults} default{f.defaults === 1 ? "" : "s"}
        </span>
      </div>
      <div className="friend-score" title="Kefil score (0–100)">
        <b>{f.score}</b>
        <span>score</span>
      </div>
      {action}
    </div>
  );
}

export function FriendsPanel({ state }: { state: ChainState | null }) {
  const { actor, becomeGuest } = useActor();
  const personas = useMemo(() => (state ? Object.entries(state.people).filter(([, n]) => DEMO.includes(n)).sort((a, b) => DEMO.indexOf(a[1]) - DEMO.indexOf(b[1])) : []), [state]);
  const [viewAs, setViewAs] = useState<string>("");
  const me = actor?.publicKey.toBase58();
  const wallet = me ?? viewAs ?? personas[0]?.[0];
  useEffect(() => {
    if (!me && !viewAs && personas.length) setViewAs(personas[0][0]);
  }, [me, viewAs, personas]);
  const { data, reload } = useFriends(wallet || undefined);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const readOnly = !me;
  const link = typeof window !== "undefined" && wallet ? `${location.origin}/friend/${wallet}` : "";
  const qr = useQr(link);
  const myName = me ? (state?.people[me] ?? guestName()) : "";

  const known = new Set([...(data?.friends ?? []), ...(data?.outgoing ?? [])].map((f) => f.wallet));
  const matches = useMemo(() => {
    const t = q.trim();
    if (!t || !state) return [];
    if (B58.test(t)) return t === wallet ? [] : [[t, state.people[t] ?? t.slice(0, 4) + "…" + t.slice(-4)] as [string, string]];
    return Object.entries(state.people)
      .filter(([w, n]) => w !== wallet && n.toLowerCase().includes(t.toLowerCase()))
      .slice(0, 6);
  }, [q, state, wallet]);

  async function send(to: string, label: string) {
    if (!actor) return;
    setBusy(to);
    setMsg(null);
    try {
      await addFriend(actor, to, myName || undefined);
      setMsg({ text: label });
      setQ("");
      await reload();
    } catch (e) {
      const m = (e as Error).message;
      setMsg({ text: /insufficient|0x1\b|no record of a prior credit/i.test(m) ? "Your wallet needs a little devnet SOL for the fee: use “Get 500 tUSDC” above." : m, err: true });
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="card pad friends" style={{ marginBottom: 20 }}>
      <div className="row between wrap" style={{ gap: 12 }}>
        <div>
          <div className="eyebrow">Friends</div>
          <h3 style={{ fontSize: 22 }}>{readOnly ? `${nameOf(state, wallet ?? "")}'s friends (demo view)` : "Your friends"}</h3>
          <p className="note" style={{ maxWidth: 560 }}>
            Altın günü happens between friends. Add people you trust, see their trust score at a glance, vouch for them in one tap and start a gün together.
            A friendship is two signed memos on Solana, one from each side.
          </p>
        </div>
        {readOnly && (
          <div className="col" style={{ gap: 6, alignItems: "flex-end" }}>
            <select className="input" value={viewAs} onChange={(e) => setViewAs(e.target.value)} style={{ width: 180 }}>
              {personas.map(([w, n]) => (
                <option key={w} value={w}>
                  View as {n}
                </option>
              ))}
            </select>
            <button
              className="btn"
              disabled={!!busy}
              onClick={async () => {
                setBusy("guest");
                try {
                  const n = prompt("Your name (shown to friends)", guestName()) ?? "";
                  if (n.trim()) setGuestName(n.trim());
                  await fundGuest(becomeGuest().publicKey);
                } catch (e) {
                  setMsg({ text: (e as Error).message, err: true });
                } finally {
                  setBusy("");
                }
              }}
            >
              {busy === "guest" ? <span className="spinner" /> : null} Get my own friend list
            </button>
            <span className="note">Connect a wallet, or continue as guest.</span>
          </div>
        )}
      </div>

      <div className="friends-grid">
        <div className="col" style={{ gap: 14 }}>
          <div className="row" style={{ gap: 14, alignItems: "flex-start" }}>
            <div className="qr small" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="col" style={{ gap: 8, minWidth: 0 }}>
              <b>{readOnly ? "Friend link" : "Your friend link"}</b>
              <span className="note">Anyone who opens it (or scans the QR) can add {readOnly ? nameOf(state, wallet ?? "") : "you"} in one tap.</span>
              <ShareRow url={link} text={`Add me as a friend on Kefil, the savings circle app:`} />
            </div>
          </div>
          {!readOnly && (
            <div className="col" style={{ gap: 8 }}>
              <b>Add a friend</b>
              <input className="input" placeholder="Name or wallet address" value={q} onChange={(e) => setQ(e.target.value)} />
              {matches.map(([w, n]) => (
                <div key={w} className="row between" style={{ gap: 8 }}>
                  <span className="row" style={{ gap: 8 }}>
                    <Avatar name={n} /> {n}
                  </span>
                  {known.has(w) ? (
                    <span className="note">{data?.friends.some((f) => f.wallet === w) ? "✓ friends" : "request sent"}</span>
                  ) : (
                    <button className="btn sm" disabled={!!busy} onClick={() => send(w, data?.incoming.some((f) => f.wallet === w) ? `You and ${n} are now friends.` : `Request sent to ${n}.`)}>
                      {busy === w ? <span className="spinner" /> : null} {data?.incoming.some((f) => f.wallet === w) ? "Accept" : "Add"}
                    </button>
                  )}
                </div>
              ))}
              {q.trim() && !matches.length && <span className="note">No one by that name. Paste a wallet address or share your friend link.</span>}
            </div>
          )}
          {msg && <div className={msg.err ? "warn-box" : "note yes"}>{msg.text}</div>}

          {!!data?.incoming.length && (
            <div className="col" style={{ gap: 8 }}>
              <b>Friend requests</b>
              {data.incoming.map((f) => (
                <FriendRow
                  key={f.wallet}
                  f={f}
                  action={
                    readOnly ? (
                      <span className="chip">waiting</span>
                    ) : (
                      <button className="btn sm" disabled={!!busy} onClick={() => send(f.wallet, `You and ${f.name} are now friends.`)}>
                        {busy === f.wallet ? <span className="spinner" /> : null} Accept
                      </button>
                    )
                  }
                />
              ))}
            </div>
          )}
          {!!data?.outgoing.length && (
            <div className="note">
              Waiting for: {data.outgoing.map((f) => f.name).join(", ")}
            </div>
          )}
          {!!data?.invites.length && (
            <div className="col" style={{ gap: 8 }}>
              <b>Gün invites from friends</b>
              {data.invites.map((i) => (
                <div key={i.circle + i.from} className="row between">
                  <span>
                    <b>{i.fromName}</b> invited you to <b>{i.circleName}</b>
                  </span>
                  <Link className="btn sm" href={`/join/${i.circle}`}>
                    See and join
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="col" style={{ gap: 8 }}>
          <div className="row between">
            <b>
              Friends {data ? `· ${data.friends.length}` : ""}
            </b>
            {!readOnly && !!data?.friends.length && <span className="note">Tick friends to start a gün together</span>}
          </div>
          {!data && <span className="note">Reading friendships from devnet…</span>}
          {data && !data.friends.length && <span className="note">No friends yet. Share the friend link, or add someone by name.</span>}
          {data?.friends.map((f) => (
            <FriendRow
              key={f.wallet}
              f={f}
              pick={picked.includes(f.wallet)}
              onPick={readOnly ? undefined : () => setPicked((p) => (p.includes(f.wallet) ? p.filter((x) => x !== f.wallet) : [...p, f.wallet].slice(0, 7)))}
              action={
                f.vouch ? (
                  <Link className="btn sm ghost" href={`/blink?circle=${f.vouch.circle}&member=${f.wallet}`} title={`Vouch for ${f.name} in ${f.vouch.circleName}`}>
                    Vouch
                  </Link>
                ) : (
                  <span className="note" title="Not in a running gün right now">
                    –
                  </span>
                )
              }
            />
          ))}
          {!readOnly && !!data?.friends.length && (
            <Link className={`btn ${picked.length ? "" : "ghost"}`} href={`/circles?with=${picked.join(",")}`} style={{ marginTop: 6 }}>
              {picked.length ? `Start a gün with ${picked.length} friend${picked.length > 1 ? "s" : ""}` : "Start a gün with friends"}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
