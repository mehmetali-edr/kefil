"use client";
import { useEffect, useState } from "react";
import { short, type ChainState } from "@/lib/chain";

export function Logo() {
  // Gold ring of five beads with one hand-off arc: the circle and the pot.
  return (
    <svg viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="lg-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe3a8" />
          <stop offset="1" stopColor="#e89a4c" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="11" fill="none" stroke="url(#lg-gold)" strokeWidth="1.6" opacity="0.55" />
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        return <circle key={i} cx={16 + Math.cos(a) * 11} cy={16 + Math.sin(a) * 11} r={i === 0 ? 3.2 : 2.3} fill="url(#lg-gold)" />;
      })}
      <circle cx="16" cy="16" r="4" fill="url(#lg-gold)" />
    </svg>
  );
}

const PALETTE: Record<string, string> = {
  Ali: "linear-gradient(135deg,#ffd98a,#f0a64e)",
  Ayşe: "linear-gradient(135deg,#ffc0a0,#e9775a)",
  Can: "linear-gradient(135deg,#d8c3ff,#9a7be0)",
  Deniz: "linear-gradient(135deg,#a8e6ff,#4fa3d1)",
  Ece: "linear-gradient(135deg,#b8f0c8,#4fbf87)",
  Selin: "linear-gradient(135deg,#ffe0f0,#e070a8)",
  Mert: "linear-gradient(135deg,#e0e8a0,#a8b84a)",
  Zeynep: "linear-gradient(135deg,#c8f0f0,#40b8b0)",
  Burak: "linear-gradient(135deg,#d8d0c8,#8a7a6a)",
  ComputeBot: "linear-gradient(135deg,#bfe0ff,#5b8def)",
  ScraperBot: "linear-gradient(135deg,#d9f7c4,#7cc35a)",
  TraderBot: "linear-gradient(135deg,#ffe2b8,#e08a3c)",
  FlakyBot: "linear-gradient(135deg,#e6dcf5,#9c86c9)",
};
export const SOLID: Record<string, string> = { Ali: "#f0a64e", Ayşe: "#e9775a", Can: "#9a7be0", Deniz: "#4fa3d1", Ece: "#4fbf87", Selin: "#e070a8", Mert: "#a8b84a", Zeynep: "#40b8b0", Burak: "#8a7a6a", ComputeBot: "#5b8def", ScraperBot: "#7cc35a", TraderBot: "#e08a3c", FlakyBot: "#9c86c9" };

export function isAgent(s: ChainState | null, w: string) {
  return s?.kinds?.[w] === "agent";
}
/** 🤖 / 👤 tag: on-chain both are plain wallets, the label is off-chain. */
export function KindTag({ s, w }: { s: ChainState | null; w: string }) {
  if (!s?.kinds?.[w]) return null;
  const a = isAgent(s, w);
  return (
    <span className={`chip kind ${a ? "agent" : ""}`} title={a ? s.agents?.[w]?.role ?? "AI agent" : "Human member"}>
      {a ? "🤖 agent" : "👤 human"}
    </span>
  );
}

export function nameOf(s: ChainState | null, w: string) {
  return s?.people[w] ?? short(w);
}

export function Avatar({ name, size, out }: { name: string; size?: "sm" | "lg"; out?: boolean }) {
  return (
    <span className={`av ${size ?? ""} ${out ? "out" : ""}`} style={{ background: PALETTE[name] ?? "linear-gradient(135deg,#eee,#bbb)" }} title={name}>
      {name.includes("…") ? "◎" : name.endsWith("Bot") ? "🤖" : name[0]}
    </span>
  );
}

export function Gauge({ yes, no }: { yes: number; no: number }) {
  const t = yes + no;
  const y = t ? (yes / t) * 100 : 0;
  return (
    <div>
      <div className="gauge">
        <i className="y" style={{ width: `${y}%` }} />
        <i className="n" style={{ width: `${t ? 100 - y : 0}%` }} />
      </div>
      <div className="gauge-labels">
        <span className="yes">YES {yes.toLocaleString("en-US")}</span>
        <span className="no">NO {no.toLocaleString("en-US")}</span>
      </div>
    </div>
  );
}

/** Seconds on the cluster clock, advanced locally between polls. */
export function useChainNow(s: ChainState | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);
  if (!s) return Math.floor(Date.now() / 1000);
  return s.chainTime + Math.floor((Date.now() - s.fetchedAt) / 1000);
}

export function fmtSecs(sec: number) {
  sec = Math.max(0, Math.round(sec));
  if (sec >= 86400) {
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    return `${d}d ${h}h`;
  }
  if (sec >= 3600) return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

export function Toast({ msg, onClose }: { msg: { text: string; sig?: string; err?: boolean } | null; onClose: () => void }) {
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(onClose, 7000);
    return () => clearTimeout(id);
  }, [msg, onClose]);
  if (!msg) return null;
  return (
    <div className="card toast" style={{ borderColor: msg.err ? "rgba(255,122,107,.5)" : undefined }}>
      {msg.text}{" "}
      {msg.sig && (
        <a href={`https://explorer.solana.com/tx/${msg.sig}?cluster=devnet`} target="_blank" rel="noreferrer">
          View on explorer ↗
        </a>
      )}
    </div>
  );
}

export function Medal({ ok = true }: { ok?: boolean }) {
  return (
    <svg className="medal" viewBox="0 0 100 100" aria-hidden>
      <defs>
        <radialGradient id={ok ? "md-g" : "md-r"} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor={ok ? "#fff1c9" : "#ffd0c6"} />
          <stop offset="0.5" stopColor={ok ? "#f3c06b" : "#e2673f"} />
          <stop offset="1" stopColor={ok ? "#a8642a" : "#7a2a1a"} />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="44" fill={`url(#${ok ? "md-g" : "md-r"})`} />
      <circle cx="50" cy="50" r="35" fill="none" stroke="rgba(60,25,10,.35)" strokeWidth="2" strokeDasharray="3 4" />
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        return <circle key={i} cx={50 + Math.cos(a) * 22} cy={50 + Math.sin(a) * 22} r="5" fill="rgba(60,25,10,.55)" />;
      })}
      <circle cx="50" cy="50" r="9" fill="rgba(60,25,10,.6)" />
    </svg>
  );
}
