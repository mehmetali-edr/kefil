// Trust passport: everything the chain knows about one wallet's reliability,
// on one shareable page. A credit history for people (and agents) that banks
// can't see: circles finished, who vouched for them, whom they vouched for,
// defaults and recoveries. Built only from public on-chain accounts.
import "server-only";
import type { ChainState } from "./chain";
import { rankWallets, type Candidate } from "./discover";

export type PassportCircle = {
  id: number;
  name: string;
  createdAt: number;
  state: string;
  contribution: number;
  trust: number; // 0-100
  outcome: string;
  defaulted: boolean;
  selfStake: number;
  roundsPaid: number;
  rounds: number;
  recovered: number[];
};
export type PassportEdge = { wallet: string; name: string; kind: "human" | "agent"; circle: number; circleName: string; side: "vouch" | "insure"; amount: number; result: "won" | "lost" | "open" };
export type Passport = {
  wallet: string;
  name: string;
  kind: "human" | "agent";
  role?: string;
  rank: number;
  of: number;
  summary: Candidate | null;
  circles: PassportCircle[];
  backedBy: PassportEdge[];
  backed: PassportEdge[];
};

export function passportFor(s: ChainState, wallet: string): Passport {
  const ranking = rankWallets(s);
  const idx = ranking.findIndex((r) => r.wallet === wallet);
  const name = s.people[wallet] ?? wallet.slice(0, 4) + "…" + wallet.slice(-4);
  const kindOf = (w: string) => s.kinds?.[w] ?? "human";
  const nameOf = (w: string) => s.people[w] ?? w.slice(0, 4) + "…" + w.slice(-4);
  const circles: PassportCircle[] = [];
  const backedBy: PassportEdge[] = [];
  const backed: PassportEdge[] = [];
  for (const c of s.circles) {
    const m = c.markets.find((x) => x.member === wallet);
    if (m) {
      circles.push({
        id: c.id,
        name: c.name,
        createdAt: c.createdAt,
        state: c.state,
        contribution: c.contribution,
        trust: Math.round(m.trust * 100),
        outcome: m.outcome,
        defaulted: m.defaulted,
        selfStake: m.selfStake,
        roundsPaid: m.paidRounds.length,
        rounds: c.members.length,
        recovered: (s.recoveries ?? []).filter((r) => r.circle === c.id && r.member === wallet).map((r) => r.round),
      });
      for (const p of c.positions.filter((p) => p.market === m.pda && p.owner !== wallet)) {
        for (const side of ["vouch", "insure"] as const) {
          const amount = side === "vouch" ? p.yes : p.no;
          if (amount > 0)
            backedBy.push({ wallet: p.owner, name: nameOf(p.owner), kind: kindOf(p.owner), circle: c.id, circleName: c.name, side, amount, result: result(m.outcome, side) });
        }
      }
    }
    for (const p of c.positions.filter((p) => p.owner === wallet)) {
      const mk = c.markets.find((x) => x.pda === p.market);
      if (!mk || mk.member === wallet) continue;
      for (const side of ["vouch", "insure"] as const) {
        const amount = side === "vouch" ? p.yes : p.no;
        if (amount > 0)
          backed.push({ wallet: mk.member, name: nameOf(mk.member), kind: kindOf(mk.member), circle: c.id, circleName: c.name, side, amount, result: result(mk.outcome, side) });
      }
    }
  }
  circles.sort((a, b) => a.createdAt - b.createdAt);
  return {
    wallet,
    name,
    kind: kindOf(wallet),
    role: s.agents?.[wallet]?.role,
    rank: idx + 1,
    of: ranking.length,
    summary: idx >= 0 ? ranking[idx] : null,
    circles,
    backedBy,
    backed,
  };
}

function result(outcome: string, side: "vouch" | "insure"): PassportEdge["result"] {
  if (outcome === "open") return "open";
  return (outcome === "yes") === (side === "vouch") ? "won" : "lost";
}
