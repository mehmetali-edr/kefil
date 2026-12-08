"use client";
import { useSearch } from "@/lib/search";
import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import { useChain } from "@/lib/useChain";
import { useActor } from "@/lib/actor";
import { type ChainState, type CircleView } from "@/lib/chain";
import { Avatar, Logo, nameOf } from "@/components/Bits";
import { NewGun } from "@/components/Schedule";
import "./circles.css";

type Filter = "all" | "active" | "open" | "completed" | "joined";
const RUNS = [
  { key: "demo", test: (n: string) => n.startsWith("Demo circle") },
  { key: "agent", test: (n: string) => n.startsWith("Agent Credit Circle") },
];
const runOf = (c: CircleView) => RUNS.find((r) => r.test(c.name))?.key;

/** "Demo circle · 07:32 UTC" → "Demo gün · 8 Dec, 07:32" */
function title(c: CircleView) {
  const when = c.createdAt ? new Date(c.createdAt * 1000) : null;
  const day = when ? when.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
  const time = when ? when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
  if (c.name.startsWith("Demo circle")) return `Demo gün · ${day}, ${time}`;
  if (c.name.startsWith("Agent Credit Circle")) return `Agent Credit Circle · ${day}, ${time}`;
  return c.name;
}

function progress(c: CircleView) {
  const n = c.order.length || c.members.length;
  if (c.state === "open") return { done: c.members.length, total: c.maxMembers, unit: "members" };
  if (c.state === "active") return { done: c.currentRound, total: n, unit: "turns paid out" };
  return { done: n, total: n, unit: "turns" };
}

function Crown({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5z" />
      <path d="M5 21h14" />
    </svg>
  );
}

function CoinStack() {
  // Art cropped from Mali's reference image (public/art/coins.webp).
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/art/coins.webp" alt="" aria-hidden className="cx-art-img" width={712} height={323} decoding="async" />;
}

function Card({ c, s, mine }: { c: CircleView; s: ChainState; mine: boolean }) {
  const p = progress(c);
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  const avgTrust = c.markets.length ? Math.round((c.markets.reduce((t, m) => t + m.trust, 0) / c.markets.length) * 100) : 0;
  const run = runOf(c);
  const sch = s.schedules?.[c.id];
  const status = c.state === "active" ? ["Active", "on"] : c.state === "open" ? ["Open to join", "open"] : ["Ended", "end"];
  const shown = c.members.slice(0, 3);
  return (
    <Link href={`/circle/${c.id}`} className="cx-card">
      <Crown className="cx-water" />
      <div className="cx-top">
        <span className={`cx-pill ${status[1]}`}>
          <i /> {status[0]}
        </span>
        {run && <span className="cx-pill demo">{run === "agent" ? "🤖 Agents" : "Demo"}</span>}
        {mine && <span className="cx-pill mine">Joined</span>}
        <span className="cx-id">#{String(c.id).slice(-6)}</span>
      </div>
      <h3>{title(c)}</h3>
      <div className="cx-meta">
        {sch?.gold ? `${sch.gold.grams} g gold` : `${c.contribution} tUSDC`} a turn · pot {Math.round(c.contribution * (c.order.length || c.maxMembers) * 100) / 100} tUSDC
        {c.defaults > 0 && <span className="cx-def"> · {c.defaults} default covered</span>}
      </div>
      <div className="cx-mid">
        <div className="cx-avs">
          {shown.length ? (
            shown.map((m) => <Avatar key={m} name={nameOf(s, m)} size="sm" out={c.markets.find((x) => x.member === m)?.defaulted} />)
          ) : (
            <span className="note">No members yet</span>
          )}
          {c.members.length > 3 && <span className="cx-more">+{c.members.length - 3}</span>}
        </div>
        <div className="cx-trust">
          <span>Avg trust</span>
          <b>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6z" />
            </svg>
            {avgTrust}%
          </b>
        </div>
      </div>
      <div className="cx-prog">
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="cx-foot">
        <span>
          {p.done} / {p.total} {p.unit}
        </span>
        <b>{pct}%</b>
        <span className="cx-go" aria-hidden>
          →
        </span>
      </div>
    </Link>
  );
}

