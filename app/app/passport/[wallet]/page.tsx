"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { explorer, short } from "@/lib/chain";
import { Avatar } from "@/components/Bits";
import { ScoreRing } from "@/components/Discover";
import type { Passport, PassportCircle, PassportEdge } from "@/lib/passport";

export default function PassportPage({ params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = use(params);
  const [p, setP] = useState<Passport | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`/api/passport?wallet=${wallet}`)
      .then((r) => r.json())
      .then((j) => (j.error ? setErr(j.error) : setP(j)))
      .catch((e) => setErr(String(e)));
  }, [wallet]);

  if (err) return <div className="empty">{err}</div>;
  if (!p) return <div className="empty">Reading this wallet&apos;s history from devnet…</div>;
  const s = p.summary;
  const share = () => {
    navigator.clipboard?.writeText(location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const recoveries = p.circles.reduce((a, c) => a + c.recovered.length, 0);

  return (
    <div className="passport">
      <div className="card pad passport-head">
        <Avatar name={p.name} size="lg" out={!!s?.defaults} />
        <div className="col" style={{ gap: 6, minWidth: 0 }}>
          <div className="eyebrow">Kefil trust passport · {p.kind === "agent" ? "🤖 AI agent" : "👤 human"}</div>
          <h1 className="serif" style={{ fontSize: 44, lineHeight: 1.05 }}>
            {p.name}
          </h1>
          {p.role && <p className="muted">{p.role}</p>}
          <p className="note">
            <a className="gold" href={explorer("address", p.wallet)} target="_blank" rel="noreferrer">
              {short(p.wallet)}↗
            </a>{" "}
            · credit history from public on-chain records, no bank needed
          </p>
          <div className="row wrap" style={{ gap: 8, marginTop: 4 }}>
            {s && <span className={`chip ${s.defaults ? "no" : s.completed ? "gold" : ""}`}>{s.tier}</span>}
            {p.rank > 0 && (
              <span className="chip">
                #{p.rank} of {p.of} on Kefil
              </span>
            )}
            {recoveries > 0 && <span className="chip recovered">↺ recovered {recoveries}×</span>}
            <button className="btn ghost sm" onClick={share}>
              {copied ? "Link copied ✓" : "Share passport"}
            </button>
          </div>
        </div>
        {s && <ScoreRing score={s.score} />}
      </div>

      {s && (
        <div className="stats passport-stats">
          <Stat label="Circles completed" value={s.completed} tone="yes" />
          <Stat label="Defaults" value={s.defaults} tone={s.defaults ? "no" : ""} />
          <Stat label="Recovered rounds" value={recoveries} />
          <Stat label="Average trust" value={`${s.avgTrust}%`} />
          <Stat label="Vouches received" value={s.vouchesReceived} />
          <Stat label="Next self-stake" value={`${s.nextStake} tUSDC`} tone={s.nextStake < 20 ? "yes" : s.nextStake > 20 ? "no" : ""} />
        </div>
      )}

      <div className="card pad">
        <div className="eyebrow">Trust in each circle, oldest first</div>
        <p className="note" style={{ margin: "4px 0 10px" }}>
          The share of each circle&apos;s trust market that bet on {p.name} paying every round (YES ÷ YES+NO).
        </p>
        <TrustHistory circles={p.circles} />
      </div>

      <div className="passport-cols">
        <EdgeList title={`Who vouched for ${p.name}`} empty="Nobody has backed this wallet yet." edges={p.backedBy} />
        <EdgeList title={`Whom ${p.name} vouched for`} empty="This wallet hasn't backed anyone yet." edges={p.backed} />
      </div>

      <div className="card pad">
        <div className="eyebrow" style={{ marginBottom: 8 }}>
          Circles
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Circle</th>
                <th>Installment</th>
                <th>Rounds paid</th>
                <th>Trust</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {p.circles.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link className="gold" href={`/circle/${c.id}`}>
                      {c.name}
                    </Link>
                  </td>
                  <td>{c.contribution} tUSDC</td>
                  <td>
                    {c.roundsPaid}/{c.rounds}
                    {c.recovered.length > 0 && <span className="chip recovered" style={{ marginLeft: 6 }}>↺ R{c.recovered.map((r) => r + 1).join(", R")}</span>}
                  </td>
                  <td>{c.trust}%</td>
                  <td>{outcomeChip(c)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="card stat">
      <span>{label}</span>
      <b className={tone}>{value}</b>
    </div>
  );
}

function outcomeChip(c: PassportCircle) {
  if (c.defaulted) return <span className="chip no">✕ defaulted</span>;
  if (c.outcome === "yes") return <span className="chip yes">✓ finished</span>;
  if (c.state === "open") return <span className="chip">filling</span>;
  return <span className="chip">in progress</span>;
}

function EdgeList({ title, edges, empty }: { title: string; edges: PassportEdge[]; empty: string }) {
  return (
    <div className="card pad">
      <div className="eyebrow" style={{ marginBottom: 8 }}>
        {title}
      </div>
      {!edges.length && <p className="note">{empty}</p>}
      <div className="col" style={{ gap: 8 }}>
        {edges.map((e, i) => (
          <div key={i} className="row" style={{ gap: 10 }}>
            <Avatar name={e.name} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <Link href={`/passport/${e.wallet}`} className="name-link">
                <b>{e.name}</b>
              </Link>{" "}
              <span className="note">{e.kind === "agent" ? "🤖" : "👤"}</span>
              <div className="note">
                {e.side === "vouch" ? "vouched" : "insured against"} {e.amount} tUSDC · {e.circleName}
              </div>
            </div>
            <span className={`chip ${e.side === "vouch" ? "yes" : "no"}`}>{e.side}</span>
            {e.result !== "open" && <span className={`chip ${e.result === "won" ? "yes" : ""}`}>{e.result}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Single series: trust % per circle. Dots carry the outcome (✓ / ✕ / open), with a hover readout. */
function TrustHistory({ circles }: { circles: PassportCircle[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!circles.length) return <p className="note">No circles yet.</p>;
  const W = 720;
  const H = 200;
  const L = 80;
  const R = 60;
  const T = 14;
  const B = 34;
  const x = (i: number) => (circles.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (circles.length - 1));
  const y = (v: number) => T + ((100 - v) * (H - T - B)) / 100;
  const line = circles.map((c, i) => `${i ? "L" : "M"}${x(i)},${y(c.trust)}`).join(" ");
  const h = hover !== null ? circles[hover] : null;
  return (
    <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Trust per circle">
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.08)" />
            <text x={L - 40} y={y(v) + 4} textAnchor="end" fontSize="11" fill="rgba(255,240,225,0.55)">
              {v}%
            </text>
          </g>
        ))}
        <path d={line} fill="none" stroke="#338ced" strokeWidth={2} />
        {circles.map((c, i) => (
          <g key={c.id} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <circle cx={x(i)} cy={y(c.trust)} r={14} fill="transparent" />
            <circle cx={x(i)} cy={y(c.trust)} r={hover === i ? 6 : 5} fill={c.defaulted ? "#eb6263" : c.outcome === "yes" ? "#00a888" : "#338ced"} stroke="#241713" strokeWidth={2} />
            <text x={x(i)} y={H - 12} textAnchor="middle" fontSize="11" fill="rgba(255,240,225,0.6)">
              {c.defaulted ? "✕ " : c.outcome === "yes" ? "✓ " : ""}
              {c.name.length > 16 ? c.name.slice(0, 15) + "…" : c.name}
            </text>
          </g>
        ))}
      </svg>
      {h && (
        <div className="chart-tip" style={{ left: `${(x(hover!) / W) * 100}%`, top: 0 }}>
          <b>{h.name}</b>
          <br />
          trust {h.trust}% · {h.roundsPaid}/{h.rounds} rounds paid
          <br />
          {h.defaulted ? "defaulted" : h.outcome === "yes" ? "finished, settled YES" : "in progress"}
          {h.recovered.length ? ` · recovered R${h.recovered.map((r) => r + 1).join(", R")}` : ""}
        </div>
      )}
    </div>
  );
}
