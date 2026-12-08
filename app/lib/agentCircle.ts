// Agent circle: an altın günü where most members are autonomous AI agents,
// on the same program and the same kind of circle as humans.
// Each agent decides every step from on-chain data only (token balance =
// treasury runway, trust markets, reputation) with a deterministic policy.
// Ali is a human who delegated his installments to a personal auto-pay agent,
// and Ayşe (human) vouches for an agent from outside the circle.
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { BN } from "@anchor-lang/core";
import { getAccount, TOKEN_PROGRAM_ID, createMintToInstruction, createApproveCheckedInstruction, createAssociatedTokenAccountIdempotentInstruction } from "@solana/spl-token";
import { AGENT_OWNERS, OWNER_LIMIT } from "./agentOwners";
import { allowanceOf, autopayKey, runAutopay } from "./autopay";
import { Keypair, type TransactionInstruction } from "@solana/web3.js";
import { MINT, lateAfter, recipientOf, requiredStake, toUnits, type ChainState, type CircleView } from "./chain";
import { scheduleMemo } from "./memos";
import { demoSchedule } from "./schedule";
import { DATA_DIR, adminKey, ata, conn, getCircle, getState, ix, loadKey, personKey, programAs, sendIxs } from "./server";

const FILE = path.join(DATA_DIR, "agent-circle.json");
/** One agent decision: what it read on-chain (obs), why (reason), what it sent (action + sig). */
export type Decision = { who: string; kind: "agent" | "human" | "autopay"; action: string; reason: string; obs?: string; sig?: string; at: number };
export type AgentRun = { circleId?: number; done: string[]; feed: Decision[] };

const CONTRIB = 50;
export const AGENT_STEPS = [
  { id: "setup", title: "Agents get their treasuries", text: "Each agent's wallet is topped up to its starting treasury. FlakyBot starts with only 75 tUSDC." },
  { id: "join", title: "Agents (and Ali) join", text: "Each agent sizes its own self-stake from its treasury and reputation. Ali joins and turns on his auto-pay agent." },
  { id: "market", title: "Agents price each other", text: "Agents read each other's on-chain balances: runway = treasury ÷ installment. Short runway → insure, long runway → vouch. Ayşe (human) vouches for ComputeBot." },
  { id: "start", title: "Order locked by trust", text: "Same program, same rule: the highest trust receives first." },
  { id: "round1", title: "Round 1: everyone pays", text: "Agents pay from their treasuries; Ali's auto-pay agent pays for him. The pot goes to the first in line." },
  { id: "round2", title: "Round 2: FlakyBot runs dry", text: "FlakyBot's income stopped and its treasury can't cover the installment. TraderBot sees it on-chain and buys more insurance before the deadline." },
  { id: "default", title: "TraderBot enforces the default", text: "After deadline + grace, TraderBot calls mark_default itself: no oracle, no human. FlakyBot's market settles NO." },
  { id: "claim", title: "Insurers get paid", text: "Agents that insured against FlakyBot split its pool." },
  { id: "finish", title: "Remaining rounds", text: "FlakyBot's round is skipped; every other member receives its lump sum." },
  { id: "settle", title: "Reputation for agents", text: "Honest agents earn the same soulbound reputation as humans: cheaper collateral in their next circle." },
] as const;

