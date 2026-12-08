import Link from "next/link";
import "./worked.css";
import { TREASURY } from "@/lib/chain";
import { ata, conn, getState } from "@/lib/server";

export const revalidate = 60;

const RING = [
  { name: "Ali", trust: 1, paid: true, order: 0, received: true },
  { name: "Ayşe", trust: 1, paid: true, order: 1, turn: true },
  { name: "Can", trust: 0.33, paid: false, order: 4 },
  { name: "Deniz", trust: 0.85, paid: true, order: 2 },
  { name: "Ece", trust: 0.9, paid: true, order: 3 },
];

const ICON = {
  stake: <path d="M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6z M9 12l2.2 2.2L15.5 10" />,
  vouch: <path d="M3 12.5 7 8.5l3 1.5 3-2.5 4 0 4 4M7 8.5l-4 4 5 5 1.5-1.5M21 12.5l-5 5-2-2M9.5 16l2 2M12 13.5l2.5 2.5" />,
  order: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1.4" />
      <circle cx="4.5" cy="12" r="1.4" />
      <circle cx="4.5" cy="18" r="1.4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />,
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  friends: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
      <path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.6.6 2.7 2.2 3 4.7" />
    </>
  ),
  ring: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="4" r="1.8" />
      <circle cx="19.6" cy="14.5" r="1.8" />
      <circle cx="4.4" cy="14.5" r="1.8" />
    </>
  ),
  coins: (
    <>
      <ellipse cx="10" cy="7" rx="6" ry="2.5" />
      <path d="M4 7v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V7M4 11v4c0 1.4 2.7 2.5 6 2.5 1 0 1.9-.1 2.7-.3" />
      <circle cx="17" cy="16" r="3.5" />
    </>
  ),
  shield: <path d="M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6z" />,
};
const Ic = ({ k }: { k: keyof typeof ICON }) => (
  <svg viewBox="0 0 24 24" aria-hidden>
    {ICON[k]}
  </svg>
);

const HOW = [
  { icon: "stake", t: "Join with skin in the game", d: "Everyone puts a self-stake on themselves. It opens the YES side of their own market: “Will I pay every installment?”", href: "/circles" },
  { icon: "vouch", t: "Friends vouch, late receivers insure", d: "Vouching buys YES. Insurance buys NO. Trust score = YES ÷ (YES + NO), live and public.", href: "/discover" },
  { icon: "order", t: "Trust sets the order", d: "The highest score receives the pot first. A weak score waits longest, so nobody runs off with an early pot.", href: "/demo" },
  { icon: "clock", t: "The clock settles it", d: "Miss a round past deadline + grace and anyone can mark the default. No oracle: the program checks the cluster clock.", href: "/demo" },
] as const;

async function liveStats() {
  try {
    const s = await getState();
    const members = new Set(s.circles.flatMap((c) => c.members));
    const saved = s.circles.reduce((t, c) => t + c.markets.reduce((u, m) => u + m.paidRounds.length, 0) * c.contribution, 0);
    const backed = s.circles.reduce((t, c) => t + c.poolTotal, 0);
    const defaults = s.circles.reduce((t, c) => t + c.defaults, 0);
    let fees = 0;
    try {
      fees = Number((await conn.getTokenAccountBalance(ata(TREASURY))).value.uiAmount ?? 0);
    } catch {}
    return { circles: s.circles.length, members: members.size, saved, backed, defaults, fees };
  } catch {
    return null;
  }
}
const fmt = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : Math.round(n).toLocaleString("en-US"));

