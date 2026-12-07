"use client";
// Gold-coin shower when the pot is paid out: watches the circle's round and
// fires when it advances (or the gün completes), naming who got the pot.
import { useEffect, useRef, useState } from "react";
import { recipientOf, type ChainState, type CircleView } from "@/lib/chain";
import { Avatar, nameOf } from "./Bits";

type Burst = { name: string; amount: number; turn: number; key: number; last: boolean };

/** The payout of round r, or null if nobody was paid (recipient defaulted or nothing collected). */
function payoutOf(c: CircleView, s: ChainState, r: number): Burst | null {
  const w = r >= 0 ? recipientOf(c, r) : null;
  if (!w || c.markets.find((m) => m.member === w)?.defaulted) return null;
  const payers = c.markets.filter((m) => m.paidRounds.includes(r)).length;
  if (!payers) return null;
  return { name: nameOf(s, w), amount: Math.round(payers * c.contribution * 100) / 100, turn: r + 1, key: Date.now(), last: c.state === "completed" && r === c.members.length - 1 };
}

export function PayoutBurst({ circle: c, state: s }: { circle: CircleView; state: ChainState }) {
  const prev = useRef<{ id: number; round: number; state: string } | null>(null);
  const [b, setB] = useState<Burst | null>(null);

  useEffect(() => {
    const p = prev.current;
    prev.current = { id: c.id, round: c.currentRound, state: c.state };
    if (!p || p.id !== c.id || p.state === "open") return;
    const advanced = c.currentRound > p.round || (p.state === "active" && c.state === "completed");
    if (!advanced) return;
    const x = payoutOf(c, s, p.round);
    if (x) setB(x);
  }, [c, s]);

  // ?celebrate=1 replays the last payout (handy for demos and the video)
  useEffect(() => {
    if (new URLSearchParams(location.search).get("celebrate") !== "1") return;
    for (let r = c.state === "completed" ? c.members.length - 1 : c.currentRound - 1; r >= 0; r--) {
      const x = payoutOf(c, s, r);
      if (x) return setB(x);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!b) return;
    const t = setTimeout(() => setB(null), 4200);
    return () => clearTimeout(t);
  }, [b]);

  if (!b) return null;
  return <CoinShower key={b.key} title={`${b.name} received the pot`} sub={`${b.amount} tUSDC · turn ${b.turn}${b.last ? " · gün complete" : ""}`} name={b.name} />;
}

export function CoinShower({ title, sub, name }: { title: string; sub: string; name?: string }) {
  const [coins] = useState(() =>
    Array.from({ length: 34 }, (_, i) => ({ left: Math.random() * 100, delay: Math.random() * 1.1, dur: 1.8 + Math.random() * 1.4, size: 22 + Math.random() * 22, spin: Math.random() > 0.5 ? 1 : -1, i }))
  );
  return (
    <div className="payout" aria-live="polite">
      {coins.map((k) => (
        <span key={k.i} className="gcoin" style={{ left: `${k.left}%`, width: k.size, height: k.size, animationDelay: `${k.delay}s`, animationDuration: `${k.dur}s`, ["--spin" as string]: k.spin }} />
      ))}
      <div className="payout-card">
        {name && <Avatar name={name} size="lg" />}
        <b>{title}</b>
        <span>{sub}</span>
      </div>
    </div>
  );
}
