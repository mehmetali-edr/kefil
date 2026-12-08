// Live support assistant. It answers from a small FAQ about Kefil plus the
// asker's own on-chain state (their circles, whether they paid this round,
// deadlines on the cluster clock, defaults, recoveries, auto-pay allowance).
// Gemini words the answer when GEMINI_API_KEY is set; the rule engine below
// answers otherwise, and whenever Gemini is busy. Facts never come from the LLM.
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { deadline, lateAfter, recipientOf, requiredStake, type ChainState, type CircleView } from "./chain";
import { allowanceOf } from "./autopay";
import { geminiJson } from "./gemini";
import { DATA_DIR } from "./server";

export type Msg = { role: "user" | "bot"; text: string };

const FAQ = `Kefil is an altın günü (rotating savings circle, ROSCA) on Solana devnet with test money (tUSDC, no real value).
- Join: open a gün or an invite link, press Join, and lock a self-stake (collateral). No wallet? "Continue as guest" creates a wallet in the browser and funds it with test SOL and tUSDC.
- Each round every member pays the contribution before the deadline; the pot goes to that round's receiver. Order is locked by trust when the gün starts: highest trust receives first.
- Deadline and grace: after the round deadline there is a grace period. Paying in grace is a "catch-up": a 5% late fee goes to the receiver and the record says "recovered", not "default". After deadline + grace anyone can call mark_default; the program checks the cluster clock (no oracle). The member's stake is slashed and their trust market settles NO.
- Every member has a trust market: "Will this member pay every round?" Vouch = buy YES (you back them). Insure = buy NO (you are protected if they default, e.g. you receive late). You cannot insure against yourself.
- Trust score = YES / (YES + NO) on your market. Higher trust = earlier turn.
- Reputation is soulbound: each completed gün halves the next required stake (up to 4x cheaper); a default doubles it.
- Auto-pay (Profile page): approve a capped, revocable SPL allowance to the Kefil auto-pay agent; it pays due installments with contribute_for. The money stays in your wallet; revoke any time.
- Fees: the gün itself is free. Kefil takes 1% of market winnings (profit only) when you claim.
- Faucet / test money: guest wallets are funded automatically; with your own wallet use the "Get test money" button on Profile, or faucet.solana.com for SOL.
- Friends: add friends on Profile, start a gün with friends, send "vouch for me" requests. Gün chat lives on each gün page.
- Agents: AI agents are just wallets; they join the same circles (see /agents).`;

function rel(secs: number) {
  const a = Math.abs(Math.round(secs));
  const t = a < 90 ? `${a} s` : a < 5400 ? `${Math.round(a / 60)} min` : a < 172800 ? `${Math.round(a / 3600)} h` : `${Math.round(a / 86400)} days`;
  return secs >= 0 ? `in ${t}` : `${t} ago`;
}

type Status = { circle: CircleView; line: string; late: boolean; defaulted: boolean };

function memberStatus(s: ChainState, c: CircleView, wallet: string): Status | null {
  const m = c.markets.find((x) => x.member === wallet);
  if (!m) return null;
  const now = s.chainTime;
  const name = `"${c.name}" (#${c.id})`;
  const trust = `trust ${Math.round(m.trust * 100)}%`;
  const recs = s.recoveries.filter((r) => r.circle === c.id && r.member === wallet);
  const rec = recs.length ? ` Recovered late in round(s) ${recs.map((r) => r.round + 1).join(", ")} with a ${recs[0].penalty} tUSDC late fee.` : "";
  if (m.defaulted) {
    const missed = c.order.findIndex((_, r) => !m.paidRounds.includes(r)) + 1;
    return { circle: c, defaulted: true, late: true, line: `${name}: DEFAULTED. You did not pay round ${missed} before deadline + grace, someone called mark_default, your stake was slashed and your market settled NO.${rec}` };
  }
  if (c.state === "open") return { circle: c, defaulted: false, late: false, line: `${name}: waiting for members (${c.members.length}/${c.maxMembers}). Stake ${m.selfStake} tUSDC, ${trust}.` };
  if (c.state !== "active") return { circle: c, defaulted: false, late: false, line: `${name}: ${c.state}. Paid rounds: ${m.paidRounds.map((r) => r + 1).join(", ") || "none"}.${rec}` };
  const r = c.currentRound;
  const paid = m.paidRounds.includes(r);
  const rcp = recipientOf(c, r);
  const receiver = rcp === wallet ? "you" : s.people[rcp ?? ""] ?? `${rcp?.slice(0, 4)}…`;
  const turn = c.order.findIndex((i) => c.members[i] === wallet) + 1;
  const base = `${name}: round ${r + 1}/${c.order.length}, receiver ${receiver}, your turn is round ${turn}, ${trust}.`;
  if (paid) return { circle: c, defaulted: false, late: false, line: `${base} You PAID this round.${rec}` };
  const d = deadline(c);
  const g = lateAfter(c);
  if (now <= d) return { circle: c, defaulted: false, late: false, line: `${base} Not paid yet; deadline ${rel(d - now)}.${rec}` };
  if (now <= g) return { circle: c, defaulted: false, late: true, line: `${base} LATE: the deadline passed ${rel(d - now)} and you are in the grace period (ends ${rel(g - now)}). Pay now as a catch-up (5% late fee to the receiver) to be marked "recovered" instead of defaulting.${rec}` };
  return { circle: c, defaulted: false, late: true, line: `${base} LATE and past grace (ended ${rel(g - now)}). Anyone can now call mark_default on you.${rec}` };
}

