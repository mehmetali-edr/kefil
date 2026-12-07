"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { explorer, lateAfter } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { CircleBoard } from "@/components/CircleBoard";
import { fmtSecs, useChainNow } from "@/components/Bits";

type Step = { id: string; title: string; text: string };
type Log = { step: string; text: string; sigs: string[]; at: number };
type Demo = { circleId?: number; done: string[]; log: Log[] };

export default function DemoPage() {
  const { state } = useChain();
  const now = useChainNow(state);
  const [steps, setSteps] = useState<Step[]>([]);
  const [demo, setDemo] = useState<Demo>({ done: [], log: [] });
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const [err, setErr] = useState("");
  const autoRef = useRef(false);
  autoRef.current = auto;
  const demoRef = useRef<unknown>(null);
  demoRef.current = demo;

  useEffect(() => {
    fetch("/api/demo")
      .then((r) => r.json())
      .then((j) => {
        setSteps(j.steps);
        setDemo(j.demo);
        if (j.running) setBusy(true);
      });
  }, []);

  const call = useCallback(async (action: "next" | "reset") => {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, demo: action === "next" ? demoRef.current : null }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setDemo(j.demo);
      await refreshChain();
      return j.demo as Demo;
    } catch (e) {
      setErr((e as Error).message);
      setAuto(false);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  // Auto-play: run the next step as soon as the previous one lands.
  useEffect(() => {
    if (!auto || busy || !steps.length) return;
    if (demo.done.length >= steps.length) {
      setAuto(false);
      return;
    }
    const id = setTimeout(() => autoRef.current && call("next"), 900);
    return () => clearTimeout(id);
  }, [auto, busy, demo, steps, call]);

  const nextStep = steps.find((s) => !demo.done.includes(s.id));
  const circle = demo.circleId ? state?.circles.find((c) => c.id === demo.circleId) : undefined;
  const pct = steps.length ? (demo.done.length / steps.length) * 100 : 0;
  const waitDefault = nextStep?.id === "default" && circle ? Math.max(0, lateAfter(circle) - now) : 0;

  return (
    <>
      <div className="circle-head">
        <div>
          <div className="eyebrow">Live on Solana devnet</div>
          <h1 className="serif" style={{ fontSize: 50 }}>
            Demo: one circle, one default
          </h1>
          <p className="muted" style={{ maxWidth: 640, marginTop: 8 }}>
            Ali, Ayşe, Can, Deniz and Ece are five server-held devnet wallets. Every step below is a real transaction. Deniz will miss a deadline and recover with a catch-up plan; Can will skip round 2: watch his trust market settle NO, the insurers get paid and the others earn their reputation badges.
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
            {auto ? "Pause" : !nextStep ? "Finished · Reset to replay" : demo.done.length ? "Auto-play the rest" : "▶ Play the whole demo"}
          </button>
        </div>
      </div>

      <div className="demo-layout">
        <div className="card pad col demo-steps" style={{ gap: 14 }}>
          <div className="row between">
            <span className="eyebrow">
              Step {Math.min(demo.done.length + 1, steps.length)} of {steps.length}
            </span>
            <span className="note">{Math.round(pct)}%</span>
          </div>
          <div className="progress">
            <i style={{ width: `${pct}%` }} />
          </div>
          {err && <div className="warn-box">{err}</div>}
          <div className="steps">
            {steps.map((s, i) => {
              const done = demo.done.includes(s.id);
              const isNext = s.id === nextStep?.id;
              const log = demo.log.find((l) => l.step === s.id);
              return (
                <div key={s.id} className={`step ${done ? "done" : ""} ${isNext ? "next" : ""}`}>
                  <span className="orb">{done ? "✓" : isNext && busy ? <span className="spinner" style={{ width: 12, height: 12 }} /> : i + 1}</span>
                  <div>
                    <h4>{s.title}</h4>
                    <p>{s.text}</p>
                    {isNext && s.id === "default" && circle && (
                      <p className="result">
                        {waitDefault > 0 ? (
                          <>
                            Grace period ends in <b className="countdown" style={{ fontSize: 18 }}>{fmtSecs(waitDefault)}</b> on the cluster clock. The step waits for it.
                          </>
                        ) : (
                          <b className="no">Can is past deadline + grace: a default can be marked.</b>
                        )}
                      </p>
                    )}
                    {log && (
                      <>
                        <p className="result">{log.text}</p>
                        <div className="sigs">
                          {log.sigs.slice(0, 6).map((sig) => (
                            <a key={sig} href={explorer("tx", sig)} target="_blank" rel="noreferrer">
                              {sig.slice(0, 8)}↗
                            </a>
                          ))}
                          {log.sigs.length > 6 && <span className="note">+{log.sigs.length - 6} more</span>}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {!nextStep && steps.length > 0 && (
            <div className="result">
              <b>The same system works for agents.</b> A member is just a wallet: AI agents can join circles, vouch, insure and earn reputation next to humans.{" "}
              <Link href="/agents" className="gold">
                Watch the agent circle →
              </Link>
            </div>
          )}
        </div>
        <div>
          {circle && state ? (
            <CircleBoard circle={circle} state={state} compact />
          ) : (
            <div className="card empty" style={{ minHeight: 400, display: "grid", placeContent: "center", gap: 12 }}>
              <div className="serif" style={{ fontSize: 34, color: "var(--gold-3)" }}>
                Press play to open a fresh circle
              </div>
              <p>About three minutes from start to badges. Round 2 waits 90 seconds for the deadline and grace period: Deniz catches up in time, Can doesn&apos;t.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
