// Two agents that read only on-chain state:
//   Risk agent        – explains each member's risk and raises early warnings.
//   Collection agent  – tracks payments, drafts reminders, explains defaults.
// A deterministic rule engine always runs; Gemini (free tier) only rewrites
// the wording when GEMINI_API_KEY is set. The numbers never come from the LLM.
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { geminiJson } from "./gemini";
import { DATA_DIR } from "./server";
import { lateAfter, deadline, money, recipientOf, requiredStake, short, type ChainState, type CircleView, type MarketView } from "./chain";
import { dueText } from "./schedule";

export type RiskItem = {
  member: string;
  name: string;
  level: "low" | "medium" | "high" | "defaulted";
  score: number; // 0-100 risk
  trust: number; // 0-100
  drop: number; // trust points lost since the previous snapshot
  reasons: string[];
  suggestion: string;
};
export type Reminder = {
  member: string;
  name: string;
  status: "paid" | "due" | "grace" | "late" | "defaulted" | "receiving";
  secondsLeft: number;
  message: string;
};
export type AgentReport = {
  circle: number;
  mode: "gemini" | "rules";
  headline: string;
  warnings: string[];
  risk: RiskItem[];
  reminders: Reminder[];
  defaultRule: string;
  at: number;
};

// ---- trust history: remembers the last trust score per market to spot sudden drops
const HIST = path.join(DATA_DIR, "trust-history.json");
type Hist = Record<string, { trust: number; at: number }[]>;
function readHist(): Hist {
  try {
    return JSON.parse(fs.readFileSync(HIST, "utf8"));
  } catch {
    return {};
  }
}
function recordTrust(c: CircleView): Record<string, number> {
  const h = readHist();
  const drops: Record<string, number> = {};
  const now = Date.now();
  for (const m of c.markets) {
    const list = h[m.pda] ?? [];
    const t = Math.round(m.trust * 100);
    // compare with the best score seen in the last 10 minutes
    const recent = list.filter((x) => now - x.at < 10 * 60_000);
    const peak = recent.length ? Math.max(...recent.map((x) => x.trust)) : t;
    drops[m.pda] = Math.max(0, peak - t);
    if (!list.length || list[list.length - 1].trust !== t) list.push({ trust: t, at: now });
    h[m.pda] = list.slice(-30);
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(HIST, JSON.stringify(h));
  } catch {}
  return drops;
}

const nameOf = (s: ChainState, w: string) => s.people[w] ?? short(w);

function roundOfPayout(c: CircleView, member: string) {
  const idx = c.members.indexOf(member);
  return c.order.indexOf(idx);
}

