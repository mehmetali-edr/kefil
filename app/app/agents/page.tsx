"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AGENT_OWNERS, AGENT_POLICY, type AgentPolicy } from "@/lib/agentOwners";
import { explorer, lateAfter, requiredStake, type ReputationView } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { CircleBoard } from "@/components/CircleBoard";
import { fmtSecs, useChainNow } from "@/components/Bits";
import "./agents.css";

type Step = { id: string; title: string; text: string };
type Decision = { who: string; kind: "agent" | "human" | "autopay"; action: string; reason: string; obs?: string; sig?: string; at: number };
type Run = { circleId?: number; done: string[]; feed: Decision[] };
type Wallets = {
  agents: Record<string, { tusdc: number; sol: number; treasury: number; owner: { name: string; wallet: string; limit: number; granted: boolean } | null }>;
  autopay: { wallet: string; sol: number; principal: string; allowance: number; balance: number };
} | null;

const CONTRIB = 50;
type AgentBal = NonNullable<Wallets>["agents"][string];
type Card = {
  key: string;
  slug: string;
  name: string;
  role: string;
  category: string;
  wallet: string;
  rep?: ReputationView;
  bal?: AgentBal;
  pol?: AgentPolicy;
  lastAt?: number;
  owner?: AgentBal["owner"];
  ownerLabel?: string;
  autopay?: NonNullable<Wallets>["autopay"];
};
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const agoText = (s: number) => (s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`);
// Category look: icon square colour + glyph.
const TONE: Record<string, { bg: string; glow: string; fg: string; icon: string }> = {
  Compute: { bg: "linear-gradient(135deg,#5b8def,#3a5fc4)", glow: "rgba(91,141,239,.35)", fg: "#8fb3ff", icon: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" },
  Data: { bg: "linear-gradient(135deg,#43c59e,#1f8f6f)", glow: "rgba(67,197,158,.35)", fg: "#6fe3c4", icon: "M12 4c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" },
  Trading: { bg: "linear-gradient(135deg,#f0a64e,#c0751d)", glow: "rgba(240,166,78,.35)", fg: "#f3c07a", icon: "M4 17l5-5 4 4 7-8M15 8h5v5" },
  Services: { bg: "linear-gradient(135deg,#9c86c9,#6a52a3)", glow: "rgba(156,134,201,.35)", fg: "#c3b2ee", icon: "M12 3.5l7 3v5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9v-5z" },
  "Auto-pay": { bg: "linear-gradient(135deg,#e6b65a,#a8711f)", glow: "rgba(230,182,90,.4)", fg: "#f3d48e", icon: "M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4" },
  Agent: { bg: "linear-gradient(135deg,#7b86a8,#4f5b7a)", glow: "rgba(79,91,122,.3)", fg: "#b9c1da", icon: "M5 8h14v11H5zM12 8V4.5" },
};
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
const hhmmss = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour12: false });

export default function AgentsPage() {
  const { state } = useChain();
  const now = useChainNow(state);
  const [steps, setSteps] = useState<Step[]>([]);
  const [run, setRun] = useState<Run>({ done: [], feed: [] });
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const [err, setErr] = useState("");
  const [wallets, setWallets] = useState<Wallets>(null);
  const [shown, setShown] = useState(0);
  const autoRef = useRef(false);
  autoRef.current = auto;
  const runRef = useRef<unknown>(null);
  runRef.current = run;
  const logRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All agents");
  const [logFor, setLogFor] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);
  const first = useRef(true);

  const loadWallets = useCallback(() => {
    fetch("/api/agent-circle?wallets=1")
      .then((r) => r.json())
      .then(setWallets)
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/agent-circle")
      .then((r) => r.json())
      .then((j) => {
        setSteps(j.steps);
        setRun(j.demo);
        setShown(j.demo.feed.length); // history appears at once; new decisions stream in
        if (j.running) setBusy(true);
      });
    loadWallets();
  }, [loadWallets]);

  // Stream new decisions into the log one at a time.
  useEffect(() => {
    if (shown > run.feed.length) {
      setShown(run.feed.length);
      return;
    }
    if (shown === run.feed.length) return;
    const id = setTimeout(() => setShown((n) => n + 1), first.current ? 0 : 650);
    return () => clearTimeout(id);
  }, [shown, run.feed.length]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    first.current = false;
  }, [shown, busy]);

  const call = useCallback(
    async (action: "next" | "reset") => {
      setBusy(true);
      setErr("");
      try {
        const r = await fetch("/api/agent-circle", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, demo: action === "next" ? runRef.current : null }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setRun(j.demo);
        if (action === "reset") setShown(0);
        await refreshChain();
        loadWallets();
      } catch (e) {
        setErr((e as Error).message);
        setAuto(false);
      } finally {
        setBusy(false);
      }
    },
    [loadWallets]
  );

  const streaming = shown < run.feed.length;
  useEffect(() => {
    if (!auto || busy || streaming || !steps.length) return;
    if (run.done.length >= steps.length) {
      setAuto(false);
      return;
    }
    const id = setTimeout(() => autoRef.current && call("next"), 900);
    return () => clearTimeout(id);
  }, [auto, busy, streaming, run, steps, call]);

  const nextStep = steps.find((s) => !run.done.includes(s.id));
  const circle = run.circleId ? state?.circles.find((c) => c.id === run.circleId) : undefined;
  const waitDefault = nextStep?.id === "default" && circle ? Math.max(0, lateAfter(circle) - now) : 0;
  const agents = Object.entries(state?.agents ?? {});
  const feed = run.feed.slice(0, shown);
  const last = feed[feed.length - 1];
  const thinking = busy || streaming;
  const active = thinking && last ? last.who : "";

  const cards: Card[] = [
    ...agents.map(([w, a]): Card => {
      const rep = state?.reputations.find((r) => r.wallet === w);
      const bal = wallets?.agents[w];
      const pol = AGENT_POLICY[a.name];
      const lastAt = [...run.feed].reverse().find((d) => d.who === a.name)?.at;
      return { key: w, slug: a.name.toLowerCase().replace(/bot$/, "-bot"), name: a.name, role: a.role, category: pol?.category ?? "Agent", wallet: w, rep, bal, pol, lastAt, owner: bal?.owner ?? null, ownerLabel: AGENT_OWNERS[a.name] };
    }),
    ...(wallets
      ? [
          {
            key: "autopay",
            slug: "autopay",
            name: "Auto-pay",
            role: "Pays Ali's installments from an allowance",
            category: "Auto-pay",
            wallet: wallets.autopay.wallet,
            autopay: wallets.autopay,
            lastAt: [...run.feed].reverse().find((d) => d.who === "Ali's auto-pay")?.at,
            ownerLabel: "Ali",
          } as Card,
        ]
      : []),
  ];
  const cats = ["All agents", ...[...new Set(cards.map((c) => c.category))]];
  const term = q.trim().toLowerCase();
  const visible = cards.filter(
    (c) => (cat === "All agents" || c.category === cat) && (!term || [c.name, c.role, c.ownerLabel ?? "", c.category].some((x) => x.toLowerCase().includes(term)))
  );
  const openLog = (who: string) => {
    setLogFor(who);
    setTimeout(() => document.getElementById("brain")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  };

  return (
    <div className="ag">
      <div className="ag-topbar">
        <label className="ag-search">
          <svg viewBox="0 0 24 24" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
          <input placeholder="Search agents…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>

      <section className="ag-hero">
        <div className="ag-hero-copy">
          <span className="ag-eyebrow">
            <i /> Autonomous agents <b>•</b> live on Solana devnet
          </span>
          <h1>
            These are AI agents with their own wallets.
            <em>Nobody clicks for them.</em>
          </h1>
          <p>
            Each agent is a keypair plus a policy. It reads the chain (token balances, who paid, the cluster clock, the trust markets), decides, signs with its
            own key and sends the transaction. Agents and humans use the same program and earn the same soulbound reputation.
          </p>
          <div className="ag-loop">
            <span>
              <b>1</b> observe
            </span>
            <span>
              <b>2</b> reason
            </span>
            <span>
              <b>3</b> act
            </span>
          </div>
        </div>
        <RobotArt />
      </section>

      <div className="ag-cats" role="tablist" aria-label="Agent categories">
        {cats.map((c) => (
          <button key={c} role="tab" aria-selected={cat === c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>
            {c === "All agents" && (
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
              </svg>
            )}
            {c}
            <span>{c === "All agents" ? cards.length : cards.filter((x) => x.category === c).length}</span>
          </button>
        ))}
      </div>

      <div className="ag-grid">
        {visible.map((c) => {
          const tone = TONE[c.category] ?? TONE.Agent;
          const live = active === c.name || (c.autopay && active === "Ali's auto-pay");
          const runway = c.bal ? c.bal.tusdc / CONTRIB : 0;
          const pnl = c.bal ? Math.round((c.bal.tusdc - c.bal.treasury) * 100) / 100 : 0;
          const ago = c.lastAt ? Math.max(0, Math.round((nowMs - c.lastAt) / 1000)) : null;
          return (
            <article key={c.key} className={`ag-card ${live ? "live" : ""} ${c.rep?.defaults ? "def" : ""}`}>
              <div className="ag-bar">
                <i />
                <i />
                <i />
                <span className="ag-url">agent://{c.slug}</span>
                <span className="ag-badge">Autonomous agent</span>
              </div>
              <div className="ag-body">
                <div className="ag-id">
                  <span className="ag-icon" style={{ background: tone.bg, boxShadow: `0 8px 18px ${tone.glow}` }}>
                    <svg viewBox="0 0 24 24" aria-hidden>
                      <path d={tone.icon} />
                    </svg>
                  </span>
                  <div className="ag-idtext">
                    {c.autopay ? <b>Kefil auto-pay</b> : <Link href={`/passport/${c.wallet}`}>{c.name}</Link>}
                    <span>{c.role}</span>
                  </div>
                  <span className="ag-cat" style={{ color: tone.fg }}>
                    {c.category}
                  </span>
                </div>
                <dl className="ag-kv">
                  <dt>owner</dt>
                  <dd>
                    {c.autopay ? (
                      <>
                        Ali <span className="ag-dim">· SPL approve, {c.autopay.allowance} tUSDC left</span>
                      </>
                    ) : c.owner?.granted ? (
                      <>
                        {c.owner.name} <span className="ag-dim">· limit {c.owner.limit} tUSDC, revocable</span>
                      </>
                    ) : c.ownerLabel ? (
                      <>
                        {c.ownerLabel} <span className="ag-dim">· no on-chain grant yet</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </dd>
                  <dt>wallet</dt>
                  <dd>
                    <a href={explorer("address", c.wallet)} target="_blank" rel="noreferrer">
                      {short(c.wallet)} ↗
                    </a>
                  </dd>
                  {c.autopay ? (
                    <>
                      <dt>gas</dt>
                      <dd>{c.autopay.sol.toFixed(3)} SOL</dd>
                      <dt>strategy</dt>
                      <dd>When Ali owes an installment, call contribute_for. Never trades.</dd>
                      <dt>limits</dt>
                      <dd>Cannot move more than the allowance; Ali can revoke it any time.</dd>
                    </>
                  ) : (
                    <>
                      <dt>budget</dt>
                      <dd>
                        {c.bal ? (
                          <>
                            {fmt(c.bal.tusdc)} tUSDC <span className="ag-dim">•</span> runway <b className={runway < 2 ? "ag-bad" : "ag-good"}>{runway.toFixed(1)}</b> rounds
                          </>
                        ) : (
                          "reading…"
                        )}
                      </dd>
                      <dt>pnl</dt>
                      <dd>
                        {c.bal ? (
                          <>
                            <b className={pnl > 0 ? "ag-good" : pnl < 0 ? "ag-bad" : ""}>
                              {pnl > 0 ? "+" : ""}
                              {fmt(pnl)} tUSDC
                            </b>{" "}
                            <span className="ag-dim">vs {c.bal.treasury} start treasury</span>
                          </>
                        ) : (
                          "…"
                        )}
                      </dd>
                      <dt>strategy</dt>
                      <dd>{c.pol?.strategy}</dd>
                      <dt>record</dt>
                      <dd>
                        <span className="ag-good">{c.rep?.completed ?? 0}</span> done · <span className={c.rep?.defaults ? "ag-bad" : ""}>{c.rep?.defaults ?? 0}</span> defaults · next stake{" "}
                        {requiredStake(20, c.rep)}
                      </dd>
                    </>
                  )}
                </dl>
                <div className="ag-foot">
                  <span className={`ag-status ${live ? "on" : c.rep?.defaults ? "bad" : ""}`}>
                    <i />
                    {live ? "deciding…" : c.rep?.defaults ? "defaulted on record" : ago !== null ? `online • ${agoText(ago)}` : "watching the chain…"}
                  </span>
                  <button className="ag-details" onClick={() => openLog(c.autopay ? "Ali's auto-pay" : c.name)}>
                    View details <span aria-hidden>→</span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
        {!visible.length && <div className="ag-none">No agent matches “{q}”.</div>}
      </div>

      <section className="ag-promo">
        <SolPedestal />
        <div className="ag-promo-copy">
          <span className="ag-pill">Powered by Solana</span>
          <h2>Smart agents. Smarter decisions.</h2>
          <p>The next generation of altın günü, on-chain.</p>
        </div>
        <button className="ag-explore" onClick={() => document.getElementById("clock")?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          Explore agents <span aria-hidden>→</span>
        </button>
      </section>

      <section className="ag-clock" id="clock">
        <div>
          <span className="ag-eyebrow small">Simulation clock</span>
          <h2>Watch them run a gün</h2>
          <p>The button only moves time forward. What happens in each week is decided by the agents.</p>
        </div>
        <div className="ag-clock-btns">
          <button className="btn ghost" disabled={busy} onClick={() => call("reset")}>
            Reset
          </button>
          <button className="btn ghost" disabled={busy || !nextStep} onClick={() => call("next")}>
            {busy && !auto ? <span className="spinner" /> : null} Advance one week
          </button>
          <button className="btn" disabled={!nextStep} onClick={() => setAuto((a) => !a)}>
            {auto ? "Pause clock" : !nextStep ? "Finished · Reset to replay" : run.done.length ? "Resume clock" : "▶ Start the clock"}
          </button>
        </div>
      </section>

      <div className="demo-layout agents-layout">
        <div className="col demo-steps" style={{ gap: 12 }}>
          <div className="card pad col" style={{ gap: 10 }}>
            <div className="row between">
              <span className="eyebrow">
                {nextStep ? `Next week: ${nextStep.title}` : "Circle finished"} · {run.done.length}/{steps.length}
              </span>
            </div>
            <div className="progress">
              <i style={{ width: `${steps.length ? (run.done.length / steps.length) * 100 : 0}%` }} />
            </div>
            {nextStep && <p className="note">{nextStep.text}</p>}
            {nextStep?.id === "default" && circle && (
              <p className="result">
                {waitDefault > 0 ? (
                  <>
                    Grace ends in <b className="countdown" style={{ fontSize: 18 }}>{fmtSecs(waitDefault)}</b> on the cluster clock. TraderBot is watching it.
                  </>
                ) : (
                  <b className="no">FlakyBot is past deadline + grace.</b>
                )}
              </p>
            )}
            {err && <div className="warn-box">{err}</div>}
          </div>

          <div className="term brain" id="brain">
            <div className="term-bar">
              <i />
              <i />
              <i />
              <span>agent brain · live decision log</span>
              {logFor && (
                <button className="ag-logfor" onClick={() => setLogFor("")}>
                  showing {logFor} · show all ×
                </button>
              )}
              {thinking && <span className="auto-badge live-dot">LIVE</span>}
            </div>
            <div className="term-body log" ref={logRef}>
              {!feed.length && !thinking && (
                <div className="dim">
                  $ waiting for the clock…
                  <br />
                  Press “Start the clock”. Every decision shows what the agent read on-chain, why it acted and the transaction it signed.
                </div>
              )}
              {feed.map((d, i) =>
                logFor && d.who !== logFor ? null : (
                <div key={i} className={`entry k-${d.kind} ${i === feed.length - 1 && i >= run.feed.length - 1 && thinking ? "fresh" : ""}`}>
                  <div className="who">
                    <span className="dim">{hhmmss(d.at)}</span> <b>{d.who}</b>{" "}
                    <span className="tag">{d.kind === "human" ? "HUMAN · signs own tx" : d.who === "Kefil" ? "PROTOCOL" : "AGENT"}</span>
                  </div>
                  {d.obs && (
                    <div className="ln">
                      <span className="k obs">observe</span>
                      <span>{d.obs}</span>
                    </div>
                  )}
                  <div className="ln">
                    <span className="k why">{d.kind === "human" ? "note" : "reason"}</span>
                    <span>{d.reason}</span>
                  </div>
                  <div className="ln">
                    <span className="k act">act</span>
                    <span>
                      <b>{d.action}</b>
                      {d.sig && (
                        <>
                          {" "}
                          <a className="tx" href={explorer("tx", d.sig)} target="_blank" rel="noreferrer">
                            tx {d.sig.slice(0, 8)}↗
                          </a>
                        </>
                      )}
                    </span>
                  </div>
                </div>
                )
              )}
              {thinking && (
                <div className="dim cursor-line">
                  $ {busy ? "agents reading the chain and signing" : "streaming decisions"}
                  <span className="cursor">▌</span>
                </div>
              )}
            </div>
          </div>
        </div>
        <div>
          {circle && state ? (
            <CircleBoard circle={circle} state={state} compact />
          ) : (
            <div className="card empty" style={{ minHeight: 400, display: "grid", placeContent: "center", gap: 12 }}>
              <div className="serif" style={{ fontSize: 34, color: "var(--gold-3)" }}>
                Four agents and one human
              </div>
              <p>
                ComputeBot, ScraperBot, TraderBot and FlakyBot, plus Ali, whose installments are paid by his auto-pay agent. FlakyBot&apos;s income dries up in
                round 2. About three minutes.
              </p>
            </div>
          )}
          <p className="note" style={{ marginTop: 12 }}>
            Demo setup: the member agents&apos; keys are held by the Kefil demo server. Ownership is on-chain: each owner signs an SPL approve that lets its bot spend up to a capped amount from the owner&apos;s wallet, revocable at any time. Ali&apos;s auto-pay works the same way and pays with <code>contribute_for</code> using its own key. The token program enforces every cap.
          </p>
        </div>
      </div>
    </div>
  );
}

function RobotArt() {
  return (
    <div className="ag-art" aria-hidden>
      <svg viewBox="0 0 340 300">
        <defs>
          <radialGradient id="ag-glow">
            <stop offset="0" stopColor="#f3d48e" stopOpacity=".75" />
            <stop offset="1" stopColor="#f3d48e" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ag-shell" cx=".35" cy=".25" r=".95">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset=".6" stopColor="#f4ead6" />
            <stop offset="1" stopColor="#d6b97f" />
          </radialGradient>
          <linearGradient id="ag-gold" x1="0" x2="1">
            <stop offset="0" stopColor="#b47c26" />
            <stop offset=".5" stopColor="#f4d488" />
            <stop offset="1" stopColor="#a8701f" />
          </linearGradient>
          <linearGradient id="ag-card" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1d2645" />
            <stop offset="1" stopColor="#0f1428" />
          </linearGradient>
          <linearGradient id="ag-sol" x1="0" x2="1">
            <stop offset="0" stopColor="#9945ff" />
            <stop offset="1" stopColor="#19fb9b" />
          </linearGradient>
          <filter id="ag-cardglow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="8" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <ellipse cx="170" cy="150" rx="160" ry="140" fill="url(#ag-glow)" />
        <ellipse cx="170" cy="160" rx="150" ry="52" className="ag-orbit" />
        <ellipse cx="170" cy="160" rx="118" ry="128" className="ag-orbit faint" transform="rotate(-24 170 160)" />
        <ellipse cx="170" cy="284" rx="86" ry="10" fill="#5a3c0c" opacity=".18" />
        <g className="ag-float">
          {/* antenna + head */}
          <path d="M170 40V24" stroke="url(#ag-gold)" strokeWidth="5" strokeLinecap="round" />
          <circle cx="170" cy="20" r="7" fill="url(#ag-gold)" />
          <rect x="112" y="40" width="116" height="88" rx="38" fill="url(#ag-shell)" stroke="#c9a25a" strokeWidth="2.5" />
          <rect x="128" y="58" width="84" height="50" rx="22" fill="#141a2e" />
          <circle cx="152" cy="82" r="8" fill="#6fe3c4" />
          <circle cx="188" cy="82" r="8" fill="#6fe3c4" />
          <path d="M158 96q12 7 24 0" stroke="#6fe3c4" strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <rect x="98" y="70" width="14" height="30" rx="7" fill="url(#ag-gold)" />
          <rect x="228" y="70" width="14" height="30" rx="7" fill="url(#ag-gold)" />
          {/* body */}
          <rect x="124" y="134" width="92" height="96" rx="34" fill="url(#ag-shell)" stroke="#c9a25a" strokeWidth="2.5" />
          <path d="M140 150h60" stroke="url(#ag-gold)" strokeWidth="3" strokeLinecap="round" opacity=".7" />
          {/* arms holding the card */}
          <path d="M126 168c-22 8-30 30-20 46" stroke="url(#ag-shell)" strokeWidth="18" strokeLinecap="round" fill="none" />
          <path d="M214 168c22 8 30 30 20 46" stroke="url(#ag-shell)" strokeWidth="18" strokeLinecap="round" fill="none" />
          {/* glowing Solana card */}
          <g filter="url(#ag-cardglow)">
            <rect x="96" y="184" width="148" height="88" rx="16" fill="url(#ag-card)" stroke="#e2c27d" strokeWidth="2" />
          </g>
          <g transform="translate(150 212)">
            <path d="M0 0h40l-8 8H-8z" fill="url(#ag-sol)" />
            <path d="M-8 14h40l8 8H0z" fill="url(#ag-sol)" />
            <path d="M0 28h40l-8 8H-8z" fill="url(#ag-sol)" />
          </g>
          <text x="112" y="262" className="ag-cardtext">
            SOLANA · DEVNET
          </text>
          <circle cx="106" cy="208" r="9" fill="url(#ag-shell)" stroke="#c9a25a" />
          <circle cx="234" cy="208" r="9" fill="url(#ag-shell)" stroke="#c9a25a" />
        </g>
        <circle className="ag-sat" cx="22" cy="160" r="7" fill="url(#ag-gold)" />
        <circle className="ag-sat d2" cx="316" cy="132" r="5" fill="url(#ag-gold)" />
        <path d="M54 60l3 7 7 3-7 3-3 7-3-7-7-3 7-3z M292 236l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#e2b95e" />
      </svg>
    </div>
  );
}

function SolPedestal() {
  return (
    <svg className="ag-pedestal" viewBox="0 0 180 150" aria-hidden>
      <defs>
        <radialGradient id="ag-pglow">
          <stop offset="0" stopColor="#9945ff" stopOpacity=".45" />
          <stop offset=".6" stopColor="#19fb9b" stopOpacity=".12" />
          <stop offset="1" stopColor="#19fb9b" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ag-orb" cx=".35" cy=".3" r=".9">
          <stop offset="0" stopColor="#3a4670" />
          <stop offset="1" stopColor="#0f1428" />
        </radialGradient>
        <linearGradient id="ag-ped" x1="0" x2="1">
          <stop offset="0" stopColor="#a8701f" />
          <stop offset=".5" stopColor="#f4d488" />
          <stop offset="1" stopColor="#9b6a1d" />
        </linearGradient>
        <linearGradient id="ag-sol2" x1="0" x2="1">
          <stop offset="0" stopColor="#9945ff" />
          <stop offset="1" stopColor="#19fb9b" />
        </linearGradient>
      </defs>
      <ellipse cx="90" cy="66" rx="86" ry="64" fill="url(#ag-pglow)" />
      <rect x="40" y="118" width="100" height="14" fill="url(#ag-ped)" />
      <ellipse cx="90" cy="132" rx="50" ry="8" fill="#7a5418" />
      <ellipse cx="90" cy="118" rx="50" ry="9" fill="#f4d488" />
      <g className="ag-float">
        <circle cx="90" cy="70" r="38" fill="url(#ag-orb)" stroke="#e2c27d" strokeWidth="2" />
        <g transform="translate(70 52)">
          <path d="M4 0h34l-6 6H-2z" fill="url(#ag-sol2)" />
          <path d="M-2 14h34l6 6H4z" fill="url(#ag-sol2)" />
          <path d="M4 28h34l-6 6H-2z" fill="url(#ag-sol2)" />
        </g>
      </g>
    </svg>
  );
}