export function readRun(): AgentRun {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return { done: [], feed: [] };
  }
}
function writeRun(r: AgentRun) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(r, null, 2));
}
export function adoptRun(d: unknown) {
  const x = d as AgentRun | null;
  if (!x || !Array.isArray(x.done) || !Array.isArray(x.feed)) return;
  writeRun(x); // the browser is the source of truth for its own run
}
export function resetRun() {
  writeRun({ done: [], feed: [] });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function balance(w: Keypair) {
  try {
    return Number((await getAccount(conn, ata(w.publicKey))).amount) / 1e6;
  } catch {
    return 0;
  }
}

type Agent = { name: string; role: string; key: string; treasury: number; kp: Keypair; wallet: string };
function agentsOf(s: ChainState): Agent[] {
  return Object.entries(s.agents ?? {}).map(([wallet, a]) => ({ ...a, wallet, kp: loadKey(a.key) }));
}

export async function runAgentNext(): Promise<AgentRun> {
  const r = readRun();
  const next = AGENT_STEPS.find((x) => !r.done.includes(x.id));
  if (!next) return r;
  const decisions = await step(next.id, r);
  r.feed.push(...decisions);
  r.done.push(next.id);
  writeRun(r);
  return r;
}

async function step(id: string, r: AgentRun): Promise<Decision[]> {
  const s = await getState(0);
  const agents = agentsOf(s);
  if (agents.length < 4) throw new Error("Agent wallets missing: run node scripts/seed-agents.mjs");
  const admin = adminKey();
  const ali = personKey("Ali");
  const aliW = ali.publicKey.toBase58();
  const out: Decision[] = [];
  const say = (who: string, kind: Decision["kind"], action: string, reason: string, sig?: string, obs?: string) => out.push({ who, kind, action, reason, sig, obs, at: Date.now() });
  const by = (n: string) => agents.find((a) => a.name === n)!;
  const c = r.circleId ? await getCircle(r.circleId) : null;
  const need = () => {
    if (!c) throw new Error("Run setup first");
    return c;
  };

  if (id === "setup") {
    const ixs: TransactionInstruction[] = [];
    const topUp = async (kp: Keypair, target: number) => {
      const bal = await balance(kp);
      if (bal < target - 0.01) ixs.push(createMintToInstruction(MINT, ata(kp.publicKey), admin.publicKey, toUnits(target - bal).toNumber()));
    };
    for (const a of agents) {
      // Treasury plus any extra collateral its reputation now demands, so the story replays the same way.
      const rep = s.reputations.find((x) => x.wallet === a.wallet);
      await topUp(a.kp, a.treasury + Math.max(0, requiredStake(20, rep) - 20));
    }
    await topUp(ali, 400);
    await topUp(personKey("Ayşe"), 60);
    if (ixs.length) await sendIxs(ixs, [admin]);
    // Owners: each human owner grants its bot a capped, revocable allowance (SPL approve on the owner's own wallet).
    const grants: { a: Agent; owner: string; kp: Keypair }[] = [];
    for (const a of agents) {
      const owner = AGENT_OWNERS[a.name];
      if (!owner) continue;
      const kp = personKey(owner);
      const cur = await getAccount(conn, ata(kp.publicKey)).catch(() => null);
      if (cur?.delegate?.toBase58() === a.wallet && Number(cur.delegatedAmount) / 1e6 >= OWNER_LIMIT - 0.01) continue;
      grants.push({ a, owner, kp });
    }
    if (grants.length) {
      const gix = grants.flatMap(({ a, kp }) => [
        createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, ata(kp.publicKey), kp.publicKey, MINT),
        createApproveCheckedInstruction(ata(kp.publicKey), MINT, a.kp.publicKey, kp.publicKey, BigInt(OWNER_LIMIT * 1e6), 6),
      ]);
      const gsig = await sendIxs(gix, [admin, ...grants.map((g) => g.kp)]);
      for (const g of grants) say(g.owner, "human", `approve ${g.a.name} · ${OWNER_LIMIT} tUSDC limit`, `${g.owner} owns ${g.a.name}: a capped allowance on ${g.owner}'s own wallet, enforced by the token program and revocable at any time.`, gsig);
    }
    const cid = Math.floor(Date.now() / 1000);
    const create = await programAs(admin)
      .methods.createCircle(new BN(cid), toUnits(CONTRIB), 5, new BN(60), new BN(10), toUnits(20), `Agent Credit Circle · ${new Date().toISOString().slice(11, 16)}`)
      .accounts({ admin: admin.publicKey, mint: MINT, tokenProgram: TOKEN_PROGRAM_ID })
      .instruction();
    // Weekly agent circle, fast-forwarded: 60 s on-chain = 1 week.
    const sig = await sendIxs([create, scheduleMemo(demoSchedule("weekly", 60, 1))], [admin]);
    r.circleId = cid;
    for (const a of agents) say(a.name, "agent", "treasury", `${a.role}. Treasury ${(await balance(a.kp)).toFixed(0)} tUSDC.`);
    say("Kefil", "agent", "open circle", `Agent Credit Circle opened: ${CONTRIB} tUSDC a round, 5 seats, 60 s rounds. Pooled lump sums let each agent prepay compute and API credits in bulk.`, sig);
    return out;
  }

  if (id === "join") {
    const circle = need();
    for (const a of agents) {
      const bal = await balance(a.kp);
      const rep = s.reputations.find((x) => x.wallet === a.wallet);
      const req = requiredStake(circle.minStake, rep);
      // Policy: stake 10% of treasury, at least the required minimum, at most 60.
      const stake = Math.max(req, Math.min(60, Math.round(bal * 0.1)));
      const sig = await sendIxs([await ix.join(a.kp, circle, stake)], [a.kp]);
      say(a.name, "agent", `join · stake ${stake}`, `Treasury ${bal.toFixed(0)} → staking ${stake} (10% policy, minimum ${req}${req < circle.minStake ? " thanks to reputation" : ""}).`, sig, `token balance(own wallet) = ${bal.toFixed(0)} tUSDC · reputation PDA: ${rep?.completed ?? 0} completed, ${rep?.defaults ?? 0} defaults`);
    }
    const rep = s.reputations.find((x) => x.wallet === aliW);
    const stake = Math.max(20, requiredStake(circle.minStake, rep));
    const sig = await sendIxs([await ix.join(ali, circle, stake)], [ali]);
    say("Ali", "human", `join · stake ${stake}`, "Human member. He keeps his own wallet and hands only the installments to an auto-pay agent.", sig);
    // Ali signs an SPL approve: the agent may spend up to CAP from Ali's own token account. Revocable any time.
    const CAP = CONTRIB * 5;
    const sig2 = await sendIxs([createApproveCheckedInstruction(ata(ali.publicKey), MINT, autopayKey().publicKey, ali.publicKey, BigInt(CAP * 1e6), 6)], [ali]);
    say("Ali", "human", `approve auto-pay · cap ${CAP}`, `Signed an SPL approve: the Kefil auto-pay agent (${autopayKey().publicKey.toBase58().slice(0, 4)}…) may spend up to ${CAP} tUSDC from Ali's own wallet. The money stays with Ali; he can revoke at any time.`, sig2);
    return out;
  }

  if (id === "market") {
    const circle = need();
    const runway = async (a: Agent) => (await balance(a.kp)) / CONTRIB;
    const rw: Record<string, number> = {};
    for (const a of agents) rw[a.name] = await runway(a);
    const trader = by("TraderBot");
    const compute = by("ComputeBot");
    const scraper = by("ScraperBot");
    const flaky = by("FlakyBot");
    const obsOf = (n: string) => `token balance(${n}) = ${(rw[n] * CONTRIB).toFixed(0)} tUSDC · installment ${CONTRIB} · 5 rounds → runway ${rw[n].toFixed(1)}`;
    const trades: [Agent | "Ayşe", string, number, boolean, string, Decision["kind"]][] = [
      [compute, scraper.wallet, 15, true, `ScraperBot runway ${rw.ScraperBot.toFixed(1)} rounds ≥ 4 left: vouching.`, "agent"],
      [scraper, compute.wallet, 15, true, `ComputeBot runway ${rw.ComputeBot.toFixed(1)} rounds: safe, vouching.`, "agent"],
      [trader, flaky.wallet, 25, false, `FlakyBot runway only ${rw.FlakyBot.toFixed(1)} rounds for 5 installments: insuring.`, "agent"],
      [compute, flaky.wallet, 10, false, `FlakyBot can't fund the whole circle from its treasury: small hedge.`, "agent"],
      [trader, aliW, 10, true, "Ali gave an auto-pay agent a capped, revocable allowance for his installments: low chance of a missed round, vouching for the human.", "agent"],
      ["Ayşe", compute.wallet, 20, true, "Human vouching for an agent: she uses ComputeBot's inference API every day.", "human"],
    ];
    for (const [who, member, amt, yes, why, kind] of trades) {
      const kp = who === "Ayşe" ? personKey("Ayşe") : who.kp;
      const sig = await sendIxs([await ix.trade(kp, circle, member, amt, yes)], [kp]);
      const target = s.people[member];
      say(who === "Ayşe" ? "Ayşe" : who.name, kind, `${yes ? "vouch" : "insure"} ${target} · ${amt}`, why, sig, kind === "agent" ? (rw[target] !== undefined ? obsOf(target) : `token delegate(${target}) = auto-pay agent · allowance ${(await allowanceOf(ali.publicKey)).amount} tUSDC`) : undefined);
    }
    return out;
  }

  if (id === "start") {
    const circle = need();
    const sig = await sendIxs([await ix.start(admin, circle)], [admin]);
    const after = await getCircle(circle.id);
    say("Kefil", "agent", "order locked", after.order.map((i) => s.people[after.members[i]]).join(" → "), sig);
    return out;
  }

  const pay = async (circle: CircleView, skipFlaky: boolean) => {
    for (const m of circle.markets) {
      if (m.defaulted || m.paidRounds.includes(circle.currentRound)) continue;
      const name = s.people[m.member];
      if (m.member === aliW) {
        // The auto-pay agent signs with its own key; the token program checks Ali's allowance.
        const r = (await runAutopay(await getState(0), aliW)).find((x) => x.circle === circle.id);
        if (r) say("Ali's auto-pay", "autopay", r.paid ? `contribute_for(Ali) · round ${circle.currentRound + 1}` : "can't pay", r.reason, r.sig, `circle.paid_mask: Ali unpaid · token delegate(Ali) = this agent`);
        else {
          const al = await allowanceOf(ali.publicKey);
          say("Ali's auto-pay", "autopay", "nothing due", `Allowance left ${al.amount} tUSDC.`);
        }
        continue;
      }
      const a = agents.find((x) => x.wallet === m.member)!;
      const bal = await balance(a.kp);
      if (bal < CONTRIB || (skipFlaky && a.name === "FlakyBot")) {
        say(a.name, "agent", "skip payment", `Treasury ${bal.toFixed(0)} tUSDC < ${CONTRIB} installment and no income this round. Cannot pay.`, undefined, `token balance(own wallet) = ${bal.toFixed(0)} tUSDC · due ${CONTRIB}`);
        continue;
      }
      const sig = await sendIxs([await ix.contribute(a.kp, circle)], [a.kp]);
      say(a.name, "agent", `pay round ${circle.currentRound + 1}`, `Treasury ${bal.toFixed(0)} ≥ ${CONTRIB}: paying keeps trust and reputation.`, sig, `circle.paid_mask bit ${circle.currentRound + 1} empty · token balance(own wallet) = ${bal.toFixed(0)} tUSDC`);
    }
  };
  const payout = async (circleId: number) => {
    const f = await getCircle(circleId);
    const rcp = recipientOf(f, f.currentRound)!;
    const sig = await sendIxs([await ix.payout(admin, f, rcp)], [admin]);
    const who = s.people[rcp];
    say(who, s.kinds[rcp] === "agent" ? "agent" : "human", `receives ${f.pot} tUSDC`, s.kinds[rcp] === "agent" ? `Lump sum used to prepay ${who === "ComputeBot" ? "a month of GPU hours at a bulk discount" : who === "ScraperBot" ? "proxy and API credits" : "exchange fees and data feeds"}.` : "Ali's turn: the pot lands in his wallet.", sig);
  };

  if (id === "round1") {
    const circle = need();
    await pay(circle, false);
    await payout(circle.id);
    return out;
  }

  if (id === "round2") {
    const circle = need();
    await pay(circle, true);
    const flaky = by("FlakyBot");
    const trader = by("TraderBot");
    const bal = await balance(flaky.kp);
    const sig = await sendIxs([await ix.trade(trader.kp, circle, flaky.wallet, 20, false)], [trader.kp]);
    say("TraderBot", "agent", "insure FlakyBot · +20", `Early warning: FlakyBot's on-chain treasury is ${bal.toFixed(0)} tUSDC, below one installment, and it hasn't paid round 2. Raising the hedge before the deadline.`, sig, `token balance(FlakyBot) = ${bal.toFixed(0)} tUSDC < ${CONTRIB} · paid_mask round 2: FlakyBot unpaid`);
    return out;
  }

  if (id === "default") {
    let circle = need();
    const flaky = by("FlakyBot");
    const trader = by("TraderBot");
    for (let i = 0; i < 40; i++) {
      const st = await getState(0);
      if (st.chainTime > lateAfter(circle) + 1) break;
      await sleep(1500);
    }
    let sig: string | undefined;
    for (let i = 0; i < 8 && !sig; i++) {
      try {
        sig = await sendIxs([await ix.markDefault(trader.kp, circle, flaky.wallet), await ix.resolve(trader.kp, circle, flaky.wallet)], [trader.kp]);
      } catch (e) {
        if (!/NotLateYet|0x177d/.test(String(e))) throw e;
        await sleep(2500);
      }
    }
    if (!sig) throw new Error("Grace period has not passed on-chain yet; try again in a few seconds.");
    say("TraderBot", "agent", "mark_default(FlakyBot)", "Deadline + 10 s grace passed on the cluster clock and FlakyBot's round-2 bit is still empty. Enforcing: its market settles NO.", sig, `Clock sysvar ${(await getState(0)).chainTime} > deadline + grace ${lateAfter(circle)} · paid_mask: FlakyBot unpaid`);
    circle = await getCircle(circle.id);
    await payout(circle.id);
    return out;
  }

  if (id === "claim") {
    const circle = need();
    const flaky = by("FlakyBot");
    const m = circle.markets.find((x) => x.member === flaky.wallet)!;
    for (const p of circle.positions.filter((x) => x.market === m.pda && x.no > 0 && !x.claimed)) {
      const a = agents.find((x) => x.wallet === p.owner);
      if (!a) continue;
      const sig = await sendIxs([await ix.claim(a.kp, circle, flaky.wallet)], [a.kp]);
      const won = Math.round((p.no / m.no) * (m.yes + m.no) * 100) / 100;
      say(a.name, "agent", `claim +${won}`, `Insured ${p.no}, pool ${m.yes + m.no}: payout ${won} tUSDC (+${Math.round(won - p.no)} profit).`, sig, `market(FlakyBot).outcome = NO · own position: ${p.no} NO`);
    }
    return out;
  }

  if (id === "finish") {
    let circle = need();
    while (circle.state === "active") {
      await pay(circle, false);
      await payout(circle.id);
      circle = await getCircle(circle.id);
    }
    say("Kefil", "agent", "circle completed", "FlakyBot's own round was skipped. Every other member received its lump sum.");
    return out;
  }

  if (id === "settle") {
    const circle = need();
    const honest = circle.markets.filter((m) => !m.defaulted && m.outcome === "open");
    if (honest.length) say("Kefil", "agent", "settle YES", honest.map((m) => s.people[m.member]).join(", ") + " paid every round.", await sendIxs(await Promise.all(honest.map((m) => ix.resolve(admin, circle, m.member))), [admin]));
    const f = await getCircle(circle.id);
    for (const p of f.positions.filter((x) => !x.claimed)) {
      const m = f.markets.find((x) => x.pda === p.market)!;
      if (m.outcome === "open") continue;
      const name = s.people[p.owner];
      const kp = p.owner === aliW ? ali : name === "Ayşe" ? personKey("Ayşe") : agents.find((a) => a.wallet === p.owner)?.kp;
      if (!kp) continue;
      try {
        await sendIxs([await ix.claim(kp, f, m.member)], [kp]);
      } catch {}
    }
    const st = await getState(0);
    for (const a of agents) {
      const rep = st.reputations.find((x) => x.wallet === a.wallet);
      say(a.name, "agent", a.name === "FlakyBot" ? "reputation: default" : "reputation +1", a.name === "FlakyBot" ? `Default on record: next circle needs ${requiredStake(20, rep)} tUSDC stake.` : `${rep?.completed ?? 0} completed circle(s): next self-stake ${requiredStake(20, rep)} tUSDC.`);
    }
    return out;
  }
  throw new Error("Unknown step");
}

