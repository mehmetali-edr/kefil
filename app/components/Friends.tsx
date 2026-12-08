"use client";
// Friends: add by link/QR, wallet address or name; requests need the other
// side to accept (two signed memos = friends). Each friend shows their trust
// score and badge, with a one-tap vouch and "start a gün with friends".
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { requiredStake, type ChainState, type ReputationView } from "@/lib/chain";
import type { FriendCard, Friends } from "@/lib/friends";
import { fundGuest, guestName, setGuestName, useActor, type Actor } from "@/lib/actor";
import { friendIxs } from "@/lib/clientIx";
import { Avatar, nameOf } from "./Bits";
import { useQr } from "./Invite";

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

export function FriendsPanel({ state, filter = "" }: { state: ChainState | null; filter?: string }) {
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

  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const share = async () => {
    const text = "Add me as a friend on Kefil, the savings circle app:";
    if (navigator.share) await navigator.share({ title: "Kefil", text, url: link }).catch(() => {});
    else copy();
  };
  const owner = readOnly ? nameOf(state, wallet ?? "") : "You";
  const active = data?.friends.filter((f) => f.vouch).length ?? 0;
  const term = filter.trim().toLowerCase();
  const people: Medalist[] = [
    ...(wallet ? [{ wallet, name: owner, self: true, vouch: null as FriendCard["vouch"] }] : []),
    ...(data?.friends ?? []).map((f) => ({ wallet: f.wallet, name: f.name, self: false, vouch: f.vouch })),
  ].filter((p) => !term || p.name.toLowerCase().includes(term));
  const reps = people.map((p) => state?.reputations.find((r) => r.wallet === p.wallet));
  const lead = reps.reduce((best, r, k) => {
    if (!r || r.defaults || r.completed < 2) return best;
    const b = best >= 0 ? reps[best] : undefined;
    return !b || r.completed > b.completed ? k : best;
  }, -1);

  return (
    <>
      <section className="rp-card rp-friends">
        <div className="rp-fr-head">
          <div className="rp-fr-title">
            <span className="rp-icon" aria-hidden>
              <svg viewBox="0 0 24 24">
                <circle cx="9" cy="8.5" r="3.2" />
                <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
                <path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.6.6 2.7 2.2 3 4.7" />
              </svg>
            </span>
            <div>
              <h2>{readOnly ? `${owner}'s friends` : "Your friends"}</h2>
              <p>Altın günü happens between friends. A friendship is two signed memos on Solana, one from each side.</p>
            </div>
          </div>
          <button className="rp-gold-pill" onClick={share} disabled={!link}>
            Share invite link
          </button>
        </div>

        <div className="rp-fr-body">
          <div className="rp-invite">
            <div className="rp-qr" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="rp-invite-copy">
              <b>{readOnly ? "Friend link" : "Your invite link"}</b>
              <span>Anyone who opens it (or scans the QR) can add {readOnly ? owner : "you"} in one tap.</span>
              <div className="rp-linkfield">
                <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
                <button onClick={copy} aria-label="Copy link" title="Copy link">
                  <svg viewBox="0 0 24 24" aria-hidden>
                    <rect x="8" y="8" width="11" height="11" rx="2.5" />
                    <path d="M5 15.5V6.5A1.5 1.5 0 0 1 6.5 5h9" />
                  </svg>
                </button>
              </div>
              <div className="rp-share">
                <a className="rp-gold-btn" href={`https://wa.me/?text=${encodeURIComponent(`Add me as a friend on Kefil, the savings circle app: ${link}`)}`} target="_blank" rel="noreferrer">
                  WhatsApp
                </a>
                <button className="rp-ghost-btn" onClick={copy}>
                  {copied ? "Copied ✓" : "Copy link"}
                </button>
              </div>
            </div>
          </div>
          <div className="rp-fr-stats">
            <div>
              <strong>{data ? data.friends.length : "…"}</strong>
              <span>Friends</span>
            </div>
            <div>
              <strong>{data ? active : "…"}</strong>
              <span>
                <i className="rp-dot" /> Active friends
              </span>
              <small>in a running gün</small>
            </div>
          </div>
          <Figurines />
        </div>

        <div className="rp-fr-tools">
          {readOnly ? (
            <div className="rp-viewas">
              <select className="input" value={viewAs} onChange={(e) => setViewAs(e.target.value)}>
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
          ) : (
            <div className="rp-add">
              <input className="input" placeholder="Add a friend: name or wallet address" value={q} onChange={(e) => setQ(e.target.value)} />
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
            <div className="rp-pending">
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
          {!!data?.outgoing.length && <div className="note">Waiting for: {data.outgoing.map((f) => f.name).join(", ")}</div>}
          {!!data?.invites.length && (
            <div className="rp-pending">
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
      </section>

      <section className="rp-medals-wrap">
        <div className="rp-medals-head">
          <div>
            <h2>Trust badges</h2>
            <p>
              Soulbound: one Reputation account per wallet, owned by the Kefil program, with no transfer instruction. Completing a circle halves the next
              self-stake (down to a quarter); a default doubles it.
            </p>
          </div>
          {!readOnly && !!data?.friends.length && (
            <Link className={`btn ${picked.length ? "" : "ghost"}`} href={`/circles?with=${picked.join(",")}`}>
              {picked.length ? `Start a gün with ${picked.length} friend${picked.length > 1 ? "s" : ""}` : "Tick friends to start a gün together"}
            </Link>
          )}
        </div>
        {!data && <span className="note">Reading friendships from devnet…</span>}
        {data && !data.friends.length && <span className="note">No friends yet. Share the invite link, or add someone by name.</span>}
        <div className="rp-medals">
          {people.map((p, k) => (
            <MedalCard
              key={p.wallet}
              p={p}
              rep={reps[k]}
              leader={k === lead}
              pick={picked.includes(p.wallet)}
              onPick={readOnly || p.self ? undefined : () => setPicked((x) => (x.includes(p.wallet) ? x.filter((y) => y !== p.wallet) : [...x, p.wallet].slice(0, 7)))}
            />
          ))}
        </div>
      </section>
    </>
  );
}

type Medalist = { wallet: string; name: string; self: boolean; vouch: FriendCard["vouch"] };

function MedalCard({ p, rep, leader, pick, onPick }: { p: Medalist; rep?: ReputationView; leader: boolean; pick: boolean; onPick?: () => void }) {
  const joined = rep?.joined ?? 0;
  const done = rep?.completed ?? 0;
  const missed = rep?.defaults ?? 0;
  const role = leader ? "Leader" : !missed && done >= 1 ? "Trusted" : "Member";
  const pct = joined ? Math.min(100, Math.round((done / joined) * 100)) : 0;
  const stake = requiredStake(100, rep) / 100;
  return (
    <div className={`rp-medal ${leader ? "lead" : ""} ${missed ? "bad" : ""} ${pick ? "picked" : ""}`}>
      <Link href={`/passport/${p.wallet}`} className="rp-medal-link" aria-label={`Open ${p.name}'s trust passport`}>
        <MedalArt kind={leader ? "crown" : role === "Trusted" ? "gold" : "silver"} />
        <b className="rp-medal-name">{p.name}</b>
        <span className={`rp-role r-${role.toLowerCase()}`}>{role}</span>
        <div className="rp-medal-stats">
          <div>
            <strong>{joined}</strong>
            <span>Joined</span>
          </div>
          <div>
            <strong className="yes">{done}</strong>
            <span>Completed</span>
          </div>
          <div>
            <strong className={missed ? "no" : ""}>{missed}</strong>
            <span>Missed</span>
          </div>
        </div>
        <div className="rp-bar" title={`${pct}% of joined circles completed`}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <small className="rp-medal-foot">
          {pct}% completed · next stake{" "}
          <b className={stake > 1 ? "no" : stake < 1 ? "yes" : ""}>{stake === 1 ? "standard" : stake > 1 ? `×${stake}` : `${Math.round(stake * 100)}%`}</b>
        </small>
      </Link>
      {(onPick || p.vouch) && (
        <div className="rp-medal-acts">
          {onPick && (
            <label className="rp-pick">
              <input type="checkbox" checked={pick} onChange={onPick} /> Pick
            </label>
          )}
          {p.vouch && (
            <Link className="btn sm ghost" href={`/blink?circle=${p.vouch.circle}&member=${p.wallet}`} title={`Vouch for ${p.name} in ${p.vouch.circleName}`}>
              Vouch
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function MedalArt({ kind }: { kind: "crown" | "gold" | "silver" }) {
  const id = `rp-m-${kind}`;
  const [a, b, c] = kind === "silver" ? ["#ffffff", "#cfd3dc", "#8d93a3"] : ["#fff3cf", "#e6b65a", "#9b6a1d"];
  return (
    <svg className="rp-medal-art" viewBox="0 0 100 110" aria-hidden>
      <defs>
        <radialGradient id={id} cx=".35" cy=".3" r=".85">
          <stop offset="0" stopColor={a} />
          <stop offset=".55" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </radialGradient>
      </defs>
      <path d="M34 4h12l8 30H42zM66 4H54l-8 30h12z" fill={kind === "silver" ? "#4f5b7a" : "#1d2645"} />
      <circle cx="50" cy="66" r="36" fill={`url(#${id})`} stroke={kind === "silver" ? "#eef0f5" : "#fff0c4"} strokeWidth="2" />
      <circle cx="50" cy="66" r="28" fill="none" stroke="rgba(60,35,10,.28)" strokeWidth="1.5" strokeDasharray="2 3" />
      {kind === "crown" ? (
        <path d="M33 58l8 7 9-13 9 13 8-7-3 18H36z" fill="rgba(90,55,10,.55)" />
      ) : (
        <path d="M50 49l5 10.4 11.4 1.6-8.3 8 2 11.4L50 75l-10.1 5.4 2-11.4-8.3-8 11.4-1.6z" fill={kind === "silver" ? "rgba(70,78,100,.55)" : "rgba(90,55,10,.55)"} />
      )}
    </svg>
  );
}

function Figurines() {
  return (
    <svg className="rp-figs" viewBox="0 0 220 170" aria-hidden>
      <defs>
        <linearGradient id="rp-fig" x1="0" x2="1">
          <stop offset="0" stopColor="#a8701f" />
          <stop offset=".45" stopColor="#f4d488" />
          <stop offset="1" stopColor="#9b6a1d" />
        </linearGradient>
        <linearGradient id="rp-ped" x1="0" x2="1">
          <stop offset="0" stopColor="#e9dcc3" />
          <stop offset=".5" stopColor="#fffaf2" />
          <stop offset="1" stopColor="#dccdb0" />
        </linearGradient>
        <radialGradient id="rp-figglow">
          <stop offset="0" stopColor="#f3d48e" stopOpacity=".55" />
          <stop offset="1" stopColor="#f3d48e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="110" cy="80" rx="100" ry="70" fill="url(#rp-figglow)" />
      <rect x="30" y="132" width="160" height="22" fill="url(#rp-ped)" />
      <ellipse cx="110" cy="154" rx="80" ry="10" fill="#d6c4a0" />
      <ellipse cx="110" cy="132" rx="80" ry="12" fill="#fffaf2" stroke="#e2c27d" />
      {[
        [68, 0.95],
        [152, 0.95],
        [110, 1.15],
      ].map(([x, k], i) => (
        <g key={i} transform={`translate(${x} 130) scale(${k})`}>
          <circle cx="0" cy="-74" r="13" fill="url(#rp-fig)" />
          <path d="M-22 0c0-30 8-50 22-50s22 20 22 50z" fill="url(#rp-fig)" />
        </g>
      ))}
    </svg>
  );
}
