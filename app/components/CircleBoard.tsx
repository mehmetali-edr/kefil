"use client";
import Link from "next/link";
import { GunCalendar } from "./Schedule";
import { InviteModal } from "./Invite";
import { useCallback, useEffect, useState } from "react";
import { deadline, explorer, lateAfter, recipientOf, type ChainState, type CircleView } from "@/lib/chain";
import { refreshChain } from "@/lib/useChain";
import { AgentPanel } from "./AgentPanel";
import { Avatar, Gauge, KindTag, Toast, fmtSecs, nameOf, useChainNow } from "./Bits";
import { CircleRing } from "./CircleRing";
import { TradeModal, type TradeReq } from "./TradeModal";
import { ShareModal } from "./Share";
import { TrustChart } from "./TrustChart";
import { PayoutBurst } from "./Payout";
import { GunChat } from "./Chat";
import { RiskHeatmap } from "./RiskHeatmap";
import { RecommendedPanel, RisingChip, useDiscover } from "./Discover";

export function CircleBoard({ circle: c, state: s, compact }: { circle: CircleView; state: ChainState; compact?: boolean }) {
  const now = useChainNow(s);
  const [trade, setTrade] = useState<TradeReq | null>(null);
  const [share, setShare] = useState<{ member: string; name: string } | null>(null);
  const [invite, setInvite] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("invite") === "1") setInvite(true);
  }, []);
  const [toast, setToast] = useState<{ text: string; sig?: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState("");
  const closeToast = useCallback(() => setToast(null), []);
  const n = c.members.length;
  const recip = c.state === "active" ? recipientOf(c, c.currentRound) : null;
  const orderPos = (w: string) => c.order.indexOf(c.members.indexOf(w));
  const due = deadline(c);
  const late = lateAfter(c);
  const active = c.state === "active";
  const paidCount = c.markets.filter((m) => m.paidRounds.includes(c.currentRound)).length;
  const liveCount = c.markets.filter((m) => !m.defaulted).length;

  const ring = c.markets.map((m) => {
    const name = nameOf(s, m.member);
    const pos = orderPos(m.member);
    return {
      name,
      trust: m.trust,
      paid: active && m.paidRounds.includes(c.currentRound),
      defaulted: m.defaulted,
      turn: m.member === recip,
      order: c.order.length ? pos : undefined,
      received: c.order.length ? pos < c.currentRound || c.state === "completed" : false,
    };
  });

  const version = JSON.stringify([c.state, c.currentRound, c.pot, c.markets.map((m) => [m.yes, m.no, m.paidRounds.length, m.outcome])]);

  const disc = useDiscover(undefined, version);
  const rising = new Map((disc?.ranking ?? []).filter((r) => r.rising).map((r) => [r.wallet, r.risingWhy]));

  async function act(as: string, action: string, member?: string) {
    setBusy(as + action + (member ?? ""));
    try {
      const r = await fetch("/api/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ as, action, circle: c.id, member }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      await refreshChain();
      setToast({ text: "Done on devnet.", sig: j.sig });
    } catch (e) {
      setToast({ text: (e as Error).message, err: true });
    } finally {
      setBusy("");
    }
  }

  let clock: { label: string; secs: number; tone: string } | null = null;
  if (active) {
    if (now <= due) clock = { label: `Round ${c.currentRound + 1} deadline`, secs: due - now, tone: "gold" };
    else if (now <= late) clock = { label: "Grace period", secs: late - now, tone: "warn" };
    else clock = { label: "Past grace: defaults can be marked", secs: 0, tone: "no" };
  }

  return (
    <div className="circle-layout" style={compact ? { gridTemplateColumns: "1fr" } : undefined}>
      <div className="grid" style={{ gap: 18 }}>
        <div className="stats">
          <div className="card stat">
            <span>Contribution</span>
            <b>{c.contribution}</b>
            <span>tUSDC per round</span>
          </div>
          <div className="card stat">
            <span>Round</span>
            <b>{c.state === "open" ? "—" : c.state === "completed" ? "Done" : `${c.currentRound + 1}/${n}`}</b>
            <span>{c.state === "active" ? `${paidCount}/${liveCount} paid` : c.state}</span>
          </div>
          <div className="card stat">
            <span>Trust market pool</span>
            <b>{c.poolTotal.toLocaleString("en-US")}</b>
            <span>tUSDC across {n} markets</span>
          </div>
          <div className="card stat">
            <span>{clock?.label ?? (c.state === "open" ? "Waiting to start" : "Status")}</span>
            <b className={clock?.tone} style={{ fontFamily: "var(--font-mono)" }}>
              {clock ? (clock.secs ? fmtSecs(clock.secs) : "LATE") : c.state === "completed" ? "Completed" : `${n}/${c.maxMembers}`}
            </b>
            <span>{c.state === "open" ? "members joined" : `round length ${fmtSecs(c.roundSecs)}`}</span>
          </div>
        </div>

        <div className={`card pad ring-grid ${compact ? "one" : ""}`}>
          <CircleRing members={ring} pot={active ? `${Math.round(c.pot * 100) / 100}` : c.state === "completed" ? "✓" : `${Math.round(c.contribution * c.maxMembers * 100) / 100}`} label={active ? "POT THIS ROUND" : c.state === "completed" ? "COMPLETED" : "POT PER ROUND"} />
          <div className="col" style={{ gap: 14 }}>
            <div className="eyebrow">Payout order</div>
            {c.order.length === 0 ? (
              <p className="note">The order is locked when the circle starts: the highest trust score receives first, the lowest receives last. That is why a weak score costs you: you wait longest.</p>
            ) : (
              <div className="timeline" style={{ flexDirection: "column" }}>
                {c.order.map((mi, r) => {
                  const w = c.members[mi];
                  const m = c.markets[mi];
                  const skipped = m?.defaulted && (r >= c.currentRound || c.state === "completed");
                  const done = c.state === "completed" ? !m?.defaulted : r < c.currentRound;
                  const now_ = active && r === c.currentRound;
                  return (
                    <div key={r} className={`tl ${now_ ? "now" : ""} ${done && !skipped ? "done" : ""} ${skipped ? "skip" : ""}`} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <b style={{ width: 62 }}>Round {r + 1}</b>
                      <Avatar name={nameOf(s, w)} size="sm" out={m?.defaulted} />
                      <span style={{ fontWeight: 700 }}>{nameOf(s, w)}</span>
                      <span className="note" style={{ marginLeft: "auto" }}>
                        {skipped ? "skipped (defaulted)" : done ? "paid out ✓" : now_ ? "receiving now" : "waiting"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <a className="note" href={explorer("address", c.pda)} target="_blank" rel="noreferrer">
              Circle account on explorer ↗
            </a>
          </div>
        </div>

        <TrustChart circleId={c.id} version={version} state={s} />

        <div className="section-title" style={{ margin: "10px 0 0" }}>
          <h2>Members &amp; trust markets</h2>
          <span className="note">Will this member pay every installment? YES = self-stake + vouches · NO = insurance</span>
        </div>
        <GunCalendar circle={c} state={s} />
        <RiskHeatmap circle={c} state={s} />
        <div className="members">
          {c.markets.map((m) => {
            const name = nameOf(s, m.member);
            const paid = m.paidRounds.includes(c.currentRound);
            const pos = orderPos(m.member);
            const positions = c.positions.filter((p) => p.market === m.pda);
            const canMark = active && !m.defaulted && !paid && now > late;
            return (
              <div key={m.pda} className={`card member ${m.defaulted ? "def" : ""} ${m.member === recip ? "turn" : ""}`}>
                <Avatar name={name} size="lg" out={m.defaulted} />
                <div className="col" style={{ gap: 8, minWidth: 0 }}>
                  <div className="row wrap" style={{ gap: 8 }}>
                    <Link href={`/passport/${m.member}`} className="name name-link" title="Open trust passport">{name}</Link>
                    <KindTag s={s} w={m.member} />
                    {rising.has(m.member) && !m.defaulted && <RisingChip why={rising.get(m.member)} />}
                    {(s.recoveries ?? []).filter((r) => r.circle === c.id && r.member === m.member).map((r) => (
                      <span key={r.sig} className="chip recovered" title={`Missed the round ${r.round + 1} deadline, caught up in the grace period${r.penalty ? ` with a ${r.penalty} tUSDC late fee to the recipient` : ""}`}>
                        ↺ recovered R{r.round + 1}
                      </span>
                    ))}
                    <span className={`chip ${m.trust >= 0.75 ? "yes" : m.trust >= 0.5 ? "warn" : "no"}`}>trust {Math.round(m.trust * 100)}%</span>
                    {m.outcome !== "open" && <span className={`chip ${m.outcome === "yes" ? "yes" : "no"}`}>settled {m.outcome.toUpperCase()}</span>}
                    {pos >= 0 && <span className="chip">receives round {pos + 1}</span>}
                    {active && !m.defaulted && <span className={`chip ${paid ? "yes" : now > due ? "no" : ""}`}>{paid ? "paid this round" : now > due ? "late" : "not paid yet"}</span>}
                    <span className="dots" title="Rounds paid">
                      {Array.from({ length: n }).map((_, r) => (
                        <i key={r} className={m.paidRounds.includes(r) ? "p" : m.defaulted && r === Array.from({ length: n }, (_, k) => k).find((k) => !m.paidRounds.includes(k)) ? "m" : ""} />
                      ))}
                    </span>
                  </div>
                  <Gauge yes={m.yes} no={m.no} />
                  <div className="note">
                    Self-stake {m.selfStake}
                    {m.selfStake < c.minStake && <b className="yes"> (needed only {m.selfStake} instead of {c.minStake} thanks to reputation)</b>}
                    {" · "}{positions.filter((p) => p.yes > 0 && p.owner !== m.member).map((p) => `${nameOf(s, p.owner)} vouched ${p.yes}`).join(" · ") || "no vouches yet"}
                    {positions.some((p) => p.no > 0) && " · "}
                    {positions.filter((p) => p.no > 0).map((p) => `${nameOf(s, p.owner)} insured ${p.no}`).join(" · ")}
                  </div>
                </div>
                <div className="col" style={{ gap: 6, alignItems: "stretch" }}>
                  {m.outcome === "open" && !m.defaulted && c.state !== "completed" && (
                    <>
                      <button className="btn yes sm" onClick={() => setTrade({ side: "vouch", member: m.member })}>
                        Vouch
                      </button>
                      <button className="btn no sm" onClick={() => setTrade({ side: "insure", member: m.member })}>
                        Insure
                      </button>
                      <button className="btn ghost sm" onClick={() => setShare({ member: m.member, name })} title="Share a Blink so friends can vouch from X or WhatsApp">
                        Share Blink
                      </button>
                    </>
                  )}
                  {active && !paid && !m.defaulted && now > due && now <= late && s.people[m.member] && (
                    <button className="btn sm" disabled={!!busy} onClick={() => act(name, "recover")} title="Collection agent catch-up plan: pay the installment now plus a 5% late fee to this round's recipient">
                      {busy === name + "recover" ? <span className="spinner" /> : null} Catch-up plan
                    </button>
                  )}
                  {active && !paid && !m.defaulted && now <= due && s.people[m.member] && (
                    <button className="btn ghost sm" disabled={!!busy} onClick={() => act(name, "contribute")}>
                      {busy === name + "contribute" ? <span className="spinner" /> : null} Pay as {name}
                    </button>
                  )}
                  {canMark && (
                    <button className="btn no sm" disabled={!!busy} onClick={() => act("Ali" === name ? "Ayşe" : "Ali", "markDefault", m.member)}>
                      Mark default
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {c.state === "open" && c.members.length < c.maxMembers && (
          <div className="card pad row between wrap" style={{ gap: 10 }}>
            <span>
              {c.maxMembers - c.members.length} seat{c.maxMembers - c.members.length > 1 ? "s" : ""} open. Invite friends with a link or QR: they see the calendar and their stake and join in one tap, even without a wallet.
            </span>
            <button className="btn" onClick={() => setInvite(true)}>
              Invite · link + QR
            </button>
          </div>
        )}
        {c.state === "completed" && (
          <div className="card pad row between wrap" style={{ gap: 10 }}>
            <span>The gün is complete. Share the report card: who paid on time, who recovered, who defaulted and what the trust markets paid.</span>
            <Link className="btn" href={`/circle/${c.id}/report`}>
              Report card
            </Link>
          </div>
        )}
        {c.members.length > 0 && <GunChat circle={c} state={s} />}
        <PayoutBurst circle={c} state={s} />
        {invite && <InviteModal circle={c.id} name={c.name} onClose={() => setInvite(false)} />}
        {c.state === "open" && (
          <>
            {c.members.length >= 2 && (
              <div className="card pad row between wrap">
                <span>{c.members.length}/{c.maxMembers} joined. The admin can lock the payout order by trust score and start the circle.</span>
                <button className="btn" disabled={!!busy} onClick={() => act("Ali", "start")}>
                  {busy === "Alistart" ? <span className="spinner" /> : null} Start circle
                </button>
              </div>
            )}
            {c.members.length < c.maxMembers && <RecommendedPanel circleId={c.id} minStake={c.minStake} version={version} />}
          </>
        )}
        {active && paidCount === liveCount && (
          <div className="card pad row between">
            <span>Everyone has paid round {c.currentRound + 1}. Anyone can release the pot.</span>
            <button className="btn" disabled={!!busy} onClick={() => act("Ali", "payout")}>
              Pay {c.pot} tUSDC to {nameOf(s, recip ?? "")}
            </button>
          </div>
        )}
      </div>
      <AgentPanel circleId={c.id} version={version} />
      {trade && <TradeModal req={trade} circle={c} state={s} onClose={() => setTrade(null)} onDone={setToast} />}
      {share && <ShareModal circle={c.id} member={share.member} name={share.name} onClose={() => setShare(null)} />}
      <Toast msg={toast} onClose={closeToast} />
    </div>
  );
}