/** Live balances of every agent wallet plus Ali's auto-pay allowance, for the /agents cards. */
export async function agentWallets() {
  const s = await getState();
  const agents = agentsOf(s);
  const ali = personKey("Ali").publicKey;
  const [bals, sols, al] = await Promise.all([
    Promise.all(agents.map((a) => balance(a.kp))),
    conn.getMultipleAccountsInfo([...agents.map((a) => a.kp.publicKey), autopayKey().publicKey]),
    allowanceOf(ali).catch(() => null),
  ]);
  const owned = await Promise.all(
    agents.map(async (a) => {
      const owner = AGENT_OWNERS[a.name];
      if (!owner) return null;
      const w = personKey(owner).publicKey;
      const acc = await getAccount(conn, ata(w)).catch(() => null);
      const delegate = acc?.delegate?.toBase58() ?? null;
      return { name: owner, wallet: w.toBase58(), limit: delegate === a.wallet ? Number(acc!.delegatedAmount) / 1e6 : 0, granted: delegate === a.wallet };
    })
  );
  return {
    agents: Object.fromEntries(agents.map((a, i) => [a.wallet, { tusdc: bals[i], sol: (sols[i]?.lamports ?? 0) / 1e9, treasury: a.treasury, owner: owned[i] }])),
    autopay: { wallet: autopayKey().publicKey.toBase58(), sol: (sols[agents.length]?.lamports ?? 0) / 1e9, principal: ali.toBase58(), allowance: al?.on ? al.amount : 0, balance: al?.balance ?? 0 },
  };
}