export async function supportContext(s: ChainState, wallet?: string, circleId?: number) {
  const lines: string[] = [];
  const statuses: Status[] = [];
  if (wallet) {
    const name = s.people[wallet];
    lines.push(`Asker wallet ${wallet.slice(0, 4)}…${wallet.slice(-4)}${name ? ` (${name})` : ""}.`);
    for (const c of s.circles) {
      const st = memberStatus(s, c, wallet);
      if (st) statuses.push(st);
    }
    statuses.sort((a, b) => Number(b.late) - Number(a.late) || b.circle.createdAt - a.circle.createdAt);
    lines.push(...statuses.slice(0, 6).map((x) => x.line));
    if (!statuses.length) lines.push("The asker is not in any gün yet.");
    const rep = s.reputations.find((x) => x.wallet === wallet);
    lines.push(`Reputation: ${rep?.completed ?? 0} completed, ${rep?.defaults ?? 0} defaults; next required stake ${requiredStake(20, rep)} tUSDC for a 20 tUSDC minimum.`);
    try {
      const al = await allowanceOf(new PublicKey(wallet));
      lines.push(al.on ? `Auto-pay ON: allowance ${al.amount} tUSDC left. Wallet balance ${al.balance} tUSDC.` : `Auto-pay off. Wallet balance ${al.balance} tUSDC.`);
    } catch {}
  } else lines.push("No wallet connected and no guest wallet on this device.");
  const here = circleId ? s.circles.find((c) => c.id === circleId) : undefined;
  if (here) lines.push(`They are looking at gün "${here.name}" (#${here.id}), state ${here.state}, ${here.members.length}/${here.maxMembers} members, ${here.contribution} tUSDC a round.`);
  return { text: lines.join("\n"), statuses };
}

const has = (q: string, ...w: string[]) => w.some((x) => q.includes(x));

