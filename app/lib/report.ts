// End-of-gün report card: who paid on time, who recovered, who defaulted,
// who backed whom and what it earned. Built from chain state only.
import type { ChainState, CircleView } from "./chain";

export type ReportRow = {
  wallet: string;
  name: string;
  agent: boolean;
  status: "on time" | "recovered" | "defaulted" | "in progress";
  roundsPaid: number;
  trust: number;
  receivedRound: number | null;
  marketPnl: number; // from vouches/insurance in this gün (settled markets)
  badge: boolean;
};
export type Report = {
  id: number;
  name: string;
  state: string;
  contribution: number;
  rounds: number;
  potTotal: number;
  rows: ReportRow[];
  vouches: number;
  insurance: number;
  insurersWon: number;
  backersWon: number;
};

/** Human title for a circle: demo and agent circles get a date instead of a UTC time. */
export function circleTitle(name: string, createdAt?: number) {
  const base = name.startsWith("Demo circle") ? "Demo gün" : name.startsWith("Agent Credit Circle") ? "Agent circle" : name;
  if (base === name || !createdAt) return base;
  return `${base} · ${new Date(createdAt * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Istanbul" })}`;
}

export function buildReport(s: ChainState, c: CircleView): Report {
  const nameOf = (w: string) => s.people[w] ?? w.slice(0, 4) + "…";
  const recovered = new Set((s.recoveries ?? []).filter((r) => r.circle === c.id).map((r) => r.member));
  const pnl: Record<string, number> = {};
  let insurersWon = 0;
  let backersWon = 0;
  for (const m of c.markets) {
    if (m.outcome === "open") continue;
    const pool = m.yes + m.no;
    for (const p of c.positions.filter((x) => x.market === m.pda)) {
      const stake = m.outcome === "yes" ? p.yes : p.no;
      const lost = m.outcome === "yes" ? p.no : p.yes;
      const winSide = m.outcome === "yes" ? m.yes : m.no;
      const win = winSide > 0 && stake > 0 ? (stake / winSide) * pool - stake : 0;
      if (p.owner !== m.member) {
        if (m.outcome === "no") insurersWon += win;
        else backersWon += win;
      }
      pnl[p.owner] = (pnl[p.owner] ?? 0) + win - lost;
    }
  }
  const rows: ReportRow[] = c.markets.map((m) => {
    const ri = c.order.findIndex((i) => c.members[i] === m.member);
    const status: ReportRow["status"] = m.defaulted ? "defaulted" : c.state !== "completed" ? "in progress" : recovered.has(m.member) ? "recovered" : "on time";
    return {
      wallet: m.member,
      name: nameOf(m.member),
      agent: s.kinds?.[m.member] === "agent",
      status,
      roundsPaid: m.paidRounds.length,
      trust: Math.round(m.trust * 100),
      receivedRound: ri >= 0 && ri < c.currentRound + (c.state === "completed" ? 1 : 0) && !m.defaulted ? ri + 1 : null,
      marketPnl: Math.round((pnl[m.member] ?? 0) * 100) / 100,
      badge: m.outcome === "yes",
    };
  });
  return {
    id: c.id,
    name: circleTitle(c.name, c.createdAt),
    state: c.state,
    contribution: c.contribution,
    rounds: c.members.length,
    potTotal: Math.round(c.contribution * c.markets.reduce((a, m) => a + m.paidRounds.length, 0)),
    rows,
    vouches: c.positions.reduce((a, p) => a + p.yes, 0),
    insurance: c.positions.reduce((a, p) => a + p.no, 0),
    insurersWon: Math.round(insurersWon * 100) / 100,
    backersWon: Math.round(backersWon * 100) / 100,
  };
}
