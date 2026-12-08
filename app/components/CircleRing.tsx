"use client";
// The circle as a ring: members around a glowing pot, the current recipient
// highlighted and coins flying from payers to the centre.
import { SOLID } from "./Bits";

export type RingMember = { name: string; trust: number; paid?: boolean; defaulted?: boolean; turn?: boolean; received?: boolean; order?: number };

export function CircleRing({ members, pot, label }: { members: RingMember[]; pot: string; label?: string }) {
  const n = members.length || 5;
  const R = 160;
  const pos = (i: number) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return [250 + Math.cos(a) * R, 250 + Math.sin(a) * R];
  };
  return (
    <div className="ring-wrap">
      <svg viewBox="0 0 500 500">
        <defs>
          <radialGradient id="ring-pot" cx="0.5" cy="0.45" r="0.6">
            <stop offset="0" stopColor="#fff1c9" />
            <stop offset="0.45" stopColor="#f3c06b" />
            <stop offset="1" stopColor="#a8642a" />
          </radialGradient>
          <radialGradient id="ring-glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#f3c06b" stopOpacity="0.45" />
            <stop offset="1" stopColor="#f3c06b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ring-line" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe3a8" stopOpacity="0.6" />
            <stop offset="1" stopColor="#e89a4c" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        <circle cx="250" cy="250" r="235" fill="url(#ring-glow)" />
        <g className="ring-spin">
          <circle cx="250" cy="250" r="205" fill="none" stroke="url(#ring-line)" strokeWidth="1" strokeDasharray="2 10" />
          <circle cx="250" cy="250" r="118" fill="none" stroke="url(#ring-line)" strokeWidth="1" strokeDasharray="1 7" />
        </g>
        <circle cx="250" cy="250" r={R} fill="none" stroke="rgba(201,162,90,.45)" strokeWidth="2" />

        {/* coins from payers to the pot */}
        {members.map((m, i) => {
          if (!m.paid || m.defaulted) return null;
          const [x, y] = pos(i);
          return (
            <circle key={"c" + i} r="5" fill="#ffd98a" className="coin-fly" style={{ animationDelay: `${i * 0.45}s` }}>
              <animateMotion dur="2.6s" repeatCount="indefinite" begin={`${i * 0.45}s`} path={`M${x},${y} Q${(x + 250) / 2 + 30},${(y + 250) / 2 - 30} 250,250`} />
            </circle>
          );
        })}

        {/* the pot */}
        <circle cx="250" cy="250" r="62" fill="url(#ring-pot)" />
        <circle cx="250" cy="250" r="70" fill="none" stroke="#f3c06b" strokeOpacity="0.35" strokeWidth="1.5" className="pulse" />
        <text x="250" y="246" textAnchor="middle" fill="#3a1a0a" fontSize="22" fontWeight="800">{pot}</text>
        <text x="250" y="268" textAnchor="middle" fill="#5a2a10" fontSize="11" fontWeight="700" letterSpacing="1.5">{label ?? "POT"}</text>

        {members.map((m, i) => {
          const [x, y] = pos(i);
          const color = SOLID[m.name] ?? "#ccc";
          const t = Math.max(0, Math.min(1, m.trust));
          const C = 2 * Math.PI * 34;
          return (
            <g key={m.name + i} transform={`translate(${x} ${y})`} opacity={m.defaulted ? 0.75 : 1}>
              {m.turn && <circle r="46" fill="none" stroke="#ffe3a8" strokeWidth="2" className="pulse" />}
              <circle r="34" fill="rgba(20,26,46,.06)" stroke="rgba(20,26,46,.1)" strokeWidth="5" />
              <circle r="34" fill="none" stroke={m.defaulted ? "#ff7a6b" : "#5fd3a0"} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${C * t} ${C}`} transform="rotate(-90)" style={{ transition: "stroke-dasharray .8s" }} />
              <circle r="26" fill={m.defaulted ? "#555" : color} />
              <text y="8" textAnchor="middle" fontSize="22" fontWeight="800" fill="#2a1208">{m.name[0]}</text>
              <text y="56" textAnchor="middle" fontSize="13" fontWeight="700" style={{ fill: "var(--text)" }}>{m.name}</text>
              <text y="72" textAnchor="middle" fontSize="11" style={{ fill: m.defaulted ? "var(--no)" : "var(--muted)" }}>
                {m.defaulted ? "defaulted" : `trust ${Math.round(t * 100)}%`}
              </text>
              {m.order !== undefined && (
                <g transform="translate(26 -26)">
                  <circle r="11" fill={m.received ? "#5fd3a0" : "#141a2e"} stroke="#f3c06b" strokeWidth="1.5" />
                  <text y="4" textAnchor="middle" fontSize="11" fontWeight="800" fill={m.received ? "#08261a" : "#f3c06b"}>
                    {m.order + 1}
                  </text>
                </g>
              )}
              {m.defaulted && <path d="M-14 -14 L14 14 M14 -14 L-14 14" stroke="#ff7a6b" strokeWidth="4" strokeLinecap="round" />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
