"use client";
import { useEffect, useRef, useState } from "react";
import type { AgentReport } from "@/lib/agents";
import { Avatar, fmtSecs } from "./Bits";

export function AgentPanel({ circleId, version }: { circleId: number; version: string }) {
  const [rep, setRep] = useState<AgentReport | null>(null);
  const [tab, setTab] = useState<"risk" | "collect">("risk");
  const [loading, setLoading] = useState(false);
  const last = useRef("");

  useEffect(() => {
    // Refresh when the circle state changes (and every 20s for countdowns).
    let stop = false;
    const load = async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/agents?circle=${circleId}`, { cache: "no-store" });
        const j = await r.json();
        if (!stop && r.ok) setRep(j);
      } finally {
        if (!stop) setLoading(false);
      }
    };
    if (last.current !== version) {
      last.current = version;
      load();
    }
    const id = setInterval(load, 20000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [circleId, version]);

  useEffect(() => {
    if (rep && rep.reminders.some((r) => r.status === "due" || r.status === "grace" || r.status === "late")) setTab("collect");
  }, [rep]);

  return (
    <aside className="card agent">
      <div className="agent-head">
        <div className="row between">
          <div className="eyebrow">AI agents</div>
          <span className="chip">{loading ? <span className="spinner" style={{ width: 10, height: 10 }} /> : null} {rep?.mode === "gemini" ? "Gemini + rules" : "Rule engine"}</span>
        </div>
        <p style={{ marginTop: 8, fontWeight: 600 }}>{rep?.headline ?? "Reading the circle on-chain…"}</p>
      </div>
      <div className="agent-tabs">
        <button className={tab === "risk" ? "on" : ""} onClick={() => setTab("risk")}>
          Risk agent
        </button>
        <button className={tab === "collect" ? "on" : ""} onClick={() => setTab("collect")}>
          Collection agent
        </button>
      </div>
      <div className="agent-body">
        {rep?.warnings.map((w, i) => (
          <div className="warn-box" key={i}>
            <span>⚠</span> {w}
          </div>
        ))}
        {tab === "risk" &&
          rep?.risk.map((r) => (
            <div className="risk" key={r.member}>
              <div className="row between">
                <div className="row" style={{ gap: 8 }}>
                  <Avatar name={r.name} size="sm" out={r.level === "defaulted"} /> <b>{r.name}</b>
                </div>
                <span className={`lvl-${r.level}`} style={{ fontWeight: 800, fontSize: 12, textTransform: "uppercase" }}>
                  {r.level === "defaulted" ? "defaulted" : `${r.level} risk · ${r.score}`}
                </span>
              </div>
              <ul>
                {r.reasons.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
              <div>
                <b className="gold">Suggestion:</b> {r.suggestion}
              </div>
            </div>
          ))}
        {tab === "collect" && (
          <>
            {!rep?.reminders.length && <p className="note">Reminders start when the circle is active.</p>}
            {rep?.reminders.map((r) => (
              <div key={r.member} className="col" style={{ gap: 6 }}>
                <div className="row between">
                  <div className="row" style={{ gap: 8 }}>
                    <Avatar name={r.name} size="sm" out={r.status === "defaulted"} /> <b>{r.name}</b>
                  </div>
                  <span className={`chip ${r.status === "paid" || r.status === "receiving" ? "yes" : r.status === "due" ? "gold" : r.status === "grace" ? "warn" : "no"}`}>
                    {r.status}
                    {(r.status === "due" || r.status === "grace") && ` · ${fmtSecs(r.secondsLeft)}`}
                  </span>
                </div>
                {r.status !== "paid" && <div className="msg">{r.message}</div>}
              </div>
            ))}
            {rep && (
              <div className="risk">
                <b>What happens on default?</b>
                <p className="note" style={{ marginTop: 4 }}>
                  {rep.defaultRule}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