function SolMark({ mini }: { mini?: boolean }) {
  return (
    <span className={`cx-sol ${mini ? "mini" : ""}`} aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}

function Promo() {
  return (
    <Link href="/demo" className="cx-promo">
      <div className="cx-promo-brand">
        <SolMark /> Solana
      </div>
      <h3>Safer and more transparent with Solana</h3>
      <p>Every payment, vouch and default is a public transaction, and the program&apos;s clock settles who paid. No oracle.</p>
      <span className="cx-explore">Explore →</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/art/sol-pedestal.webp" alt="" aria-hidden className="cx-pedestal art-ped" width={375} height={225} decoding="async" />
    </Link>
  );
}

const TABS: [Filter, string][] = [
  ["all", "All"],
  ["active", "Active"],
  ["open", "Open"],
  ["completed", "Completed"],
  ["joined", "Joined"],
];

export default function Circles() {
  const { state, error } = useChain();
  const { actor } = useActor();
  const me = actor?.publicKey.toBase58();
  const [q] = useSearch();
  const [filter, setFilter] = useState<Filter>("all");
  const [showRuns, setShowRuns] = useState(false);


  const list = useMemo(() => {
    const empty = { real: [] as CircleView[], runs: [] as CircleView[], counts: {} as Record<Filter, number> };
    if (!state) return empty;
    const all = [...state.circles].sort((a, b) => Number(b.state === "active") - Number(a.state === "active") || b.createdAt - a.createdAt);
    const joined = (c: CircleView) => !!me && c.members.includes(me);
    const pass = (c: CircleView, f: Filter) => (f === "all" ? true : f === "joined" ? joined(c) : c.state === f);
    const term = q.trim().toLowerCase();
    const match = (c: CircleView) =>
      !term || title(c).toLowerCase().includes(term) || String(c.id).includes(term) || c.members.some((m) => nameOf(state, m).toLowerCase().includes(term));
    const counts = Object.fromEntries(TABS.map(([f]) => [f, all.filter((c) => pass(c, f)).length])) as Record<Filter, number>;
    const shown = all.filter((c) => pass(c, filter) && match(c));
    return { real: shown.filter((c) => !runOf(c)), runs: shown.filter((c) => runOf(c)), counts };
  }, [state, me, q, filter]);

  if (!state) return <div className="empty">{error ?? "Reading circles from devnet…"}</div>;
  const runsShown = showRuns || q ? list.runs : list.runs.slice(0, 2);
  const cards = [...list.real, ...runsShown];
  const promoAt = Math.min(2, cards.length);
  const needWallet = filter === "joined" && !actor;

  return (
    <div className="cx">
<section className="cx-banner">
        <div className="cx-banner-copy">
          <div className="cx-eyebrow">
            <Crown /> Kefil
          </div>
          <h1>
            Your circles,
            <em>your trusted friends.</em>
          </h1>
          <p>Start an altın günü with a real calendar, invite friends with a link or QR code, and let the trust market decide who receives first.</p>
          <div className="cx-ctas">
            <button
              className="cx-start"
              onClick={() => {
                window.dispatchEvent(new Event("kefil-new-gun"));
                setTimeout(() => document.getElementById("new-gun")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
              }}
            >
              + Start a new gün <span aria-hidden>→</span>
            </button>
            <Link href="/demo" className="cx-how">
              <i aria-hidden>▶</i> How it works
            </Link>
          </div>
        </div>
        <CoinStack />
      </section>

      <div id="new-gun">
        <NewGun compact />
      </div>

      <div className="cx-head">
        <h2>
          <svg viewBox="0 0 24 24" aria-hidden>
            <circle cx="9" cy="8.5" r="3.2" />
            <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
            <path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.6.6 2.7 2.2 3 4.7" />
          </svg>
          Your circles
        </h2>
        <span className="cx-rule" />
        <div className="cx-seg" role="tablist">
          {TABS.map(([f, l]) => (
            <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {l} <small>{list.counts[f] ?? 0}</small>
            </button>
          ))}
        </div>
      </div>

      {needWallet && <div className="cx-empty">Connect a wallet or continue as guest to see the güns you joined.</div>}
      {!cards.length && !needWallet && <div className="cx-empty">No circles match{q ? ` “${q}”` : " this filter"}.</div>}

      <div className="cx-grid">
        {cards.map((c, i) => (
          <Fragment key={c.pda}>
            {i === promoAt && <Promo />}
            <Card c={c} s={state} mine={!!me && c.members.includes(me)} />
          </Fragment>
        ))}
        {promoAt === cards.length && <Promo />}
      </div>

      {list.runs.length > 2 && !q && (
        <div className="cx-more-runs">
          <button className="btn ghost" onClick={() => setShowRuns((v) => !v)}>
            {showRuns ? "Show fewer test runs" : `Show all ${list.runs.length} demo and agent runs`}
          </button>
        </div>
      )}
    </div>
  );
}