/** Rule engine: always available, also the fallback when Gemini is busy. */
export function ruleReply(question: string, ctx: Awaited<ReturnType<typeof supportContext>>, wallet?: string): { reply: string; handoff: boolean } {
  const q = question.toLowerCase();
  const late = ctx.statuses.filter((x) => x.late || x.defaulted);
  if (has(q, "human", "person", "agent please", "insan", "yetkili", "temsilci", "canlı destek", "operator", "complain", "şikayet"))
    return { reply: "Of course. Press “Talk to a human” below, leave a contact and a line about the problem, and someone from the Kefil team picks the ticket up. Your wallet and circle status are attached automatically.", handoff: true };
  if (has(q, "late", "geç", "marked", "default", "slash", "ceza", "kesildi", "temerrüt")) {
    if (!wallet) return { reply: "Connect a wallet or continue as guest, then ask again: I'll check your circles on-chain. In short: after a round's deadline you are late; within the grace period you can still pay with a 5% late fee (recorded as “recovered”). After deadline + grace anyone can call mark_default, and the program checks the cluster clock.", handoff: false };
    if (!late.length) return { reply: `I checked on-chain: you are not late anywhere right now.\n${ctx.statuses.slice(0, 3).map((x) => "• " + x.line).join("\n") || "You are not in a gün yet."}`, handoff: false };
    return { reply: `Here is what the chain says:\n${late.slice(0, 2).map((x) => "• " + x.line).join("\n")}${late.length > 2 ? `\n• …and ${late.length - 2} older gün(s) with the same outcome.` : ""}\n\nDeadlines come from the Solana cluster clock, not from your device. If you think this is wrong, press “Talk to a human”.`, handoff: false };
  }
  if (has(q, "status", "durum", "my circle", "my gün", "günüm", "paid", "ödedim", "ödendi", "when", "ne zaman", "turn", "sıra"))
    return { reply: wallet ? `Your status, read on-chain:\n${ctx.statuses.slice(0, 4).map((x) => "• " + x.line).join("\n") || "You are not in a gün yet."}` : "Connect a wallet or continue as guest and I'll read your circles on-chain.", handoff: false };
  if (has(q, "vouch", "insure", "kefil ol", "sigorta", "market", "trust", "güven"))
    return { reply: "Every member has a trust market: “Will this member pay every round?”\n• Vouch = buy YES: you back someone; if they pay every round you share the NO side.\n• Insure = buy NO: protection if they default (useful when you receive late).\nTrust = YES ÷ (YES + NO) and sets the payout order. You can't insure against yourself. Kefil keeps 1% of winnings; the gün itself is free.", handoff: false };
  if (has(q, "join", "katıl", "stake", "teminat", "invite", "davet"))
    return { reply: "To join: open the gün (or the invite link), press Join and lock your self-stake. That stake is returned when the gün completes, and slashed only if you default. Each completed gün halves your next required stake.", handoff: false };
  if (has(q, "faucet", "sol", "test money", "para", "bakiye", "balance", "fund", "tusdc", "guest", "misafir", "wallet", "cüzdan"))
    return { reply: "Everything runs on devnet with test money. “Continue as guest” makes a browser wallet and funds it automatically. With your own wallet, use “Get test money” on the Profile page; for SOL you can also use faucet.solana.com. Nothing here is real money.", handoff: false };
  if (has(q, "auto-pay", "autopay", "otomatik", "allowance", "approve", "revoke", "iptal"))
    return { reply: "Auto-pay is on the Profile page. You sign an SPL approve with a cap; the Kefil auto-pay agent can then pay your due installments with contribute_for, never more than the cap. The money stays in your wallet and you can revoke it any time.", handoff: false };
  if (has(q, "recover", "catch", "telafi", "kurtar"))
    return { reply: "If you miss the deadline you have a grace period. Pay inside it and the collection agent records a catch-up: a 5% late fee goes to the receiver and your record says “recovered”, not “default”.", handoff: false };
  if (has(q, "fee", "komisyon", "ücret", "cost", "free", "bedava"))
    return { reply: "The gün itself is free. Kefil takes 1% of trust-market winnings (only the profit part) when you claim. That fee goes to the Kefil treasury on-chain.", handoff: false };
  if (has(q, "friend", "arkadaş"))
    return { reply: "On the Profile page: add friends by wallet or invite link, see their trust badges, start a gün with the friends you tick, or ask them to vouch for you.", handoff: false };
  if (has(q, "agent", "bot", "ajan"))
    return { reply: "AI agents are just wallets on Kefil: they join the same circles, vouch, insure and even mark defaults on their own. Watch them on the Agents page.", handoff: false };
  return { reply: "I can help with joining, stakes, vouching and insuring, deadlines and late payments, recovery, auto-pay, guest wallets and test money. Ask “why was I marked late?” and I'll check your circles on-chain, or press “Talk to a human”.", handoff: false };
}

const Reply = z.object({ reply: z.string(), handoff: z.boolean() });

export async function answer(s: ChainState, msgs: Msg[], wallet?: string, circleId?: number) {
  const ctx = await supportContext(s, wallet, circleId);
  const last = msgs.filter((m) => m.role === "user").at(-1)?.text ?? "";
  const rules = ruleReply(last, ctx, wallet);
  if (process.env.GEMINI_API_KEY) {
    const system = `You are Kefil's live support assistant inside the Kefil web app. Be warm, concrete and short (at most 90 words, plain text, bullets with "•" allowed). Reply in the language of the user's LAST message: English by default, Turkish only if that message is written in Turkish. Use ONLY the FAQ and the on-chain facts below; never invent numbers, balances or deadlines. If the user is upset, asks for a person, reports a bug or money problem you cannot resolve, set handoff=true and tell them to press "Talk to a human".\n\nFAQ:\n${FAQ}\n\nOn-chain facts about this user right now:\n${ctx.text}`;
    const convo = msgs.slice(-8).map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`).join("\n");
    const out = await geminiJson(system, convo, Reply);
    if (out?.reply) return { ...out, handoff: out.handoff || rules.handoff, source: "ai" as const };
  }
  return { ...rules, source: "rules" as const };
}

export type Ticket = { id: string; at: number; wallet?: string; contact: string; text: string; page?: string; context: string; transcript: Msg[] };
const TICKETS = path.join(DATA_DIR, "support-tickets.json");

export async function saveTicket(s: ChainState, t: Omit<Ticket, "id" | "at" | "context">, circleId?: number) {
  const ctx = await supportContext(s, t.wallet, circleId);
  const ticket: Ticket = { ...t, id: `K-${Date.now().toString(36).toUpperCase().slice(-6)}`, at: Date.now(), context: ctx.text, transcript: t.transcript.slice(-20) };
  let all: Ticket[] = [];
  try {
    all = JSON.parse(fs.readFileSync(TICKETS, "utf8"));
  } catch {}
  all.push(ticket);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(TICKETS, JSON.stringify(all.slice(-200), null, 2));
  console.log("[support-ticket]", JSON.stringify({ id: ticket.id, contact: ticket.contact, text: ticket.text, page: ticket.page }));
  return ticket;
}
