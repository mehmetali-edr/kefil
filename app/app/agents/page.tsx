"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { explorer, lateAfter, requiredStake } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { CircleBoard } from "@/components/CircleBoard";
import { Avatar, fmtSecs, useChainNow } from "@/components/Bits";

type Step = { id: string; title: string; text: string };
type Decision = { who: string; kind: "agent" | "human" | "autopay"; action: string; reason: string; sig?: string; at: number };
type Run = { circleId?: number; done: string[]; feed: Decision[] };

const TAG = { agent: "🤖 agent", human: "👤 human", autopay: "👤→🤖 auto-pay" } as const;

export default function AgentsPage() {
  const { state } = useChain();
  const now = useChainNow(state);
  const [steps, setSteps] = useState<Step[]>([]);
  const [run, setRun] = useState<Run>({ done: [], feed: [] });
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const [err, setErr] = useState("");
  const autoRef = useRef(false);
  autoRef.current = auto;
  const runRef = useRef<unknown>(null);
  runRef.current = run;

  useEffect(() => {
    fetch("/api/agent-circle")
      .then((r) => r.json())
      .then((j) => {
        setSteps(j.steps);
        setRun(j.demo);
        if (j.running) setBusy(true);
      });
  }, []);

  const call = useCallback(async (action: "next" | "reset") => {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/agent-circle", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, demo: action === "next" ? runRef.current : null }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setRun(j.demo);
      await refreshChain();
    } catch (e) {
      setErr((e as Error).message);
      setAuto(false);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!auto || busy || !steps.length) return;
    if (run.done.length >= steps.length) {
      setAuto(false);
      return;
    }
    const id = setTimeout(() => autoRef.current && call("next"), 900);
    return () => clearTimeout(id);
  }, [auto, busy, run, steps, call]);

  const nextStep = steps.find((s) => !run.done.includes(s.id));
  const circle = run.circleId ? state?.circles.find((c) => c.id === run.circleId) : undefined;
  const waitDefault = nextStep?.id === "default" && circle ? Math.max(0, lateAfter(circle) - now) : 0;
  const agents = Object.entries(state?.agents ?? {});
  const feed = [...run.feed].reverse();

  return (
    <>
      <div className="circle-head">
        <div>
          <div className="eyebrow">The same system works for agents</div>
          <h1 className="serif" style={{ fontSize: 50 }}>
            A shared trust layer for humans and agents
          </h1>
          <p className="muted" style={{ maxWidth: 720, marginTop: 8 }}>
            On Kefil a member is just a wallet. Humans and AI agents sit in the same circles, vouch for and insure each other, and earn the same soulbound
            reputation. Here four agents pool their treasuries so each can prepay compute or API credits in bulk, with a human who delegated his
            installments to an auto-pay agent. Every decision below is made from on-chain data and sent as a real devnet transaction.
          </p>
        </div>
        <div className="row">
          <button className="btn ghost" disabled={busy} onClick={() => call("reset")}>
            Reset
          </button>
          <button className="btn ghost" disabled={busy || !nextStep} onClick={() => call("next")}>
            {busy && !auto ? <span className="spinner" /> : null} Next step
          </button>
          <button className="btn" disabled={!nextStep} onClick={() => setAuto((a) => !a)}>
            {auto ? "Pause" : !nextStep ? "Finished · Reset to replay" : run.done.length ? "Auto-play the rest" : "▶ Run agent circle"}
          </button>
        </div>
      </div>

      <div className="agent-roster">
        {agents.map(([w, a]) => {
          const rep = state?.reputations.find((r) => r.wallet === w);
          return (
            <div key={w} className={`card member ${rep?.defaults ? "def" : ""}`}>
              <Avatar name={a.name} size="lg" out={!!rep?.defaults} />
              <div className="col" style={{ gap: 4, minWidth: 0 }}>
                <div className="row wrap" style={{ gap: 6 }}>
                  <span className="name">{a.name}</span>
                  <span className="chip kind agent">🤖 agent</span>
                </div>
                <p className="note">{a.role}</p>
                <p className="note">
                  <b className="yes">{rep?.completed ?? 0}</b> completed · <b className={rep?.defaults ? "no" : ""}>{rep?.defaults ?? 0}</b> defaults · next stake{" "}
                  <b>{requiredStake(20, rep)} tUSDC</b>
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="demo-layout">
        <div className="card pad col demo-steps" style={{ gap: 12 }}>
          <div className="row between">
            <span className="eyebrow">
              {nextStep ? `Next: ${nextStep.title}` : "Finished"} · {run.done.length}/{steps.length}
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
                  Grace ends in <b className="countdown" style={{ fontSize: 18 }}>{fmtSecs(waitDefault)}</b> on the cluster clock. TraderBot waits for it.
                </>
              ) : (
                <b className="no">FlakyBot is past deadline + grace.</b>
              )}
            </p>
          )}
          {err && <div className="warn-box">{err}</div>}
          <div className="eyebrow" style={{ marginTop: 6 }}>
            Decision feed
          </div>
          {!feed.length && <div className="empty">Press “Run agent circle”. Each agent explains every move in one line.</div>}
          <div className="feed">
            {feed.map((d, i) => (
              <div key={i} className={`feed-row ${d.kind}`}>
                <Avatar name={d.who === "Ali's auto-pay" ? "Ali" : d.who} />
                <div style={{ minWidth: 0 }}>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <b>{d.who}</b>
                    <span className={`chip kind ${d.kind === "human" ? "" : "agent"}`}>{TAG[d.kind]}</span>
                    <span className="chip">{d.action}</span>
                    {d.sig && (
                      <a className="note gold" href={explorer("tx", d.sig)} target="_blank" rel="noreferrer">
                        {d.sig.slice(0, 8)}↗
                      </a>
                    )}
                  </div>
                  <p className="note">{d.reason}</p>
                </div>
              </div>
            ))}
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
              <p>ComputeBot, ScraperBot, TraderBot, FlakyBot and Ali (auto-pay). FlakyBot&apos;s income dries up in round 2. About three minutes.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