export default async function Home() {
  const st = await liveStats();
  return (
    <>
      <section className="l-hero">
        <div className="copy">
          <div className="l-eyebrow">Traditional solidarity, on Solana</div>
          <h1>
            Save together.
            <em>Trust, priced.</em>
          </h1>
          <p className="lead">
            Kefil is an altın günü, a rotating savings circle, with a trust market on every member. Friends vouch for each other with money, late
            receivers insure themselves, and the chain&apos;s own clock settles who paid. No oracle, no bank, no awkward phone calls.
          </p>
          <div className="l-ctas">
            <Link href="/circles" className="btn">
              Join a gün <span aria-hidden>→</span>
            </Link>
            <Link href="/demo" className="play">
              <i aria-hidden>▶</i> Watch a gün play out
            </Link>
          </div>
          <div className="l-badges">
            <div>
              <Ic k="bolt" />
              <span>
                <b>Solana-powered</b>Fast, sub-cent fees
              </span>
            </div>
            <div>
              <Ic k="eye" />
              <span>
                <b>Transparent</b>Auditable on-chain
              </span>
            </div>
            <div>
              <Ic k="friends" />
              <span>
                <b>Built for friends</b>Invite, vouch, chat
              </span>
            </div>
          </div>
        </div>
        <div className="l-art" role="img" aria-label="Friends laughing at an altın günü, one holding up a gold coin, with tea glasses on the table">
          <div className="photo" />
        </div>
      </section>

      <div className="l-features">
        {HOW.map((h) => (
          <Link href={h.href} className="l-feature" key={h.t}>
            <span className="ic">
              <Ic k={h.icon} />
            </span>
            <h3>{h.t}</h3>
            <p>{h.d}</p>
            <span className="go" aria-hidden>
              →
            </span>
          </Link>
        ))}
      </div>

      {st && (
        <div className="l-stats">
          <div className="l-stat">
            <Ic k="ring" />
            <div>
              <b>{fmt(st.circles)}</b>
              <span>gün circles on devnet</span>
            </div>
          </div>
          <div className="l-stat">
            <Ic k="friends" />
            <div>
              <b>{fmt(st.members)}</b>
              <span>members (humans + agents)</span>
            </div>
          </div>
          <div className="l-stat">
            <Ic k="coins" />
            <div>
              <b>{fmt(st.saved)}</b>
              <span>tUSDC saved together</span>
            </div>
          </div>
          <div className="l-stat">
            <Ic k="shield" />
            <div>
              <b>{fmt(st.backed)}</b>
              <span>tUSDC backing trust</span>
            </div>
          </div>
          <div className="l-stat">
            <Ic k="vouch" />
            <div>
              <b>{fmt(st.defaults)}</b>
              <span>defaults settled, no oracle</span>
            </div>
          </div>
          <div className="script">
            Stronger together <span aria-hidden>♥</span>
          </div>
          <div className="live">Live from the Kefil program on Solana devnet · test money · treasury fees so far: {st.fees.toFixed(2)} tUSDC</div>
        </div>
      )}

      <section className="we" aria-labelledby="we-title">
        <div className="we-copy">
          <span className="we-pill">A worked example</span>
          <h2 id="we-title">A worked example</h2>
          <p className="we-sub">This example shows how Kefil works, from the first stake to a missed payment.</p>
          <div className="we-info">
            <img src="/art/ic-bulb.webp" alt="" />
            <span>In this circle AI agents and humans work together: the agents watch trust and deadlines, the friends grow the pot.</span>
          </div>
          <div className="we-chips">
            <span className="we-chip"><img src="/art/ic-bolt.webp" alt="" />AI-assisted management</span>
            <span className="we-chip"><img src="/art/ic-shield.webp" alt="" />Safe &amp; transparent</span>
            <span className="we-chip"><img src="/art/ic-rocket.webp" alt="" />Solana blockchain</span>
          </div>
          <a href="#we-details" className="we-cta">
            Learn more
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 5l7 7-7 7" /></svg>
          </a>
        </div>
        <div className="we-art">
          <img src="/art/ring.webp" alt="" width={872} height={788} />
          <ul className="we-sr">
            <li>Pot: 500 tUSDC, round 2</li>
            {[...RING].sort((a, b) => a.order - b.order).map((m) => (
              <li key={m.name}>
                #{m.order + 1} {m.name}, trust {Math.round(m.trust * 100)}%
              </li>
            ))}
          </ul>
        </div>
      </section>
      <div className="we-details" id="we-details">
        <div className="card pad col" style={{ gap: 10 }}>
          <div className="eyebrow">The circle</div>
          <p>
            Five friends, <b>100 tUSDC</b> each per round, five rounds. Each round the <b>500 tUSDC pot</b> goes to one of them.
          </p>
          <p>
            Self-stakes: Ali 40, Ayşe 30, Can 20, Deniz 25, Ece 20. Ayşe vouches 30 for Ali. Ece receives last, so she buys <b className="no">30 NO</b> on Can and Deniz adds 10.
          </p>
          <p>
            Can&apos;s trust score: 20 YES ÷ 60 total = <b className="no">33%</b>. Ali and Ayşe are at 100%, Ece at 90%, Deniz at 85%. Can is lowest, so the order locks as Ali → Ayşe → Deniz → Ece → <b>Can last</b>.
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

      <div className="l-cta">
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
