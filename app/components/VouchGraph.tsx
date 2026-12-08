"use client";
// Vouch network: who backed whom with money, across every circle.
// Green solid arrow = vouch (YES), coral dashed arrow = insurance (NO).
// Nodes are wallets: 👤 humans and 🤖 agents; a red ring marks a default.
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ChainState } from "@/lib/chain";
import { SOLID } from "./Bits";

type Node = { id: string; name: string; agent: boolean; defaults: number; recovered: number; x: number; y: number; vx: number; vy: number; deg: number };
type Edge = { from: string; to: string; side: "vouch" | "insure"; amount: number; circles: number };

const VOUCH = "#00a888";
const INSURE = "#eb6263";
const W = 900;
const H = 520;

export function VouchGraph({ state }: { state: ChainState }) {
  const [hover, setHover] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "vouch" | "insure">("all");
  const [table, setTable] = useState(false);

  const { nodes, edges } = useMemo(() => build(state), [state]);
  const shown = edges.filter((e) => filter === "all" || e.side === filter);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const lit = (e: Edge) => !hover || e.from === hover || e.to === hover;
  const maxAmt = Math.max(1, ...edges.map((e) => e.amount));
  const hn = hover ? byId.get(hover) : null;

  return (
    <div className="card pad vouch-graph">
      <div className="row between wrap" style={{ gap: 10 }}>
        <div>
          <div className="eyebrow">Vouch network · every circle, on-chain</div>
          <h3 className="serif" style={{ fontSize: 26 }}>
            Who puts money behind whom
          </h3>
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          {(["all", "vouch", "insure"] as const).map((f) => (
            <button key={f} className={`btn sm ${filter === f ? "" : "ghost"}`} onClick={() => setFilter(f)}>
              {f === "all" ? "All" : f === "vouch" ? "Vouches" : "Insurance"}
            </button>
          ))}
          <button className="btn ghost sm" onClick={() => setTable((t) => !t)}>
            {table ? "Graph" : "Table"}
          </button>
        </div>
      </div>
      <div className="legend row wrap" style={{ gap: 16, margin: "8px 0" }}>
        <span>
          <i style={{ background: VOUCH }} /> vouch (YES)
        </span>
        <span>
          <i style={{ background: `repeating-linear-gradient(90deg, ${INSURE} 0 5px, transparent 5px 8px)` }} /> insurance (NO)
        </span>
        <span>👤 human · 🤖 agent</span>
        <span>
          <i style={{ background: INSURE, height: 10, width: 10, borderRadius: 5 }} /> ring = defaulted
        </span>
        <span className="note">Hover a wallet to trace its links, click to open its passport.</span>
      </div>
      {table ? (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
                <th>Type</th>
                <th>Total</th>
                <th>Circles</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e, i) => (
                <tr key={i}>
                  <td>{byId.get(e.from)?.name}</td>
                  <td>{byId.get(e.to)?.name}</td>
                  <td>{e.side}</td>
                  <td>{e.amount} tUSDC</td>
                  <td>{e.circles}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ position: "relative" }}>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Vouch network graph">
            <defs>
              {[VOUCH, INSURE].map((c) => (
                <marker key={c} id={`arrow-${c.slice(1)}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 z" fill={c} />
                </marker>
              ))}
            </defs>
            {shown.map((e, i) => {
              const a = byId.get(e.from)!;
              const b = byId.get(e.to)!;
              const r = radius(b) + 4;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const d = Math.hypot(dx, dy) || 1;
              // Curve a little so A→B and B→A don't overlap.
              const mx = (a.x + b.x) / 2 - (dy / d) * 18;
              const my = (a.y + b.y) / 2 + (dx / d) * 18;
              const ex = b.x - ((b.x - mx) / Math.hypot(b.x - mx, b.y - my)) * r;
              const ey = b.y - ((b.y - my) / Math.hypot(b.x - mx, b.y - my)) * r;
              const c = e.side === "vouch" ? VOUCH : INSURE;
              return (
                <path
                  key={i}
                  d={`M${a.x},${a.y} Q${mx},${my} ${ex},${ey}`}
                  fill="none"
                  stroke={c}
                  strokeWidth={1.5 + (e.amount / maxAmt) * 3}
                  strokeDasharray={e.side === "insure" ? "6 4" : undefined}
                  opacity={lit(e) ? 0.9 : 0.08}
                  markerEnd={`url(#arrow-${c.slice(1)})`}
                />
              );
            })}
            {nodes.map((n) => {
              const r = radius(n);
              const dim = hover && hover !== n.id && !edges.some((e) => (e.from === hover && e.to === n.id) || (e.to === hover && e.from === n.id));
              return (
                <Link key={n.id} href={`/passport/${n.id}`}>
                  <g onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} opacity={dim ? 0.25 : 1} style={{ cursor: "pointer" }}>
                    <circle cx={n.x} cy={n.y} r={r + 8} fill="transparent" />
                    {n.defaults > 0 && <circle cx={n.x} cy={n.y} r={r + 4} fill="none" stroke={INSURE} strokeWidth={2.5} />}
                    <circle cx={n.x} cy={n.y} r={r} fill={SOLID[n.name] ?? "#8a7a6a"} stroke="#fffaf2" strokeWidth={2} />
                    <text x={n.x} y={n.y + 5} textAnchor="middle" fontSize={n.agent ? 15 : 14} fontWeight={700} fill="#1b100d">
                      {n.agent ? "🤖" : n.name[0]}
                    </text>
                    <text x={n.x} y={n.y + r + 16} textAnchor="middle" fontSize="12" style={{ fill: "var(--text)" }}>
                      {n.name}
                    </text>
                  </g>
                </Link>
              );
            })}
          </svg>
          {hn && (
            <div className="chart-tip" style={{ left: `${(hn.x / W) * 100}%`, top: `${(hn.y / H) * 100 + 6}%` }}>
              <b>
                {hn.agent ? "🤖" : "👤"} {hn.name}
              </b>
              <span>
                backed by {edges.filter((e) => e.to === hn.id && e.side === "vouch").length} · insured against by {edges.filter((e) => e.to === hn.id && e.side === "insure").length}
              </span>
              <span>
                vouches for {edges.filter((e) => e.from === hn.id && e.side === "vouch").length} · insures against {edges.filter((e) => e.from === hn.id && e.side === "insure").length}
              </span>
              {hn.defaults > 0 && <span className="no">defaulted {hn.defaults}×</span>}
              {hn.recovered > 0 && <span>↺ recovered {hn.recovered}×</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const radius = (n: Node) => 13 + Math.min(10, n.deg * 1.2);

function build(s: ChainState) {
  const agg = new Map<string, Edge & { set: Set<number> }>();
  for (const c of s.circles)
    for (const p of c.positions) {
      const m = c.markets.find((x) => x.pda === p.market);
      if (!m || m.member === p.owner) continue;
      for (const side of ["vouch", "insure"] as const) {
        const amt = side === "vouch" ? p.yes : p.no;
        if (!(amt > 0)) continue;
        const k = `${p.owner}>${m.member}>${side}`;
        const e = agg.get(k) ?? { from: p.owner, to: m.member, side, amount: 0, circles: 0, set: new Set<number>() };
        e.amount = Math.round((e.amount + amt) * 100) / 100;
        e.set.add(c.id);
        e.circles = e.set.size;
        agg.set(k, e);
      }
    }
  const edges: Edge[] = [...agg.values()].map(({ set: _s, ...e }) => e);
  const ids = [...new Set(edges.flatMap((e) => [e.from, e.to]))].filter((id) => s.people[id]);
  const nodes: Node[] = ids.map((id, i) => {
    const rep = s.reputations.find((r) => r.wallet === id);
    const a = (i / ids.length) * Math.PI * 2;
    return {
      id,
      name: s.people[id],
      agent: s.kinds?.[id] === "agent",
      defaults: rep?.defaults ?? 0,
      recovered: (s.recoveries ?? []).filter((r) => r.member === id).length,
      x: W / 2 + Math.cos(a) * 200,
      y: H / 2 + Math.sin(a) * 170,
      vx: 0,
      vy: 0,
      deg: edges.filter((e) => e.from === id || e.to === id).length,
    };
  });
  const known = new Set(ids);
  const live = edges.filter((e) => known.has(e.from) && known.has(e.to));
  // Small deterministic force layout: repulsion, springs on edges, gravity to the center.
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  for (let it = 0; it < 400; it++) {
    const cool = 1 - it / 400;
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const d2 = Math.max(dx * dx + dy * dy, 100);
        const f = 26000 / d2;
        const d = Math.sqrt(d2);
        dx /= d;
        dy /= d;
        a.vx += dx * f;
        a.vy += dy * f;
        b.vx -= dx * f;
        b.vy -= dy * f;
      }
    for (const e of live) {
      const a = nodes[idx.get(e.from)!];
      const b = nodes[idx.get(e.to)!];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const f = (d - 170) * 0.02;
      a.vx += (dx / d) * f;
      a.vy += (dy / d) * f;
      b.vx -= (dx / d) * f;
      b.vy -= (dy / d) * f;
    }
    for (const n of nodes) {
      n.vx += (W / 2 - n.x) * 0.004;
      n.vy += (H / 2 - n.y) * 0.006;
      n.x = Math.min(W - 50, Math.max(50, n.x + n.vx * cool));
      n.y = Math.min(H - 40, Math.max(30, n.y + n.vy * cool));
      n.vx *= 0.5;
      n.vy *= 0.5;
    }
  }
  return { nodes, edges: live };
}
