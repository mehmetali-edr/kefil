"use client";
// Outside risk desk: wallets that are NOT in a circle can still price its members.
// Insure (NO) = cover that pays out if the member defaults.
// Underwrite (YES) = back the member; if they pay every round you earn the
// insurers' stakes, which is the premium. Parimutuel, settled by the program.
import Link from "next/link";
import { useMemo, useState } from "react";
import { explorer, type ChainState } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { Avatar, Toast } from "@/components/Bits";

const DESK = ["Mert", "Zeynep", "Burak", "Selin"];
const round2 = (n: number) => Math.round(n * 100) / 100;

export default function InsurePage() {
  const { state } = useChain();
  const [who, setWho] = useState("Mert");
  const [amt, setAmt] = useState(10);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState<{ text: string; sig?: string; err?: boolean } | null>(null);
  const wallet = state ? Object.entries(state.people).find(([, n]) => n === who)?.[0] : undefined;
  const book = useMemo(() => (state && wallet ? portfolio(state, wallet) : null), [state, wallet]);
  const opps = useMemo(() => (state && wallet ? opportunities(state, wallet) : []), [state, wallet]);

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
    <>
      <div className="section-title" style={{ marginTop: 10 }}>
        <div>
          <div className="eyebrow">Outside insurers · liquidity from people outside the circle</div>
          <h2>Risk desk</h2>
          <p className="muted" style={{ maxWidth: 760, marginTop: 6 }}>
            You don&apos;t have to be in a circle to price its members. <b className="no">Insure</b> (NO) pays out if the member defaults.{" "}
            <b className="yes">Underwrite</b> (YES) backs the member: when they pay every round, you split the insurers&apos; stakes, which is your premium.
            The program settles every market from the clock, with no oracle. Every action is a real devnet transaction.
          </p>
        </div>
      </div>

      <div className="card pad row wrap" style={{ gap: 12, marginBottom: 14 }}>
        <span className="note">Act as</span>
        {DESK.map((d) => (
          <button key={d} className={`btn sm ${who === d ? "" : "ghost"}`} onClick={() => setWho(d)}>
            {d}
          </button>
        ))}
        <span className="note" style={{ marginLeft: 12 }}>
          Ticket
        </span>
        {[5, 10, 25].map((a) => (
          <button key={a} className={`btn sm ${amt === a ? "" : "ghost"}`} onClick={() => setAmt(a)}>
            {a} tUSDC
          </button>
        ))}
      </div>

      {book && (
        <div className="stats" style={{ marginBottom: 14 }}>
          <div className="card stat">
            <span>Open exposure</span>
            <b>{book.exposure} tUSDC</b>
          </div>
          <div className="card stat">
            <span>Premiums earned (YES won)</span>
            <b className="yes">+{book.premiums} tUSDC</b>
          </div>
          <div className="card stat">
            <span>Cover paid out (NO won)</span>
            <b className="yes">+{book.cover} tUSDC</b>
          </div>
          <div className="card stat">
            <span>Stakes lost</span>
            <b className={book.lost ? "no" : ""}>−{book.lost} tUSDC</b>
          </div>
        </div>
      )}

      <div className="card pad" style={{ marginBottom: 14 }}>
        <div className="eyebrow" style={{ marginBottom: 8 }}>
          Open markets {who} can price (circles {who} is not in)
        </div>
        {!state && <p className="note">Reading devnet…</p>}
        {state && !opps.length && <p className="note">No open markets right now. Start a demo or open a circle.</p>}
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Member</th>
                <th>Circle</th>
                <th>Trust</th>
                <th>Record</th>
                <th>YES / NO pool</th>
                <th>If they pay ({amt} YES)</th>
                <th>If they default ({amt} NO)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {opps.map((o) => (
                <tr key={o.circle + o.member}>
                  <td>
                    <span className="row" style={{ gap: 8 }}>
                      <Avatar name={o.name} />
                      <Link href={`/passport/${o.member}`} className="name-link">
                        {o.agent ? "🤖" : "👤"} {o.name}
                      </Link>
                    </span>
                  </td>
                  <td>
                    <Link className="gold" href={`/circle/${o.circle}`}>
                      {o.circleName.length > 26 ? o.circleName.slice(0, 25) + "…" : o.circleName}
                    </Link>
                  </td>
                  <td className={o.trust >= 75 ? "yes" : o.trust >= 50 ? "" : "no"}>{o.trust}%</td>
                  <td>
                    {o.completed} done · <span className={o.defaults ? "no" : ""}>{o.defaults} def</span>
                  </td>
                  <td>
                    {o.yes} / {o.no}
                  </td>
                  <td className="yes">+{round2(gain(o.yes, o.no, amt, true))}</td>
                  <td className="yes">+{round2(gain(o.yes, o.no, amt, false))}</td>
                  <td>
                    <span className="row" style={{ gap: 6 }}>
                      <button className="btn yes sm" disabled={!!busy} onClick={() => trade(o.circle, o.member, "vouch")}>
                        {busy === o.circle + o.member + "vouch" ? <span className="spinner" /> : null}Underwrite
                      </button>
                      <button className="btn no sm" disabled={!!busy} onClick={() => trade(o.circle, o.member, "insure")}>
                        {busy === o.circle + o.member + "insure" ? <span className="spinner" /> : null}Insure
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {book && (
        <div className="card pad">
          <div className="eyebrow" style={{ marginBottom: 8 }}>
            {who}&apos;s book
          </div>
          {!book.rows.length && <p className="note">No positions yet.</p>}
          <div className="table-wrap">
            <table className="tbl">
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
                    <td>{r.name}</td>
                    <td>{r.circleName}</td>
                    <td className={r.side === "underwrite" ? "yes" : "no"}>{r.side}</td>
                    <td>{r.stake}</td>
                    <td>{r.status}</td>
                    <td className={r.pnl > 0 ? "yes" : r.pnl < 0 ? "no" : ""}>{r.status === "open" ? "at risk" : `${r.pnl > 0 ? "+" : ""}${r.pnl}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Toast msg={toast} onClose={() => setToast(null)} />
      {toast?.sig && (
        <a className="note gold" href={explorer("tx", toast.sig)} target="_blank" rel="noreferrer" style={{ display: "none" }}>
          tx
        </a>
      )}
    </>
  );
}

/** Profit if the chosen side wins, after adding `amt` to it (parimutuel). */
function gain(yes: number, no: number, amt: number, onYes: boolean) {
  const side = (onYes ? yes : no) + amt;
  return (amt / side) * (yes + no + amt) - amt;
}

function opportunities(s: ChainState, me: string) {
  const out = [];
  for (const c of s.circles) {
    if (c.state === "completed" || c.members.includes(me)) continue;
    for (const m of c.markets) {
      if (m.outcome !== "open" || m.defaulted) continue;
      const rep = s.reputations.find((r) => r.wallet === m.member);
      out.push({
        circle: c.id,
        circleName: c.name,
        member: m.member,
        name: s.people[m.member] ?? m.member.slice(0, 4),
        agent: s.kinds?.[m.member] === "agent",
        trust: Math.round(m.trust * 100),
        yes: m.yes,
        no: m.no,
        completed: rep?.completed ?? 0,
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
  const rows: { name: string; circleName: string; side: string; stake: number; status: string; pnl: number }[] = [];
  for (const c of s.circles) {
    if (c.members.includes(me)) continue;
    for (const p of c.positions.filter((x) => x.owner === me)) {
      const m = c.markets.find((x) => x.pda === p.market);
      if (!m) continue;
      for (const [side, stake] of [
        ["underwrite", p.yes],
        ["insure", p.no],
      ] as const) {
        if (!(stake > 0)) continue;
        const name = s.people[m.member] ?? m.member.slice(0, 4);
        if (m.outcome === "open") {
          exposure += stake;
          rows.push({ name, circleName: c.name, side, stake, status: "open", pnl: 0 });
          continue;
        }
        const won = (m.outcome === "yes") === (side === "underwrite");
        const winSide = side === "underwrite" ? m.yes : m.no;
        const pnl = won ? round2((stake / winSide) * (m.yes + m.no) - stake) : -stake;
        if (won && side === "underwrite") premiums += pnl;
        else if (won) cover += pnl;
        else lost += stake;
        rows.push({ name, circleName: c.name, side, stake, status: `settled ${m.outcome.toUpperCase()}`, pnl });
      }
    }
  }
  return { exposure: round2(exposure), premiums: round2(premiums), cover: round2(cover), lost: round2(lost), rows };
}
