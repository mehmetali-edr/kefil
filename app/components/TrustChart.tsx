"use client";
// Line chart of each member's trust (price of YES) over the circle's events.
// Colors: validated dark categorical palette, assigned in join order.
import { useEffect, useMemo, useRef, useState } from "react";
import type { TrustSeries } from "@/lib/history";
import type { ChainState } from "@/lib/chain";
import { nameOf } from "./Bits";

const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#9887ef", "#0aac23", "#eb6263"];
const W = 760;
const H = 300;
const PAD = { l: 44, r: 92, t: 16, b: 34 };

export function TrustChart({ circleId, version, state }: { circleId: number; version: string; state: ChainState }) {
  const [data, setData] = useState<TrustSeries | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let stop = false;
    fetch(`/api/history?circle=${circleId}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => !stop && !j.error && setData(j))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [circleId, version]);

  const pts = useMemo(() => data?.points ?? [], [data]);
  if (!data) return <div className="card pad note">Replaying the circle&apos;s on-chain history…</div>;
  if (pts.length < 2) return null;

  const n = pts.length;
  const x = (i: number) => PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / 100) * (H - PAD.t - PAD.b);
  const color = (w: string) => SERIES[data.members.indexOf(w) % SERIES.length];
  // Step-after path: a price holds until the next event changes it.
  const path = (w: string) => {
    let d = "";
    let started = false;
    pts.forEach((p, i) => {
      const v = p.values[w];
      if (v === undefined) return;
      if (!started) {
        d += `M${x(i)},${y(v)}`;
        started = true;
      } else d += `H${x(i)}V${y(v)}`;
    });
    return d;
  };
  // End labels, nudged apart so they never collide.
  const ends = data.members
    .map((w) => ({ w, v: pts[n - 1].values[w] ?? 0 }))
    .sort((a, b) => b.v - a.v)
    .map((e) => ({ ...e, yy: y(e.v) }));
  for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 15) ends[i].yy = ends[i - 1].yy + 15;

  const onMove = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const defaults = pts.map((p, i) => ({ p, i })).filter(({ p }) => p.kind === "default");
  const hp = hover !== null ? pts[hover] : null;

  return (
    <div className="card pad col" style={{ gap: 12 }}>
      <div className="row between wrap">
        <div>
          <div className="eyebrow">Live trust chart · rebuilt from on-chain events</div>
          <p className="note">Price of YES per member after each event: vouches lift it, insurance lowers it, a default drops it to 0%.</p>
        </div>
        <button className="btn ghost sm" onClick={() => setTable((t) => !t)}>{table ? "Chart" : "Table"}</button>
      </div>
      <div className="legend">
        {data.members.map((w) => (
          <span key={w}>
            <i style={{ background: color(w) }} /> {state.kinds?.[w] === "agent" ? "🤖 " : state.kinds?.[w] ? "👤 " : ""}{nameOf(state, w)}
          </span>
        ))}
      </div>
      {table ? (
        <div style={{ overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Event</th>
                {data.members.map((w) => <th key={w}>{nameOf(state, w)}</th>)}
              </tr>
            </thead>
            <tbody>
              {pts.map((p, i) => (
                <tr key={i}>
                  <td>{p.label}</td>
                  {data.members.map((w) => <td key={w}>{p.values[w] === undefined ? "–" : `${p.values[w]}%`}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ position: "relative" }}>
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", display: "block", touchAction: "none" }} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Trust score of each member over the circle's events">
            {data.rounds.map((r, k) => {
              const x0 = x(r.index);
              const x1 = k + 1 < data.rounds.length ? x(data.rounds[k + 1].index) : x(n - 1);
              return (
                <g key={k}>
                  {k % 2 === 0 && <rect x={x0} y={PAD.t} width={Math.max(0, x1 - x0)} height={H - PAD.t - PAD.b} fill="rgba(20,26,46,.025)" />}
                  <line x1={x0} x2={x0} y1={PAD.t} y2={H - PAD.b} stroke="rgba(20,26,46,.16)" strokeDasharray="3 4" />
                  <text x={x0 + 4} y={H - PAD.b + 16} fontSize="11" style={{ fill: "var(--muted)" }}>R{r.round + 1}</text>
                </g>
              );
            })}
            {[0, 50, 100].map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="rgba(20,26,46,.08)" />
                <text x={PAD.l - 8} y={y(v) + 4} fontSize="11" textAnchor="end" style={{ fill: "var(--muted)" }}>{v}%</text>
              </g>
            ))}
            <text x={PAD.l} y={H - 6} fontSize="11" style={{ fill: "var(--muted)" }}>joins &amp; vouches</text>
            {data.members.map((w) => (
              <path key={w} d={path(w)} fill="none" stroke={color(w)} strokeWidth="2" strokeLinejoin="round" />
            ))}
            {defaults.map(({ p, i }) =>
              data.members.filter((w) => p.values[w] === 0).slice(0, 1).map((w) => (
                <g key={i + w}>
                  <circle cx={x(i)} cy={y(0)} r="5" fill={color(w)} stroke="#fffaf2" strokeWidth="2" />
                  <text x={x(i) + 8} y={y(0) - 8} fontSize="11.5" fontWeight="700" style={{ fill: "var(--text)" }}>{p.label.split(":")[0]}</text>
                </g>
              ))
            )}
            {ends.map((e) => (
              <g key={e.w}>
                <circle cx={x(n - 1)} cy={y(e.v)} r="4" fill={color(e.w)} stroke="#fffaf2" strokeWidth="2" />
                <text x={x(n - 1) + 9} y={e.yy + 4} fontSize="11.5" style={{ fill: "var(--text)" }}>{nameOf(state, e.w)} {Math.round(e.v)}%</text>
              </g>
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="rgba(20,26,46,.4)" />}
            {hover !== null &&
              data.members.map((w) => (hp!.values[w] === undefined ? null : <circle key={w} cx={x(hover)} cy={y(hp!.values[w])} r="4" fill={color(w)} stroke="#fffaf2" strokeWidth="2" />))}
          </svg>
          {hp && (
            <div className="chart-tip" style={{ left: `${(x(hover!) / W) * 100}%` }}>
              <b>{hp.label}</b>
              {data.members.filter((w) => hp.values[w] !== undefined).map((w) => (
                <div key={w} className="row between" style={{ gap: 14 }}>
                  <span><i style={{ background: color(w) }} /> {nameOf(state, w)}</span>
                  <span>{hp.values[w]}%</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
