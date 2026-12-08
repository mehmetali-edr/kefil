"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AGENT_OWNERS, AGENT_POLICY } from "@/lib/agentOwners";
import { explorer, lateAfter, requiredStake } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { CircleBoard } from "@/components/CircleBoard";
import { fmtSecs, useChainNow } from "@/components/Bits";

type Step = { id: string; title: string; text: string };
type Decision = { who: string; kind: "agent" | "human" | "autopay"; action: string; reason: string; obs?: string; sig?: string; at: number };
type Run = { circleId?: number; done: string[]; feed: Decision[] };
type Wallets = {
  agents: Record<string, { tusdc: number; sol: number }>;
  autopay: { wallet: string; sol: number; principal: string; allowance: number; balance: number };
} | null;

const CONTRIB = 50;
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
const hhmmss = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour12: false });

function Bot({ name, dead }: { name: string; dead?: boolean }) {
  return (
    <span className={`bot ${dead ? "dead" : ""}`} aria-hidden>
      <i className="ant" />
      <span className="eyes">
        <i />
        <i />
      </span>
      <span className="mouth" />
      <span className="sr">{name}</span>
    </span>
  );
}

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

  return (
    <>
      <div className="circle-head">
        <div>
          <div className="eyebrow">Autonomous agents · live on Solana devnet</div>
          <h1 className="serif" style={{ fontSize: 46, maxWidth: 820 }}>
            These are AI agents with their own wallets. Nobody clicks for them.
          </h1>
          <p className="muted" style={{ maxWidth: 760, marginTop: 8 }}>
            Each agent is a keypair plus a policy. It reads the chain (token balances, who paid, the cluster clock, the trust markets), decides, signs with
            its own key and sends the transaction. On Kefil a member is just a wallet, so agents sit in the same altın günü as humans and earn the same
            reputation.
          </p>
          <div className="loop-strip">
            <span>
              <b>1 · observe</b> reads on-chain accounts
            </span>
            <span>
              <b>2 · reason</b> runs its own policy
            </span>
            <span>
              <b>3 · act</b> signs its own transaction
            </span>
          </div>
        </div>
        <div className="col" style={{ gap: 8, alignItems: "flex-end" }}>
          <span className="eyebrow">Simulation clock</span>
          <div className="row">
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
          <p className="note" style={{ maxWidth: 330, textAlign: "right" }}>
            The button only moves time forward. What happens in each week is decided by the agents.
          </p>
        </div>
      </div>

      <div className="agent-roster">
        {agents.map(([w, a]) => {
          const rep = state?.reputations.find((r) => r.wallet === w);
          const bal = wallets?.agents[w];
          const pol = AGENT_POLICY[a.name];
          return (
            <div key={w} className={`term agent-card ${rep?.defaults ? "def" : ""} ${active === a.name ? "live" : ""}`}>
              <div className="term-bar">
                <i />
                <i />
                <i />
                <span>agent://{a.name.toLowerCase()}</span>
                <span className="auto-badge">AUTONOMOUS AGENT</span>
              </div>
              <div className="term-body">
                <div className="row" style={{ gap: 12, alignItems: "center", marginBottom: 8 }}>
                  <Bot name={a.name} dead={!!rep?.defaults} />
                  <div style={{ minWidth: 0 }}>
                    <div className="agent-name">{a.name}</div>
                    <div className="dim">{a.role}</div>
                  </div>
                </div>
                <dl className="kv">
                  <dt>owner</dt>
                  <dd>{AGENT_OWNERS[a.name] ?? "?"} (human)</dd>
                  <dt>wallet</dt>
                  <dd>
                    <a href={explorer("address", w)} target="_blank" rel="noreferrer">
                      {short(w)}↗
                    </a>
                  </dd>
                  <dt>budget</dt>
                  <dd>
                    {bal ? (
                      <>
                        <b>{bal.tusdc.toFixed(0)}</b> tUSDC · runway <b className={bal.tusdc / CONTRIB < 2 ? "no" : "yes"}>{(bal.tusdc / CONTRIB).toFixed(1)}</b> rounds
                      </>
                    ) : (
                      "reading…"
                    )}
                  </dd>
                  <dt>gas</dt>
                  <dd>{bal ? `${bal.sol.toFixed(3)} SOL` : "…"}</dd>
                  <dt>strategy</dt>
                  <dd>{pol?.strategy}</dd>
                  <dt>limits</dt>
                  <dd>{pol?.limits}</dd>
                  <dt>record</dt>
                  <dd>
                    <span className="yes">{rep?.completed ?? 0}</span> done · <span className={rep?.defaults ? "no" : ""}>{rep?.defaults ?? 0}</span> defaults · next stake{" "}
                    {requiredStake(20, rep)}
                  </dd>
                </dl>
                <div className={`status ${active === a.name ? "on" : ""}`}>{active === a.name ? "● deciding…" : rep?.defaults ? "● defaulted" : "● watching the chain"}</div>
              </div>
            </div>
          );
        })}
        {wallets && (
          <div className={`term agent-card autopay ${active === "Ali's auto-pay" ? "live" : ""}`}>
            <div className="term-bar">
              <i />
              <i />
              <i />
              <span>agent://autopay</span>
              <span className="auto-badge">AUTONOMOUS AGENT</span>
            </div>
            <div className="term-body">
              <div className="row" style={{ gap: 12, alignItems: "center", marginBottom: 8 }}>
                <Bot name="Auto-pay" />
                <div style={{ minWidth: 0 }}>
                  <div className="agent-name">Kefil auto-pay</div>
                  <div className="dim">Pays a member&apos;s installments from an allowance</div>
                </div>
              </div>
              <dl className="kv">
                <dt>owner</dt>
                <dd>Ali (human), via SPL approve</dd>
                <dt>wallet</dt>
                <dd>
                  <a href={explorer("address", wallets.autopay.wallet)} target="_blank" rel="noreferrer">
                    {short(wallets.autopay.wallet)}↗
                  </a>
                </dd>
                <dt>allowance</dt>
                <dd>
                  <b>{wallets.autopay.allowance}</b> tUSDC left, capped by the token program
                </dd>
                <dt>strategy</dt>
                <dd>When Ali owes an installment, call contribute_for. Never trades.</dd>
                <dt>limits</dt>
                <dd>Cannot move more than the allowance. Ali can revoke it any time.</dd>
              </dl>
              <div className={`status ${active === "Ali's auto-pay" ? "on" : ""}`}>{active === "Ali's auto-pay" ? "● paying…" : "● watching Ali's dues"}</div>
            </div>
          </div>
        )}
      </div>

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

          <div className="term brain">
            <div className="term-bar">
              <i />
              <i />
              <i />
              <span>agent brain · live decision log</span>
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
              {feed.map((d, i) => (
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
              ))}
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
            Demo setup: the four member agents&apos; keys are held by the Kefil demo server, and owners are off-chain labels. Ali&apos;s auto-pay is real: he
            signs an SPL approve with a cap, and the agent pays with <code>contribute_for</code> using its own key. The token program enforces the cap.
          </p>
        </div>
      </div>
    </>
  );
}
