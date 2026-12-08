"use client";
// Trust network: who put money behind whom, drawn as orbits around you (or Ali in the demo).
// Gold arrow = vouch (YES), dashed lilac arrow = insurance (NO), red ring = defaulted.
// Everything is read from devnet: circles, markets and positions. No made-up numbers.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ChainState, CircleView } from "@/lib/chain";

type Filter = "all" | "active" | "completed" | "mine";
type Period = "month" | "all";
type Tone = "gold" | "blue" | "purple" | "grey";
type TNode = { id: string; name: string; agent: boolean; tone: Tone; center: boolean; mine: boolean; defaults: number; trust: number | null; x: number; y: number; r: number };
type TEdge = { from: string; to: string; side: "vouch" | "insure"; amount: number };

const FILTERS: [Filter, string, string][] = [
  ["all", "All", "M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z"],
  ["active", "Active", "M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z"],
  ["completed", "Completed", "m5 12.5 4.5 4.5L19 7.5"],
  ["mine", "Mine", "M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z"],
];

const usd = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : 2 });

export default function TrustNetwork({ state, me, q }: { state: ChainState; me?: string; q: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [period, setPeriod] = useState<Period>("month");
  const [hover, setHover] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const [compact, setCompact] = useState(false);
  const [pick, setPick] = useState<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Fall back to all time when nothing was created this month.
  const monthStart = useMemo(() => {
    const d = new Date((state.chainTime || Date.now() / 1000) * 1000);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
  }, [state.chainTime]);
  const hasMonth = state.circles.some((c) => c.createdAt >= monthStart);
  const per: Period = hasMonth ? period : "all";

  const inPeriod = useMemo(() => state.circles.filter((c) => per === "all" || c.createdAt >= monthStart), [state, per, monthStart]);
  const circles = useMemo(
    () => inPeriod.filter((c) => (filter === "all" ? true : filter === "mine" ? !!me && c.members.includes(me) : c.state === filter)),
    [inPeriod, filter, me],
  );

  const ali = Object.keys(state.people).find((w) => state.people[w] === "Ali");
  const g = compact ? GEO.compact : GEO.wide;
  const net = useMemo(() => build(state, circles, me, ali, g), [state, circles, me, ali, g]);

  // Summary numbers, all from chain state.
  const sum = useMemo(() => {
    const members = new Set(inPeriod.flatMap((c) => c.members));
    const active = inPeriod.filter((c) => c.state === "active").length;
    const done = inPeriod.filter((c) => c.state === "completed").length;
    const paid = inPeriod.reduce((t, c) => t + c.markets.reduce((s, m) => s + m.paidRounds.length, 0) * c.contribution, 0);
    const backed = inPeriod.reduce((t, c) => t + c.poolTotal, 0);
    return { members: members.size, active, done, total: inPeriod.length, pct: inPeriod.length ? Math.round((done / inPeriod.length) * 100) : 0, paid, backed };
  }, [inPeriod]);

  const strip = useMemo(() => {
    const members = new Set(circles.flatMap((c) => c.members));
    const traded = circles.flatMap((c) => c.markets).filter((m) => m.yes + m.no > 0);
    const avg = traded.length ? Math.round((traded.reduce((t, m) => t + m.trust, 0) / traded.length) * 100) : null;
    const vouches = circles.reduce((t, c) => t + c.positions.filter((p) => p.yes > 0).length, 0);
    const insured = circles.reduce((t, c) => t + c.positions.filter((p) => p.no > 0).length, 0);
    return { members: members.size, avg, vouches, insured, active: circles.filter((c) => c.state === "active").length };
  }, [circles]);

  const pickable = useMemo(
    () => [...circles].sort((a, b) => Number(b.state === "active") - Number(a.state === "active") || b.createdAt - a.createdAt),
    [circles],
  );
  const info = pickable.find((c) => c.id === pick) ?? pickable[0];

  const byId = new Map(net.nodes.map((n) => [n.id, n]));
  const term = q.trim().toLowerCase();
  const hit = (n: TNode) => !!term && n.name.toLowerCase().includes(term);
  const linked = (id: string) => !hover || id === hover || net.edges.some((e) => (e.from === hover && e.to === id) || (e.to === hover && e.from === id));
  const lit = (e: TEdge) => !hover || e.from === hover || e.to === hover;
  const maxAmt = Math.max(1, ...net.edges.map((e) => e.amount));
  const hn = hover ? byId.get(hover) : null;

  return (
    <>
      <section className="tn-head">
        <div className="tn-title">
          <span className="tn-title-icon" aria-hidden>
            <svg viewBox="0 0 24 24">
              <circle cx="9" cy="8.5" r="3.2" />
              <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
              <path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.6.6 2.7 2.2 3 4.7" />
            </svg>
          </span>
          <div>
            <h1>Trust network</h1>
            <p>Who puts real money behind whom, across every gün on Solana. Hover a member for their trust, click to open their passport.</p>
          </div>
        </div>
        <div className="tn-bar">
          <div className="tn-pills" role="tablist" aria-label="Filter circles">
            {FILTERS.map(([f, label, d]) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                className={filter === f ? "on" : ""}
                onClick={() => setFilter(f)}
                disabled={f === "mine" && !me}
                title={f === "mine" && !me ? "Connect a wallet or start as a guest to see your circles" : undefined}
              >
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d={d} />
                </svg>
                {label}
              </button>
            ))}
          </div>
          <div className="tn-legend">
            <span>
              <i className="t-gold" /> You / your circle
            </span>
            <span>
              <i className="t-blue" /> Human
            </span>
            <span>
              <i className="t-purple" /> AI agent
            </span>
            <span>
              <i className="t-grey" /> Pending
            </span>
            <button className="tn-tablebtn" onClick={() => setTable((t) => !t)}>
              {table ? "Graph view" : "Table view"}
            </button>
          </div>
        </div>
      </section>

      <div className="tn-layout">
        <div className="tn-stage">
          {table ? (
            <div className="table-wrap tn-table">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>From</th>
                    <th>To</th>
                    <th>Type</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {net.edges.map((e, i) => (
                    <tr key={i}>
                      <td>{byId.get(e.from)?.name}</td>
                      <td>{byId.get(e.to)?.name}</td>
                      <td>{e.side === "vouch" ? "vouch (YES)" : "insurance (NO)"}</td>
                      <td>{usd(e.amount)} tUSDC</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !net.nodes.length ? (
            <div className="tn-none">No vouches in this view yet. Try “All”, or run the live demo to fill the network.</div>
          ) : (
            <>
              <svg viewBox={`0 0 ${g.W} ${g.H}`} width="100%" role="img" aria-label="Trust network graph" className="tn-svg">
                <defs>
                  <radialGradient id="tn-halo">
                    <stop offset="0" stopColor="#f3d48e" stopOpacity=".75" />
                    <stop offset=".55" stopColor="#f3d48e" stopOpacity=".18" />
                    <stop offset="1" stopColor="#f3d48e" stopOpacity="0" />
                  </radialGradient>
                  {ORB.map(([t, a, b, c]) => (
                    <radialGradient key={t} id={`tn-o-${t}`} cx=".34" cy=".28" r=".85">
                      <stop offset="0" stopColor={a} />
                      <stop offset=".55" stopColor={b} />
                      <stop offset="1" stopColor={c} />
                    </radialGradient>
                  ))}
                  <filter id="tn-glow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="3.2" result="b" />
                    <feMerge>
                      <feMergeNode in="b" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                  <filter id="tn-shadow" x="-40%" y="-40%" width="180%" height="180%">
                    <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#5a3c0c" floodOpacity=".22" />
                  </filter>
                  <marker id="tn-ah-v" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto">
                    <path d="M0,1 L10,5 L0,9 z" fill="#c08a2c" />
                  </marker>
                  <marker id="tn-ah-i" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto">
                    <path d="M0,1 L10,5 L0,9 z" fill="#b66a9a" />
                  </marker>
                </defs>

                {/* orbits + sparkles */}
                <ellipse cx={g.cx} cy={g.cy} rx={g.r2.x * 1.12} ry={g.r2.y * 1.12} fill="url(#tn-halo)" opacity=".35" />
                {[g.r1, { x: (g.r1.x + g.r2.x) / 2, y: (g.r1.y + g.r2.y) / 2 }, g.r2, { x: g.r2.x * 1.16, y: g.r2.y * 1.16 }].map((o, i) => (
                  <ellipse key={i} cx={g.cx} cy={g.cy} rx={o.x} ry={o.y} className={`tn-orbit ${i % 2 ? "faint" : ""}`} />
                ))}
                {SPARKS(g).map((s, i) => (
                  <path
                    key={i}
                    className="tn-spark"
                    style={{ animationDelay: `${(i * 0.37) % 3}s` }}
                    d={`M${s.x},${s.y - s.k} Q${s.x},${s.y} ${s.x + s.k},${s.y} Q${s.x},${s.y} ${s.x},${s.y + s.k} Q${s.x},${s.y} ${s.x - s.k},${s.y} Q${s.x},${s.y} ${s.x},${s.y - s.k}z`}
                  />
                ))}

                {/* edges */}
                {net.edges.map((e, i) => {
                  const a = byId.get(e.from)!;
                  const b = byId.get(e.to)!;
                  const p = curve(a, b);
                  const vouch = e.side === "vouch";
                  const w = (vouch ? 1.6 : 1.3) + (e.amount / maxAmt) * 3.2;
                  return (
                    <g key={i} opacity={lit(e) ? 1 : 0.07} className="tn-edge">
                      <path d={p} fill="none" stroke={vouch ? "#d4a347" : "#c27fa8"} strokeWidth={w} strokeDasharray={vouch ? undefined : "7 6"} strokeLinecap="round" filter={vouch ? "url(#tn-glow)" : undefined} opacity={vouch ? 0.9 : 0.85} markerEnd={`url(#tn-ah-${vouch ? "v" : "i"})`} />
                      {vouch && <path d={p} fill="none" className="tn-flow" strokeWidth={Math.max(1.2, w * 0.5)} />}
                    </g>
                  );
                })}

                {/* nodes */}
                {net.nodes.map((n) => {
                  const dim = !linked(n.id);
                  const text = n.center ? (n.id === me ? "You" : `${n.name} · demo`) : n.name;
                  const pill = Math.max(46, text.length * g.ch + 22);
                  return (
                    <Link key={n.id} href={`/passport/${n.id}`} aria-label={`${n.name}: open trust passport`}>
                      <g
                        className={`tn-node ${n.center ? "center" : ""} ${hit(n) ? "hit" : ""}`}
                        opacity={dim ? 0.22 : 1}
                        onMouseEnter={() => setHover(n.id)}
                        onMouseLeave={() => setHover(null)}
                        onFocus={() => setHover(n.id)}
                        onBlur={() => setHover(null)}
                      >
                        {n.center && <circle cx={n.x} cy={n.y} r={n.r * 2.1} fill="url(#tn-halo)" className="tn-pulse" />}
                        {!n.center && n.mine && <circle cx={n.x} cy={n.y} r={n.r + 6} fill="none" stroke="#d4a347" strokeWidth="1.6" strokeDasharray="3 4" opacity=".9" />}
                        {hit(n) && <circle cx={n.x} cy={n.y} r={n.r + 11} fill="none" stroke="#141a2e" strokeWidth="2" />}
                        <circle cx={n.x} cy={n.y} r={n.r + 14} fill="transparent" />
                        {n.defaults > 0 && <circle cx={n.x} cy={n.y} r={n.r + 4.5} fill="none" stroke="#c23f2e" strokeWidth="3" />}
                        <circle cx={n.x} cy={n.y} r={n.r} fill={`url(#tn-o-${n.tone})`} stroke="#fffaf2" strokeWidth={n.center ? 3 : 2.2} filter="url(#tn-shadow)" />
                        <ellipse cx={n.x - n.r * 0.22} cy={n.y - n.r * 0.48} rx={n.r * 0.52} ry={n.r * 0.26} fill="#fff" opacity=".42" />
                        {n.center ? <People x={n.x} y={n.y} s={n.r * 0.95} /> : n.agent ? <Robot x={n.x} y={n.y} s={n.r * 0.95} /> : (
                          <text x={n.x} y={n.y + n.r * 0.36} textAnchor="middle" className="tn-initial" style={{ fontSize: n.r * 1.02 }}>
                            {n.name[0]}
                          </text>
                        )}
                        <rect x={n.x - pill / 2} y={n.y + n.r + 8} width={pill} height={g.pillH} rx={g.pillH / 2} className={`tn-pill ${n.center ? "gold" : ""}`} />
                        <text x={n.x} y={n.y + n.r + 8 + g.pillH * 0.68} textAnchor="middle" className="tn-name" style={{ fontSize: g.font }}>
                          {text}
                        </text>
                      </g>
                    </Link>
                  );
                })}
              </svg>
              {hn && (
                <div className="tn-tip" style={{ left: `${(hn.x / g.W) * 100}%`, top: `${((hn.y + hn.r) / g.H) * 100}%` }}>
                  <b>
                    {hn.name} <span>{hn.agent ? "AI agent" : "human"}</span>
                  </b>
                  <div className="tn-tip-trust">
                    <em>{hn.trust === null ? "—" : `${hn.trust}%`}</em> trust from the markets
                  </div>
                  <span>
                    backed by {net.edges.filter((e) => e.to === hn.id && e.side === "vouch").length} · insured against by {net.edges.filter((e) => e.to === hn.id && e.side === "insure").length}
                  </span>
                  <span>vouches for {net.edges.filter((e) => e.from === hn.id && e.side === "vouch").length}</span>
                  {hn.defaults > 0 && <span className="no">defaulted {hn.defaults}×</span>}
                  <span className="tn-tip-go">Click to open passport →</span>
                </div>
              )}
            </>
          )}
        </div>

        <aside className="tn-side">
          <div className="tn-summary">
            <div className="tn-sum-head">
              <span className="tn-crown" aria-hidden>
                <svg viewBox="0 0 24 24">
                  <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5z" />
                </svg>
              </span>
              <b>Network summary</b>
              <select value={per} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Period">
                {hasMonth && <option value="month">This month</option>}
                <option value="all">All time</option>
              </select>
            </div>
            <div className="tn-sum-nums">
              <div>
                <strong>{sum.members}</strong>
                <span>Total members</span>
              </div>
              <div>
                <strong>{sum.active}</strong>
                <span>Active circles</span>
              </div>
            </div>
            <div className="tn-prog">
              <div className="tn-prog-row">
                <span>
                  {sum.done} of {sum.total} circles completed
                </span>
                <b>{sum.pct}%</b>
              </div>
              <div className="tn-prog-bar">
                <i style={{ width: `${sum.pct}%` }} />
              </div>
            </div>
            <div className="tn-pooled">
              <Coins />
              <div>
                <span>Total pooled</span>
                <strong>{usd(sum.paid)} tUSDC</strong>
                <small>+ {usd(sum.backed)} tUSDC staked in trust markets</small>
              </div>
              <span className="tn-solcoin" aria-hidden>
                <i />
                <i />
                <i />
              </span>
            </div>
          </div>

          {info && (
            <div className="tn-info">
              <div className="tn-info-head">
                <b>Circle info</b>
                <span className={`tn-status s-${info.state}`}>{info.state === "open" ? "Open" : info.state === "active" ? "Active" : "Completed"}</span>
              </div>
              {pickable.length > 1 && (
                <select className="tn-info-pick" value={info.id} onChange={(e) => setPick(Number(e.target.value))} aria-label="Choose circle">
                  {pickable.slice(0, 40).map((c) => (
                    <option key={c.id} value={c.id}>
                      {label(c)}
                    </option>
                  ))}
                </select>
              )}
              <dl>
                <div>
                  <dt>Created</dt>
                  <dd>{info.createdAt ? new Date(info.createdAt * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}</dd>
                </div>
                <div>
                  <dt>Members</dt>
                  <dd>
                    {info.members.length} / {info.maxMembers}
                  </dd>
                </div>
                <div>
                  <dt>Contribution</dt>
                  <dd>{usd(info.contribution)} tUSDC</dd>
                </div>
                <div>
                  <dt>Network</dt>
                  <dd className="tn-net">
                    <span className="tn-solcoin sm" aria-hidden>
                      <i />
                      <i />
                      <i />
                    </span>
                    Solana devnet
                  </dd>
                </div>
              </dl>
              <Link href={`/circle/${info.id}`} className="tn-details">
                Details <span aria-hidden>→</span>
              </Link>
            </div>
          )}

          <Link href="/demo" className="tn-promo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/art/sol-pedestal.webp" alt="" aria-hidden className="tn-promo-art art-ped" width={375} height={225} decoding="async" />
            <div>
              <span className="tn-promo-brand">
                <span className="tn-solcoin sm" aria-hidden>
                  <i />
                  <i />
                  <i />
                </span>
                Solana
              </span>
              <p>Every vouch is a public transaction. Watch a gün play out live.</p>
            </div>
            <span className="tn-explore">Explore →</span>
          </Link>
        </aside>
      </div>

      <div className="tn-stats">
        <Stat icon="members" value={String(strip.members)} label="Total members" />
        <Stat icon="shield" value={strip.avg === null ? "—" : `${strip.avg}%`} label="Avg trust" />
        <Stat icon="hand" value={String(strip.vouches)} label="Vouches" sub={`${strip.insured} insurance positions`} />
        <Stat icon="circle" value={String(strip.active)} label="Active circles" />
      </div>
    </>
  );
}

function label(c: CircleView) {
  const when = c.createdAt ? new Date(c.createdAt * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
  const base = c.name.startsWith("Demo circle") ? "Demo gün" : c.name.startsWith("Agent Credit Circle") ? "Agent circle" : c.name;
  return `#${c.id} · ${base}${when ? ` · ${when}` : ""}`;
}

const STAT_ICON: Record<string, string> = {
  members: "M9 11.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.6.6 2.7 2.2 3 4.7",
  shield: "M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6zM9 12l2.2 2.2L15.5 10",
  hand: "M7 11.5 10.5 8a2 2 0 0 1 2.8 0l.7.7M3.5 12.5l4 4 2-1 3 2.5c.8.6 1.9.5 2.6-.2l4.4-4.6M14 8.7l3.4-1.7 3.1 4.5",
  circle: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 2.2v3.6M21.8 12h-3.6M12 21.8v-3.6M2.2 12h3.6",
};

function Stat({ icon, value, label, sub }: { icon: string; value: string; label: string; sub?: string }) {
  return (
    <div className="tn-stat">
      <span className="tn-stat-icon" aria-hidden>
        <svg viewBox="0 0 24 24">
          <path d={STAT_ICON[icon]} />
        </svg>
      </span>
      <div>
        <strong>{value}</strong>
        <span>{label}</span>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  );
}

function Coins() {
  return (
    <svg className="tn-coins" viewBox="0 0 56 48" aria-hidden>
      <defs>
        <linearGradient id="tn-coin" x1="0" x2="1">
          <stop offset="0" stopColor="#b47c26" />
          <stop offset=".5" stopColor="#f4d488" />
          <stop offset="1" stopColor="#a8701f" />
        </linearGradient>
      </defs>
      {[0, 1, 2, 3].map((i) => (
        <g key={i} transform={`translate(0 ${-i * 7})`}>
          <rect x="6" y="34" width="44" height="7" fill="url(#tn-coin)" />
          <ellipse cx="28" cy="41" rx="22" ry="5" fill="#8f611c" />
          <ellipse cx="28" cy="34" rx="22" ry="5" fill="#f1cd7c" stroke="#fff0c4" strokeWidth=".8" />
        </g>
      ))}
    </svg>
  );
}

function People({ x, y, s }: { x: number; y: number; s: number }) {
  const k = s / 24;
  return (
    <g transform={`translate(${x - 12 * k} ${y - 12 * k}) scale(${k})`} className="tn-glyph">
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
      <path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.6.6 2.7 2.2 3 4.7" />
    </g>
  );
}

function Robot({ x, y, s }: { x: number; y: number; s: number }) {
  const k = s / 24;
  return (
    <g transform={`translate(${x - 12 * k} ${y - 12 * k}) scale(${k})`} className="tn-glyph">
      <rect x="5" y="8" width="14" height="11" rx="3.2" />
      <path d="M12 8V4.6" />
      <circle cx="12" cy="3.8" r="1.1" className="fill" />
      <circle cx="9.4" cy="13" r="1.25" className="fill" />
      <circle cx="14.6" cy="13" r="1.25" className="fill" />
      <path d="M9.8 16.3h4.4M3 12.5v2.5M21 12.5v2.5" />
    </g>
  );
}

// [tone, highlight, mid, edge]
const ORB: [Tone, string, string, string][] = [
  ["gold", "#fff3cf", "#e6b65a", "#a8711f"],
  ["blue", "#d9ecff", "#5b97e6", "#2a5aa8"],
  ["purple", "#eee3ff", "#9a72e3", "#5b3aa6"],
  ["grey", "#f4f1f6", "#b6b0bd", "#7f7987"],
];

type Geo = { W: number; H: number; cx: number; cy: number; r1: { x: number; y: number }; r2: { x: number; y: number }; cap1: number; rc: number; rn: number; font: number; ch: number; pillH: number };
const GEO: { wide: Geo; compact: Geo } = {
  wide: { W: 960, H: 640, cx: 480, cy: 305, r1: { x: 250, y: 170 }, r2: { x: 420, y: 262 }, cap1: 7, rc: 50, rn: 28, font: 13.5, ch: 7.8, pillH: 24 },
  compact: { W: 560, H: 700, cx: 280, cy: 335, r1: { x: 150, y: 165 }, r2: { x: 232, y: 278 }, cap1: 7, rc: 44, rn: 27, font: 17, ch: 9.6, pillH: 28 },
};

function SPARKS(g: Geo) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: 16 }, () => {
    const a = rnd() * Math.PI * 2;
    const k = 0.55 + rnd() * 0.75;
    return { x: g.cx + Math.cos(a) * g.r2.x * k * 1.05, y: g.cy + Math.sin(a) * g.r2.y * k * 1.05, k: 3 + rnd() * 4 };
  });
}

/** Quadratic curve from a to b, ending at b's rim, bent to one side so A→B and B→A don't overlap. */
function curve(a: TNode, b: TNode) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  const bend = Math.min(60, d * 0.16);
  const mx = (a.x + b.x) / 2 - (dy / d) * bend;
  const my = (a.y + b.y) / 2 + (dx / d) * bend;
  const tl = Math.hypot(b.x - mx, b.y - my) || 1;
  const sl = Math.hypot(a.x - mx, a.y - my) || 1;
  const ex = b.x - ((b.x - mx) / tl) * (b.r + 7);
  const ey = b.y - ((b.y - my) / tl) * (b.r + 7);
  const sx = a.x + ((mx - a.x) / sl) * (a.r + 3);
  const sy = a.y + ((my - a.y) / sl) * (a.r + 3);
  return `M${sx.toFixed(1)},${sy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`;
}

function build(s: ChainState, circles: CircleView[], me: string | undefined, ali: string | undefined, g: Geo) {
  // Aggregate positions into from→to edges (skip self-stake).
  const agg = new Map<string, TEdge>();
  for (const c of circles)
    for (const p of c.positions) {
      const m = c.markets.find((x) => x.pda === p.market);
      if (!m || m.member === p.owner) continue;
      for (const side of ["vouch", "insure"] as const) {
        const amt = side === "vouch" ? p.yes : p.no;
        if (!(amt > 0)) continue;
        const k = `${p.owner}>${m.member}>${side}`;
        const e = agg.get(k) ?? { from: p.owner, to: m.member, side, amount: 0 };
        e.amount = Math.round((e.amount + amt) * 100) / 100;
        agg.set(k, e);
      }
    }
  const named = (id: string) => !!s.people[id] || (!!me && id === me);
  const edges = [...agg.values()].filter((e) => named(e.from) && named(e.to));
  const ids = new Set(edges.flatMap((e) => [e.from, e.to]));
  for (const c of circles) for (const m of c.members) if (named(m)) ids.add(m);
  if (!ids.size) return { nodes: [] as TNode[], edges: [] as TEdge[] };

  const deg = (id: string) => edges.filter((e) => e.from === id || e.to === id).length;
  const center = (me && ids.has(me) && me) || (ali && ids.has(ali) && ali) || [...ids].sort((a, b) => deg(b) - deg(a))[0];
  const myCircles = circles.filter((c) => c.members.includes(center));
  const mine = new Set(myCircles.flatMap((c) => c.members));

  // Rings: direct links to the center first, everyone else on the outer orbit.
  const adj = new Set(edges.filter((e) => e.from === center || e.to === center).map((e) => (e.from === center ? e.to : e.from)));
  const rest = [...ids].filter((id) => id !== center);
  const score = (id: string) => (adj.has(id) ? 2 : 0) + (mine.has(id) ? 1 : 0);
  rest.sort((a, b) => score(b) - score(a) || deg(b) - deg(a) || (s.people[a] ?? a).localeCompare(s.people[b] ?? b));
  const inner = rest.slice(0, g.cap1);
  const outer = rest.slice(g.cap1);
  // Alternate humans and agents around the inner ring so colours spread out.
  inner.sort((a, b) => (s.people[a] ?? a).localeCompare(s.people[b] ?? b));

  const trustOf = (id: string) => {
    const ms = circles.flatMap((c) => c.markets).filter((m) => m.member === id && m.yes + m.no > 0);
    return ms.length ? Math.round((ms.reduce((t, m) => t + m.trust, 0) / ms.length) * 100) : null;
  };
  const make = (id: string, x: number, y: number, r: number, isCenter: boolean): TNode => {
    const agent = s.kinds?.[id] === "agent";
    const memberOf = circles.filter((c) => c.members.includes(id));
    const pending = !isCenter && memberOf.length > 0 && memberOf.every((c) => c.state === "open") && deg(id) === 0;
    return {
      id,
      name: s.people[id] ?? (id === me ? "You" : `${id.slice(0, 4)}…`),
      agent,
      tone: isCenter ? "gold" : pending ? "grey" : agent ? "purple" : "blue",
      center: isCenter,
      mine: mine.has(id),
      defaults: s.reputations.find((r) => r.wallet === id)?.defaults ?? 0,
      trust: trustOf(id),
      x,
      y,
      r,
    };
  };

  const nodes: TNode[] = [make(center, g.cx, g.cy, g.rc, true)];
  const place = (list: string[], o: { x: number; y: number }, off: number) =>
    list.forEach((id, i) => {
      const a = -Math.PI / 2 + off + (i / list.length) * Math.PI * 2;
      nodes.push(make(id, g.cx + Math.cos(a) * o.x, g.cy + Math.sin(a) * o.y, g.rn + Math.min(5, deg(id) * 0.5), false));
    });
  place(inner, g.r1, inner.length % 2 ? 0 : Math.PI / inner.length);
  place(outer, g.r2, outer.length ? Math.PI / (outer.length * 2) + 0.2 : 0);
  return { nodes, edges };
}
