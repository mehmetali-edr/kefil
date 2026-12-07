"use client";
// Risk heatmap: members × rounds. Past rounds show what happened (paid,
// recovered late, missed); the current and upcoming rounds are shaded by the
// market-implied default risk (NO share of that member's trust market).
import { deadline, recipientOf, type ChainState, type CircleView } from "@/lib/chain";
import { Avatar, nameOf, useChainNow } from "./Bits";

type Cell = { kind: "paid" | "recovered" | "missed" | "out" | "skip" | "risk"; risk: number; due?: boolean; late?: boolean };

// One-hue sequential ramp (low risk = faint, high = strong) on the dark surface.
const heat = (r: number) => `rgba(235, 98, 99, ${0.08 + Math.min(1, r) * 0.82})`;

export function RiskHeatmap({ circle: c, state: s }: { circle: CircleView; state: ChainState }) {
  const now = useChainNow(s);
  if (c.state === "open" || !c.order.length) return null;
  const n = c.members.length;
  const rounds = Array.from({ length: n }, (_, r) => r);
  const recovered = new Set((s.recoveries ?? []).filter((x) => x.circle === c.id).map((x) => `${x.member}:${x.round}`));
  const done = c.state === "completed";
  const defaulted = (w: string | null) => !!w && !!c.markets.find((m) => m.member === w)?.defaulted;
  // A turn whose receiver defaulted is skipped: nobody pays into it.
  const skipped = rounds.map((r) => (r < c.currentRound || done) && defaulted(recipientOf(c, r)) && !c.markets.some((m) => m.paidRounds.includes(r)));
  const rows = [...c.markets]
    .map((m) => {
      const risk = m.yes + m.no > 0 ? m.no / (m.yes + m.no) : 0.5;
      const cells: Cell[] = rounds.map((r) => {
        const paid = m.paidRounds.includes(r);
        if (skipped[r]) return { kind: "skip", risk };
        if (r < c.currentRound || done) return { kind: paid ? (recovered.has(`${m.member}:${r}`) ? "recovered" : "paid") : m.defaulted ? "missed" : "missed", risk };
        if (r === c.currentRound) {
          if (paid) return { kind: recovered.has(`${m.member}:${r}`) ? "recovered" : "paid", risk };
          if (m.defaulted) return { kind: "missed", risk };
          return { kind: "risk", risk, due: true, late: now > deadline(c) };
        }
        return m.defaulted ? { kind: "out", risk } : { kind: "risk", risk };
      });
      return { m, risk, cells };
    })
    .sort((a, b) => b.risk - a.risk);
  const label: Record<Cell["kind"], string> = { paid: "✓", recovered: "↺", missed: "✕", out: "–", skip: "–", risk: "" };
  const title = (name: string, r: number, x: Cell) =>
    x.kind === "paid"
      ? `${name} paid turn ${r + 1} on time`
      : x.kind === "recovered"
        ? `${name} paid turn ${r + 1} late, in the grace period (5% penalty)`
        : x.kind === "missed"
          ? `${name} missed turn ${r + 1}`
          : x.kind === "skip"
            ? `Turn ${r + 1} was skipped: its receiver had defaulted`
          : x.kind === "out"
            ? `${name} is out after a default`
            : `Turn ${r + 1}: market-implied risk ${Math.round(x.risk * 100)}%${x.late ? " · past the deadline, in grace" : x.due ? " · due now" : ""}`;

  return (
    <div className="card pad heat">
      <div className="row between wrap" style={{ gap: 8 }}>
        <div>
          <div className="eyebrow">Risk heatmap</div>
          <b>Who might miss which turn</b>
          <p className="note">Rows sorted by risk. Past turns show what happened; open turns are shaded by the trust market&apos;s implied default risk (insurance share of the pool).</p>
        </div>
        <div className="heat-legend note" aria-label="Legend">
          <span>
            <i className="hc paid">✓</i> paid
          </span>
          <span>
            <i className="hc recovered">↺</i> paid late
          </span>
          <span>
            <i className="hc missed">✕</i> missed
          </span>
          <span className="row" style={{ gap: 4 }}>
            risk 0%
            <i className="ramp" />
            100%
          </span>
          <span>
            <i className="hc risk gotpot" /> got the pot
          </span>
        </div>
      </div>
      <div className="table-wrap">
        <table className="heat-tbl">
          <thead>
            <tr>
              <th>Member</th>
              {rounds.map((r) => (
                <th key={r} className={r === c.currentRound && !done ? "now" : ""}>
                  Turn {r + 1}
                  {skipped[r] ? <div className="note">skipped</div> : null}
                </th>
              ))}
              <th>Risk</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ m, risk, cells }) => {
              const name = nameOf(s, m.member);
              return (
                <tr key={m.member}>
                  <td>
                    <span className="row" style={{ gap: 8 }}>
                      <Avatar name={name} size="sm" /> {name}
                    </span>
                  </td>
                  {cells.map((x, r) => (
                    <td key={r}>
                      <span
                        className={`hc ${x.kind} ${recipientOf(c, r) === m.member && !m.defaulted ? "gotpot" : ""} ${x.late ? "late" : ""}`}
                        style={x.kind === "risk" ? { background: heat(x.risk) } : undefined}
                        title={title(name, r, x)}
                      >
                        {x.kind === "risk" ? `${Math.round(x.risk * 100)}%` : label[x.kind]}
                      </span>
                    </td>
                  ))}
                  <td className={risk >= 0.4 ? "no" : risk <= 0.15 ? "yes" : ""}>
                    <b>{Math.round(risk * 100)}%</b>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
