// Trusted-member discovery: ranks wallets off-chain from on-chain data
// (Reputation accounts + every trust market they appear in). Rule-based, so
// the ranking is explainable; the Risk agent writes one-line reasons.
import "server-only";
import { requiredStake, type ChainState, type CircleView } from "./chain";

export type Candidate = {
  wallet: string;
  name: string;
  score: number; // 0-100 kefil score
  completed: number;
  defaults: number;
  joined: number;
  avgTrust: number; // 0-100 across all markets
  totalContributed: number;
  vouchesReceived: number;
  rising: boolean;
  risingWhy?: string;
  nextStake: number; // for a 20 tUSDC minimum
  tier: "Trusted saver" | "Circle finisher" | "Member" | "Defaulted";
  inCircles: number[];
  reason: string;
};

const DAY = 86400;

export function rankWallets(s: ChainState): Candidate[] {
  const wallets = new Set<string>([...s.reputations.map((r) => r.wallet), ...Object.keys(s.people)]);
  const circleById = new Map(s.circles.map((c) => [c.pda, c]));
  const out: Candidate[] = [];
  for (const w of wallets) {
    const rep = s.reputations.find((r) => r.wallet === w);
    const markets = s.circles.flatMap((c) => c.markets.filter((m) => m.member === w).map((m) => ({ c, m })));
    if (!rep && !markets.length) continue;
    const completed = rep?.completed ?? 0;
    const defaults = rep?.defaults ?? 0;
    const joined = rep?.joined ?? markets.length;
    const avgTrust = markets.length ? Math.round((markets.reduce((a, x) => a + x.m.trust, 0) / markets.length) * 100) : 0;
    const vouchesReceived = markets.reduce((a, x) => a + x.c.positions.filter((p) => p.market === x.m.pda && p.owner !== w && p.yes > 0).length, 0);

    // Kefil score: history dominates, market opinion and social proof refine it.
    let score = 30 + completed * 18 + Math.min(vouchesReceived, 5) * 3 + (avgTrust - 50) * 0.3 - defaults * 45;
    score = Math.max(0, Math.min(100, Math.round(score)));

    // Rising: finished a circle in the last 2 days, or trust went up in a live market.
    const last = rep ? circleById.get(rep.lastCircle) : undefined;
    let rising = false;
    let risingWhy: string | undefined;
    if (last && completed > 0 && defaults === 0 && s.chainTime - last.createdAt < 2 * DAY && last.state === "completed") {
      rising = true;
      risingWhy = `Just completed "${last.name}"`;
    }
    const live = markets.filter((x) => x.c.state !== "completed" && !x.m.defaulted);
    const backed = live.find((x) => x.m.yes > x.m.selfStake && x.m.trust >= 0.75);
    if (!rising && backed && completed > 0) {
      rising = true;
      risingWhy = `Friends keep vouching (${Math.round(backed.m.trust * 100)}% trust in "${backed.c.name}")`;
    }
    if (defaults > 0) rising = false;

    const tier: Candidate["tier"] = defaults > 0 ? "Defaulted" : completed >= 2 ? "Trusted saver" : completed === 1 ? "Circle finisher" : "Member";
    const reason =
      defaults > 0
        ? `${defaults} default${defaults > 1 ? "s" : ""} on record: needs double self-stake.`
        : completed > 0
          ? `Completed ${completed} circle${completed > 1 ? "s" : ""} with no defaults${vouchesReceived ? `, vouched for ${vouchesReceived} time${vouchesReceived > 1 ? "s" : ""}` : ""}${avgTrust ? `, average trust ${avgTrust}%` : ""}.`
          : `New member${avgTrust ? `, average trust ${avgTrust}%` : ""}: no history yet.`;
    out.push({
      wallet: w,
      name: s.people[w] ?? w.slice(0, 4) + "…" + w.slice(-4),
      score,
      completed,
      defaults,
      joined,
      avgTrust,
      totalContributed: rep?.totalContributed ?? 0,
      vouchesReceived,
      rising,
      risingWhy,
      nextStake: requiredStake(20, rep),
      tier,
      inCircles: markets.map((x) => x.c.id),
      reason,
    });
  }
  return out.sort((a, b) => b.score - a.score || b.completed - a.completed);
}

/** Wallets worth inviting to an open circle, best first, with a risk-agent reason. */
export function recommendFor(s: ChainState, c: CircleView, limit = 4) {
  const inside = new Set(c.members);
  return rankWallets(s)
    .filter((x) => !inside.has(x.wallet) && x.defaults === 0 && x.score >= 40)
    .slice(0, limit)
    .map((x) => {
      const stake = requiredStake(c.minStake, { completed: x.completed, defaults: x.defaults });
      return {
        ...x,
        stakeHere: stake,
        why:
          `Risk agent: low risk. ${x.reason}` +
          (stake < c.minStake ? ` Thanks to reputation they need only ${stake} tUSDC self-stake here instead of ${c.minStake}.` : "") +
          (x.rising ? ` Rising: ${x.risingWhy}.` : ""),
      };
    });
}