export function ruleReport(s: ChainState, c: CircleView): AgentReport {
  const drops = recordTrust(c);
  const now = s.chainTime;
  const risk: RiskItem[] = c.markets.map((m: MarketView) => {
    const name = nameOf(s, m.member);
    const rep = s.reputations.find((r) => r.wallet === m.member);
    const trust = Math.round(m.trust * 100);
    const drop = drops[m.pda] ?? 0;
    const reasons: string[] = [];
    let score = 100 - trust;
    if (m.defaulted) {
      return {
        member: m.member,
        name,
        level: "defaulted" as const,
        score: 100,
        trust,
        drop,
        reasons: [`Missed round ${c.currentRound + 1} past the deadline and grace period.`, `Market settled NO: insurers split the ${money(m.yes + m.no)} pool.`],
        suggestion: "Defaults stay on the wallet's reputation; next time the required self-stake doubles.",
      };
    }
    reasons.push(`Trust score ${trust}% (${money(m.yes)} YES vs ${money(m.no)} NO).`);
    if (m.no > m.yes) reasons.push("More money is insuring against this member than vouching for them.");
    if (drop >= 10) {
      score += 15;
      reasons.push(`Trust fell ${drop} points in the last minutes: someone is buying insurance fast.`);
    }
    if (m.selfStake <= c.minStake) reasons.push(`Self-stake is the minimum (${money(m.selfStake)}).`);
    else score -= 5;
    if (rep && rep.completed > 0) {
      score -= 10 * Math.min(rep.completed, 3);
      reasons.push(`Completed ${rep.completed} circle${rep.completed > 1 ? "s" : ""} before.`);
    }
    if (rep && rep.defaults > 0) {
      score += 25;
      reasons.push(`${rep.defaults} default${rep.defaults > 1 ? "s" : ""} on record.`);
    }
    if (m.backers <= 1 && c.state !== "open") reasons.push("Nobody besides the member has vouched yet.");
    const turn = roundOfPayout(c, m.member);
    if (c.state === "active") {
      const paidNow = m.paidRounds.includes(c.currentRound);
      if (!paidNow && now > deadline(c)) {
        score += 30;
        reasons.push(`Has not paid round ${c.currentRound + 1} and the deadline passed.`);
      }
      if (turn >= 0 && turn < c.currentRound) {
        score += 10;
        reasons.push("Already received the pot: the incentive to keep paying is lower now.");
      }
    }
    score = Math.max(0, Math.min(99, score));
    const level = score >= 55 ? "high" : score >= 30 ? "medium" : "low";
    let suggestion = "No action needed.";
    if (level === "high")
      suggestion =
        c.state === "open"
          ? `Ask ${name} to add self-stake (+${money(c.minStake)}) or move them later in the payout order.`
          : `Late receivers should insure against ${name}; friends who trust ${name} can vouch to restore the score.`;
    else if (level === "medium") suggestion = `A friend vouching for ${name} would lift the score; late receivers may want a small insurance position.`;
    return { member: m.member, name, level, score, trust, drop, reasons, suggestion };
  });

  const reminders: Reminder[] = [];
  if (c.state === "active") {
    const due = deadline(c);
    const late = lateAfter(c);
    const recip = recipientOf(c, c.currentRound);
    for (const m of c.markets) {
      const name = nameOf(s, m.member);
      const paid = m.paidRounds.includes(c.currentRound);
      let status: Reminder["status"];
      let message: string;
      const left = due - now;
      if (m.defaulted) {
        status = "defaulted";
        message = `${name} defaulted. Their trust market settled NO, insurers were paid from the pool and the default is now part of ${name}'s on-chain reputation.`;
      } else if (paid) {
        status = m.member === recip ? "receiving" : "paid";
        message = m.member === recip ? `${name} paid and receives this round's pot once everyone has paid.` : `${name} paid round ${c.currentRound + 1}. Thank you!`;
      } else if (now <= due) {
        status = "due";
        message = `Hi ${name}, a friendly reminder: your ${money(c.contribution)} for round ${c.currentRound + 1} is due in ${fmt(left)}${dueText(c, s.schedules?.[c.id])}. ${recip ? nameOf(s, recip) + " receives the pot this round." : ""}`.trim();
      } else if (now <= late) {
        status = "grace";
        message = `${name}, the deadline passed. You are in the ${fmt(c.graceSecs)} grace period: ${fmt(late - now)} left to pay ${money(c.contribution)} before anyone can mark a default. Catch-up plan: pay now plus a ${money(Math.round(c.contribution * 5) / 100)} late fee to this round's recipient, and your record shows "recovered" instead of a default.`;
      } else {
        status = "late";
        message = `${name} missed round ${c.currentRound + 1}. Anyone can now call mark_default: the self-stake and vouches go to the insurers and the default is written to ${name}'s reputation.`;
      }
      reminders.push({ member: m.member, name, status, secondsLeft: Math.max(0, (status === "grace" ? late : due) - now), message });
    }
  }

  const warnings: string[] = [];
  for (const r of risk) {
    if (r.level === "defaulted") warnings.push(`${r.name} defaulted. Insurers can claim now.`);
    else if (r.drop >= 10) warnings.push(`Early warning: ${r.name}'s trust dropped ${r.drop} points.`);
    else if (r.level === "high") warnings.push(`${r.name} is high risk (trust ${r.trust}%).`);
  }
  for (const rm of reminders) if (rm.status === "late") warnings.push(`${rm.name} is past the grace period: a default can be marked.`);

  const hi = risk.filter((r) => r.level === "high").map((r) => r.name);
  const headline =
    c.state === "completed"
      ? `Circle completed. ${c.defaults ? `${c.defaults} default settled NO; everyone else earned a trust badge.` : "Everyone paid every round."}`
      : c.state === "open"
        ? `Circle is open. ${hi.length ? `${hi.join(", ")} need${hi.length > 1 ? "" : "s"} more backing before the order is locked.` : "Trust looks healthy; order will follow the scores."}`
        : `Round ${c.currentRound + 1} of ${c.members.length}. ${reminders.filter((r) => r.status === "paid" || r.status === "receiving").length}/${reminders.filter((r) => r.status !== "defaulted").length} paid.`;

  return {
    circle: c.id,
    mode: "rules",
    headline,
    warnings,
    risk,
    reminders,
    defaultRule: `If a member has not paid ${fmt(c.graceSecs)} after the ${fmt(c.roundSecs)} round deadline, anyone can mark the default on-chain. No oracle: the cluster clock decides. Their market settles NO, so insurers split the whole pool (self-stake + vouches), and the default is written to the member's soulbound reputation.`,
    at: Date.now(),
  };
}

