"use client";
// Outside risk desk: wallets that are NOT in a circle can still price its members.
// Insure (NO) = cover that pays out if the member defaults.
// Underwrite (YES) = back the member; if they pay every round you earn the
// insurers' stakes, which is the premium. Parimutuel, settled by the program.
import Link from "next/link";
import { useMemo, useState } from "react";
import { type ChainState, type CircleView } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { SOLID, Toast } from "@/components/Bits";
import "./insure.css";

const DESK = ["Mert", "Zeynep", "Burak", "Selin"];
const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

export default function InsurePage() {
  const { state } = useChain();
  const [who, setWho] = useState("Mert");
  const [amt, setAmt] = useState(10);
  const [busy, setBusy] = useState("");
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const [toast, setToast] = useState<{ text: string; sig?: string; err?: boolean } | null>(null);
  const wallet = state ? Object.entries(state.people).find(([, n]) => n === who)?.[0] : undefined;
  const book = useMemo(() => (state && wallet ? portfolio(state, wallet) : null), [state, wallet]);
  const opps = useMemo(() => (state && wallet ? opportunities(state, wallet) : []), [state, wallet]);
  const term = q.trim().toLowerCase();
  const shown = opps.filter((o) => !term || o.name.toLowerCase().includes(term) || o.circleName.toLowerCase().includes(term));
  const rows = all || term ? shown : shown.slice(0, 8);

  async function trade(circle: number, member: string, side: "vouch" | "insure") {
    setBusy(circle + member + side);
    try {
      const r = await fetch("/api/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ as: who, action: side, circle, member, amount: amt }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      await refreshChain();
      setToast({ text: `${who} ${side === "insure" ? "insured" : "underwrote"} ${amt} tUSDC.`, sig: j.sig });
    } catch (e) {
      setToast({ text: (e as Error).message, err: true });
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="rk">
      <div className="rk-topbar">
        <label className="rk-search">
          <svg viewBox="0 0 24 24" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
          <input placeholder="Search members or circles…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>

      <section className="rk-hero">
        <div className="rk-hero-copy">
          <div className="rk-eyebrow">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6z" />
            </svg>
            Outside insurers <i>•</i> liquidity from people outside the circle
          </div>
          <h1>Risk Desk</h1>
          <p>
            You don&apos;t have to be in a circle to price its members. <b className="no">Insure</b> (NO) pays out if the member defaults;{" "}
            <b className="yes">Underwrite</b> (YES) backs them and earns the insurers&apos; stakes as premium when they pay every round. The program settles
            each market from the clock, with no oracle. Every action is a real devnet transaction.
          </p>
        </div>
        <ShieldArt />
      </section>

      <div className="rk-controls">
        <div className="rk-group">
          <span className="rk-label">Act as</span>
          {DESK.map((d) => (
            <button key={d} className={`rk-pill ${who === d ? "navy" : ""}`} onClick={() => setWho(d)} aria-pressed={who === d}>
              <span className="rk-dot" style={{ background: SOLID[d] }} />
              {d}
            </button>
          ))}
        </div>
        <span className="rk-divider" aria-hidden />
        <div className="rk-group">
          <span className="rk-label">Ticket</span>
          {[5, 10, 25].map((a) => (
            <button key={a} className={`rk-pill ${amt === a ? "gold" : ""}`} onClick={() => setAmt(a)} aria-pressed={amt === a}>
              {a} tUSDC
            </button>
          ))}
        </div>
      </div>

      {book && (
        <div className="rk-stats">
          <Stat tone="navy" icon="M3.5 12h4l2.5-6 4 12 2.5-6h4" label="Open exposure" value={`${fmt(book.exposure)} tUSDC`} series={book.series.exposure} />
          <Stat tone="green" icon="M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6zM9 12l2.2 2.2L15.5 10" label="Premium earned (YES won)" value={`+${fmt(book.premiums)} tUSDC`} series={book.series.premiums} />
          <Stat tone="red" icon="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z" label="Cover paid out (NO won)" value={`+${fmt(book.cover)} tUSDC`} series={book.series.cover} />
          <Stat tone="grey" icon="M5 5l14 14M19 5 5 19" label="Stake lost" value={`−${fmt(book.lost)} tUSDC`} series={book.series.lost} />
        </div>
      )}

      <section className="rk-card">
        <div className="rk-card-head">
          <span className="rk-ic" aria-hidden>
            <svg viewBox="0 0 24 24">
              <path d="M5 20V11M10 20V5M15 20v-7M20 20V8" />
            </svg>
          </span>
          <h2>Open markets</h2>
          <span
            className="rk-info"
            tabIndex={0}
            title={`Markets ${who} can price: open circles ${who} is not a member of. Payouts are parimutuel, shown for a ${amt} tUSDC ticket.`}
            aria-label="About open markets"
          >
            i
          </span>
          <span className="rk-sub">
            {opps.length} markets {who} can price
          </span>
          {shown.length > 8 && !term && (
            <button className="rk-viewall" onClick={() => setAll((a) => !a)}>
              {all ? "Show fewer" : "View all"} <span aria-hidden>→</span>
            </button>
          )}
        </div>
        {!state && <p className="rk-muted">Reading devnet…</p>}
        {state && !shown.length && <p className="rk-muted">No open markets right now. Start a demo or open a circle.</p>}
        {!!rows.length && (
          <table className="rk-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Circle</th>
                <th>Trust</th>
                <th>Record</th>
                <th>YES / NO pool</th>
                <th>If they pay</th>
                <th>If they default</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.circle + o.member}>
                  <td data-l="Member">
                    <Link href={`/passport/${o.member}`} className="rk-member">
                      <span className={`rk-orb ${o.agent ? "agent" : ""}`} style={o.agent ? undefined : { background: `radial-gradient(circle at 35% 30%, #fff8, transparent 55%), ${SOLID[o.name] ?? "#8a7a6a"}` }}>
                        {o.agent ? <BotFace /> : o.name[0]}
                      </span>
                      <span className="rk-mname">
                        <b>{o.name}</b>
                        <small>{o.agent ? "AI agent" : "Human"}</small>
                      </span>
                    </Link>
                  </td>
                  <td data-l="Circle">
                    <Link className="rk-circle" href={`/circle/${o.circle}`} title={o.circleName}>
                      {o.circleTitle}
                    </Link>
                  </td>
                  <td data-l="Trust">
                    <span className={`rk-trust ${o.trust >= 75 ? "hi" : o.trust >= 50 ? "mid" : "lo"}`}>{o.trust}%</span>
                  </td>
                  <td data-l="Record">
                    <span className="rk-rec">
                      {o.paid} done · {o.left} left
                    </span>
                    {o.defaults > 0 && <small className="no rk-rec-def">{o.defaults} past default{o.defaults > 1 ? "s" : ""}</small>}
                  </td>
                  <td data-l="YES / NO pool" className="mono">
                    {fmt(o.yes)} / {fmt(o.no)}
                  </td>
                  <td data-l="If they pay" className="rk-up">
                    +{round2(gain(o.yes, o.no, amt, true))}
                  </td>
                  <td data-l="If they default" className="rk-down">
                    +{round2(gain(o.yes, o.no, amt, false))}
                  </td>
                  <td data-l="Action">
                    <span className="rk-acts">
                      <button className="rk-uw" disabled={!!busy} onClick={() => trade(o.circle, o.member, "vouch")} title={`Underwrite ${o.name} with ${amt} tUSDC (YES)`}>
                        {busy === o.circle + o.member + "vouch" ? <span className="spinner" /> : <IconShield />}
                        Underwrite
                      </button>
                      <button className="rk-ins" disabled={!!busy} onClick={() => trade(o.circle, o.member, "insure")} title={`Insure against ${o.name} with ${amt} tUSDC (NO)`}>
                        {busy === o.circle + o.member + "insure" ? <span className="spinner" /> : <IconBolt />}
                        Insure
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {book && (
        <section className="rk-card">
          <div className="rk-card-head">
            <span className="rk-ic" aria-hidden>
              <svg viewBox="0 0 24 24">
                <path d="M6 4h9l3 3v13H6zM9 11h6M9 15h6" />
              </svg>
            </span>
            <h2>{who}&apos;s book</h2>
            <span className="rk-sub">{book.rows.length} positions</span>
          </div>
          {!book.rows.length && <p className="rk-muted">No positions yet.</p>}
          {!!book.rows.length && (
            <table className="rk-table book">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Circle</th>
                  <th>Side</th>
                  <th>Stake</th>
                  <th>Status</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {book.rows.map((r, i) => (
                  <tr key={i}>
                    <td data-l="Member">
                      <b>{r.name}</b>
                    </td>
                    <td data-l="Circle">{r.circleTitle}</td>
                    <td data-l="Side">
                      <span className={`rk-side ${r.side}`}>{r.side}</span>
                    </td>
                    <td data-l="Stake">{fmt(r.stake)} tUSDC</td>
                    <td data-l="Status">{r.status}</td>
                    <td data-l="Result" className={r.pnl > 0 ? "rk-up" : r.pnl < 0 ? "rk-down" : ""}>
                      {r.status === "open" ? "at risk" : `${r.pnl > 0 ? "+" : ""}${r.pnl}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
      <Toast msg={toast} onClose={() => setToast(null)} />
    </div>
  );
}

function Stat({ tone, icon, label, value, series }: { tone: string; icon: string; label: string; value: string; series: number[] }) {
  return (
    <div className={`rk-stat t-${tone}`}>
      {series.length >= 2 && <Spark data={series} />}
      <span className="rk-stat-ic" aria-hidden>
        <svg viewBox="0 0 24 24">
          <path d={icon} />
        </svg>
      </span>
      <span className="rk-stat-l">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

/** Faint area chart of a cumulative series (real settled history, oldest → newest). */
function Spark({ data }: { data: number[] }) {
  const W = 200;
  const H = 60;
  const max = Math.max(...data, 1e-9);
  const min = Math.min(...data, 0);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * W, H - 4 - ((v - min) / (max - min || 1)) * (H - 10)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg className="rk-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <path d={`${line} L${W},${H} L0,${H} Z`} className="a" />
      <path d={line} className="l" />
    </svg>
  );
}

function IconShield() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6z" />
    </svg>
  );
}
function IconBolt() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z" />
    </svg>
  );
}
function BotFace() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <rect x="5" y="8" width="14" height="11" rx="3.2" />
      <path d="M12 8V4.6" />
      <circle cx="9.4" cy="13" r="1.3" className="f" />
      <circle cx="14.6" cy="13" r="1.3" className="f" />
    </svg>
  );
}

function ShieldArt() {
  return (
    <div className="rk-art" aria-hidden>
      <svg viewBox="0 0 320 260">
        <defs>
          <linearGradient id="rk-sh" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff3cf" />
            <stop offset=".35" stopColor="#f0c86f" />
            <stop offset=".7" stopColor="#c48a2c" />
            <stop offset="1" stopColor="#8f5d16" />
          </linearGradient>
          <linearGradient id="rk-sh2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1d2645" />
            <stop offset="1" stopColor="#10152a" />
          </linearGradient>
          <linearGradient id="rk-plat" x1="0" x2="1">
            <stop offset="0" stopColor="#a8701f" />
            <stop offset=".5" stopColor="#f4d488" />
            <stop offset="1" stopColor="#9b6a1d" />
          </linearGradient>
          <radialGradient id="rk-glow">
            <stop offset="0" stopColor="#f3d48e" stopOpacity=".7" />
            <stop offset="1" stopColor="#f3d48e" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="rk-coin" cx=".35" cy=".3" r=".9">
            <stop offset="0" stopColor="#fff6d8" />
            <stop offset=".5" stopColor="#efc978" />
            <stop offset="1" stopColor="#b47c26" />
          </radialGradient>
          <linearGradient id="rk-solg" x1="0" x2="1">
            <stop offset="0" stopColor="#9945ff" />
            <stop offset="1" stopColor="#19fb9b" />
          </linearGradient>
        </defs>
        <ellipse cx="160" cy="130" rx="150" ry="120" fill="url(#rk-glow)" />
        <path className="rk-swirl" d="M20 200c50-80 120 30 180-40s90-30 110 0" />
        <path className="rk-swirl" d="M10 120c60 40 100-50 160-10s90 50 140 0" />
        <ellipse cx="160" cy="232" rx="110" ry="16" fill="#5a3c0c" opacity=".18" />
        <path d="M60 214h200l-12 18H72z" fill="url(#rk-plat)" />
        <ellipse cx="160" cy="214" rx="100" ry="14" fill="#f6dc9c" stroke="#fff0c4" />
        <g className="rk-float">
          <path d="M160 26 236 54v58c0 46-31 81-76 96-45-15-76-50-76-96V54z" fill="url(#rk-sh)" stroke="#fff0c4" strokeWidth="2" />
          <path d="M160 46 218 67v45c0 36-24 63-58 75-34-12-58-39-58-75V67z" fill="url(#rk-sh2)" />
          <path d="M120 64c14-6 30-10 40-10" stroke="#fff" strokeOpacity=".35" strokeWidth="5" strokeLinecap="round" fill="none" />
          <g transform="translate(160 118)">
            <path d="M-30 -24h50l-10 10h-50z" fill="url(#rk-solg)" />
            <path d="M-20 -5h50l-10 10h-50z" fill="url(#rk-solg)" />
            <path d="M-30 14h50l-10 10h-50z" fill="url(#rk-solg)" />
          </g>
        </g>
        <g className="rk-float d2">
          <circle cx="54" cy="96" r="18" fill="url(#rk-coin)" stroke="#fff0c4" />
          <path d="M46 91h15l-3 3H43zM46 97h15l-3 3H43z" fill="#7a4f12" opacity=".7" />
        </g>
        <g className="rk-float d3">
          <circle cx="272" cy="70" r="14" fill="url(#rk-coin)" stroke="#fff0c4" />
        </g>
        <g className="rk-float">
          <circle cx="282" cy="176" r="11" fill="url(#rk-coin)" stroke="#fff0c4" />
        </g>
        <path d="M36 170l3 7 7 3-7 3-3 7-3-7-7-3 7-3z M290 120l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2z" fill="#e2b95e" />
      </svg>
    </div>
  );
}

/** Profit if the chosen side wins, after adding `amt` to it (parimutuel). */
function gain(yes: number, no: number, amt: number, onYes: boolean) {
  const side = (onYes ? yes : no) + amt;
  return (amt / side) * (yes + no + amt) - amt;
}

/** "Demo circle · 07:32 UTC" → "Demo gün · 8 Dec, 07:32" */
function titleOf(c: CircleView) {
  const when = c.createdAt ? new Date(c.createdAt * 1000) : null;
  const day = when ? when.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
  const time = when ? when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
  const base = c.name.startsWith("Demo circle") ? "Demo gün" : c.name.startsWith("Agent Credit Circle") ? "Agent circle" : c.name.length > 24 ? c.name.slice(0, 23) + "…" : c.name;
  return when && (base === "Demo gün" || base === "Agent circle") ? `${base} · ${day}, ${time}` : base;
}

function opportunities(s: ChainState, me: string) {
  const out = [];
  for (const c of s.circles) {
    if (c.state === "completed" || c.members.includes(me)) continue;
    const rounds = c.order.length || c.maxMembers;
    for (const m of c.markets) {
      if (m.outcome !== "open" || m.defaulted) continue;
      const rep = s.reputations.find((r) => r.wallet === m.member);
      out.push({
        circle: c.id,
        circleName: c.name,
        circleTitle: titleOf(c),
        member: m.member,
        name: s.people[m.member] ?? m.member.slice(0, 4),
        agent: s.kinds?.[m.member] === "agent",
        trust: Math.round(m.trust * 100),
        yes: m.yes,
        no: m.no,
        paid: m.paidRounds.length,
        left: Math.max(0, rounds - m.paidRounds.length),
        defaults: rep?.defaults ?? 0,
      });
    }
  }
  return out.sort((a, b) => a.trust - b.trust);
}

function portfolio(s: ChainState, me: string) {
  let exposure = 0;
  let premiums = 0;
  let cover = 0;
  let lost = 0;
  const series = { exposure: [] as number[], premiums: [] as number[], cover: [] as number[], lost: [] as number[] };
  const rows: { name: string; circleTitle: string; side: string; stake: number; status: string; pnl: number }[] = [];
  // Oldest circle first, so the running totals form a real history.
  for (const c of [...s.circles].sort((a, b) => a.createdAt - b.createdAt)) {
    if (c.members.includes(me)) continue;
    let touched = false;
    for (const p of c.positions.filter((x) => x.owner === me)) {
      const m = c.markets.find((x) => x.pda === p.market);
      if (!m) continue;
      for (const [side, stake] of [
        ["underwrite", p.yes],
        ["insure", p.no],
      ] as const) {
        if (!(stake > 0)) continue;
        touched = true;
        const name = s.people[m.member] ?? m.member.slice(0, 4);
        if (m.outcome === "open") {
          exposure += stake;
          rows.push({ name, circleTitle: titleOf(c), side, stake, status: "open", pnl: 0 });
          continue;
        }
        const won = (m.outcome === "yes") === (side === "underwrite");
        const winSide = side === "underwrite" ? m.yes : m.no;
        const pnl = won ? round2((stake / winSide) * (m.yes + m.no) - stake) : -stake;
        if (won && side === "underwrite") premiums += pnl;
        else if (won) cover += pnl;
        else lost += stake;
        rows.push({ name, circleTitle: titleOf(c), side, stake, status: `settled ${m.outcome.toUpperCase()}`, pnl });
      }
    }
    if (touched) {
      series.exposure.push(exposure);
      series.premiums.push(premiums);
      series.cover.push(cover);
      series.lost.push(lost);
    }
  }
  const flat = (a: number[]) => (a.length >= 2 && a.some((v) => v !== a[0]) ? a : []);
  return {
    exposure: round2(exposure),
    premiums: round2(premiums),
    cover: round2(cover),
    lost: round2(lost),
    rows: rows.reverse(),
    series: { exposure: flat(series.exposure), premiums: flat(series.premiums), cover: flat(series.cover), lost: flat(series.lost) },
  };
}
