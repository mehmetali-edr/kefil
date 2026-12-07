import Link from "next/link";
import { CircleRing } from "@/components/CircleRing";

const RING = [
  { name: "Ali", trust: 1, paid: true, order: 0, received: true },
  { name: "Ayşe", trust: 1, paid: true, order: 1, turn: true },
  { name: "Can", trust: 0.33, paid: false, order: 4 },
  { name: "Deniz", trust: 0.85, paid: true, order: 2 },
  { name: "Ece", trust: 0.9, paid: true, order: 3 },
];

const HOW = [
  { t: "Join with skin in the game", d: "Everyone puts a self-stake on themselves. It opens the YES side of their own market: “Will I pay every installment?”" },
  { t: "Friends vouch, late receivers insure", d: "Vouching buys YES. Insurance buys NO. Trust score = YES ÷ (YES + NO), live and public." },
  { t: "Trust sets the order", d: "When the circle starts, the highest score receives the pot first. A weak score means you wait longest, so nobody can run off with an early pot." },
  { t: "The clock settles it, no oracle", d: "Miss a round past deadline + grace and anyone can mark the default. Your market settles NO and insurers split the pool. Finish and you earn a soulbound badge." },
];

export default function Home() {
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">Altın günü · ROSCA · tontine · susu — on Solana</div>
          <h1 style={{ marginTop: 14 }}>
            Save together.
            <br />
            <em>Trust</em>, priced.
          </h1>
          <p className="lead">
            Kefil is a rotating savings circle with a prediction market on every member. Friends vouch for each other with money, late receivers insure themselves, and the chain&apos;s own clock settles who paid. No oracle, no bank, no awkward phone calls.
          </p>
          <div className="row wrap">
            <Link href="/demo" className="btn">
              ▶ Watch a circle play out
            </Link>
            <Link href="/circles" className="btn ghost">
              Browse circles
            </Link>
          </div>
          <p className="note" style={{ marginTop: 18 }}>
            <b className="gold">“Kefil”</b> is Turkish for guarantor: the friend who signs for you.
          </p>
        </div>
        <CircleRing members={RING} pot="500" label="POT · ROUND 2" />
      </section>

      <div className="section-title">
        <h2>How it works</h2>
        <span className="note">One program, four account types, zero oracles</span>
      </div>
      <div className="how">
        {HOW.map((h, i) => (
          <div className="card" key={i}>
            <div className="n">{i + 1}</div>
            <h3>{h.t}</h3>
            <p>{h.d}</p>
          </div>
        ))}
      </div>

      <div className="section-title">
        <h2>A worked example</h2>
      </div>
      <div className="example">
        <div className="card pad col" style={{ gap: 10 }}>
          <div className="eyebrow">The circle</div>
          <p>
            Five friends, <b>100 tUSDC</b> each per round, five rounds. Each round the <b>500 tUSDC pot</b> goes to one of them.
          </p>
          <p>
            Self-stakes: Ali 40, Ayşe 30, Can 20, Deniz 25, Ece 20. Ayşe vouches 30 for Ali. Ece receives last, so she buys <b className="no">30 NO</b> on Can and Deniz adds 10.
          </p>
          <p>
            Can&apos;s trust score: 20 YES ÷ 60 total = <b className="no">33%</b>. Everyone else is at 100%, so the order locks as Ali → Ayşe → Deniz → Ece → <b>Can last</b>.
          </p>
        </div>
        <div className="card pad col" style={{ gap: 10 }}>
          <div className="eyebrow">Can skips round 2</div>
          <p>Deadline passes, then the grace period. Anyone calls <span className="mono gold">mark_default</span>. The program checks the cluster clock, no oracle needed.</p>
          <p>
            Can&apos;s market settles <b className="no">NO</b>: Ece gets 30/40 of the 60 pool = <b className="yes">45</b>, Deniz gets <b className="yes">15</b>. Can loses his stake, his round is skipped, and the default is written to his soulbound reputation: next circle his required stake doubles.
          </p>
          <p>
            Everyone else completes, their markets settle <b className="yes">YES</b>, they get their stakes back and a badge that halves their next stake.
          </p>
        </div>
      </div>

      <div className="section-title">
        <h2>Why on Solana</h2>
      </div>
      <div className="how">
        {[
          ["Tiny, frequent payments", "Weekly 100-dollar contributions only make sense when a transaction costs a fraction of a cent."],
          ["Markets per person", "Every member gets their own market account. Cheap accounts make per-member markets practical."],
          ["Clock as the oracle", "Deadlines and grace periods are checked against the cluster clock inside the program."],
          ["Portable reputation", "A soulbound PDA per wallet travels with you to the next circle, in any app that reads it."],
        ].map(([t, d]) => (
          <div className="card" key={t}>
            <h3 style={{ marginTop: 0 }}>{t}</h3>
            <p>{d}</p>
          </div>
        ))}
      </div>

      <div className="card pad row between wrap" style={{ marginTop: 40, background: "linear-gradient(135deg, rgba(243,192,107,.16), rgba(226,103,63,.08))" }}>
        <div>
          <h2 className="serif" style={{ fontSize: 34 }}>Two AI agents watch every circle</h2>
          <p className="muted" style={{ maxWidth: 640 }}>
            The <b>Risk agent</b> reads trust scores, payment history, reputation and sudden insurance buying, and raises early warnings. The <b>Collection agent</b> drafts friendly reminders before each deadline and explains what a default means.
          </p>
        </div>
        <Link href="/demo" className="btn">
          See them in the demo
        </Link>
      </div>
    </>
  );
}