function fmt(sec: number) {
  sec = Math.max(0, Math.round(sec));
  if (sec >= 86400) return `${Math.round(sec / 86400)} day${sec >= 172800 ? "s" : ""}`;
  if (sec >= 3600) return `${Math.round(sec / 3600)} h`;
  if (sec >= 60) return `${Math.floor(sec / 60)}m ${sec % 60}s`;
  return `${sec}s`;
}

const Rewrite = z.object({
  headline: z.string(),
  risk: z.array(z.object({ member: z.string(), suggestion: z.string() })),
  reminders: z.array(z.object({ member: z.string(), message: z.string() })),
});

// Cache LLM wording per circle state so polling does not burn the free tier.
const llmCache = new Map<string, { at: number; out: z.infer<typeof Rewrite> }>();

export async function agentReport(s: ChainState, c: CircleView, useLlm = true): Promise<AgentReport> {
  const base = ruleReport(s, c);
  if (!useLlm || !process.env.GEMINI_API_KEY) return base;
  const keyState = JSON.stringify([c.state, c.currentRound, c.markets.map((m) => [m.yes, m.no, m.paidRounds.length, m.defaulted]), base.reminders.map((r) => r.status)]);
  const cached = llmCache.get(c.pda);
  let out = cached && cached.at > Date.now() - 5 * 60_000 && (cached as unknown as { k: string }).k === keyState ? cached.out : null;
  if (!out) {
    out = await geminiJson(
      "You are two agents for Kefil, a rotating savings circle with a trust market on each member. The Risk agent writes one short, concrete suggestion per member. The Collection agent writes warm, polite payment reminders (max 2 sentences, plain English, no emojis) that also say what happens on default. Never change numbers, names, deadlines or facts; only improve the wording.",
      JSON.stringify({
        headline: base.headline,
        rules: base.defaultRule,
        risk: base.risk.map((r) => ({ member: r.member, name: r.name, level: r.level, trust: r.trust, reasons: r.reasons, suggestion: r.suggestion })),
        reminders: base.reminders.map((r) => ({ member: r.member, name: r.name, status: r.status, message: r.message })),
      }),
      Rewrite
    );
    if (out) {
      const entry = { at: Date.now(), out, k: keyState };
      llmCache.set(c.pda, entry as unknown as { at: number; out: z.infer<typeof Rewrite> });
    }
  }
  if (!out) return base;
  const sug = new Map(out.risk.map((r) => [r.member, r.suggestion]));
  const msg = new Map(out.reminders.map((r) => [r.member, r.message]));
  return {
    ...base,
    mode: "gemini",
    headline: out.headline || base.headline,
    risk: base.risk.map((r) => ({ ...r, suggestion: sug.get(r.member) || r.suggestion })),
    reminders: base.reminders.map((r) => ({ ...r, message: msg.get(r.member) || r.message })),
  };
}

export { requiredStake };
