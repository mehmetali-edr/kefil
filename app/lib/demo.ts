// Demo mode: a whole circle in ~3 minutes, every step a real devnet transaction.
// Ali, Ayşe, Can, Deniz and Ece are server-held devnet wallets.
// Script: everyone joins, friends vouch, late receivers insure, the order is
// locked by trust, round 1 pays out, Can misses round 2, gets marked as
// defaulted, his market settles NO and the insurers are paid, the circle
// completes and the honest members earn their reputation badge.
import "server-only";
import fs from "node:fs";
import path from "node:path";
import { LAMPORTS_PER_SOL, SystemProgram, Transaction, type Keypair } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAccount } from "@solana/spl-token";
import { BN } from "@anchor-lang/core";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { recover } from "./recovery";
import { chatTx, clearChat } from "./chat";
import { scheduleMemo } from "./memos";
import { demoSchedule } from "./schedule";
import { DATA_DIR, PEOPLE, adminKey, ata, conn, getCircle, getState, ix, personKey, programAs, sendIxs, sendTx } from "./server";
import { MINT, lateAfter, recipientOf, requiredStake, toUnits, type CircleView } from "./chain";

const FILE = path.join(DATA_DIR, "demo.json");
export type DemoLog = { step: string; text: string; sigs: string[]; at: number };
export type Demo = { circleId?: number; done: string[]; log: DemoLog[]; busy?: boolean };

export const STEPS = [
  { id: "create", title: "Open the circle", text: "A monthly gün: 100 tUSDC on the 15th at 20:00, 15-day grace, 20 tUSDC minimum self-stake. Fast-forward: 1 minute on-chain = 1 month." },
  { id: "join", title: "Members join with self-stake", text: "Each member's stake opens the YES side of their own trust market." },
  { id: "market", title: "Friends vouch, late receivers insure", text: "Ayşe vouches for Ali, Ece and Deniz back each other, and both insure against Can." },
  { id: "start", title: "Lock the payout order by trust", text: "Highest trust receives first. Can has the lowest score, so he receives last." },
  { id: "round1", title: "Round 1: everyone pays", text: "500 tUSDC pot goes to the first in line." },
  { id: "round2", title: "Round 2: Can and Deniz miss it", text: "Ali, Ayşe and Ece pay. Can stays silent; Deniz forgets. The collection agent starts reminding both." },
  { id: "default", title: "Deniz recovers, Can defaults", text: "After the deadline the collection agent offers a catch-up plan: Deniz pays in the grace period with a 5% late fee to the recipient and gets a \"recovered\" mark. Can doesn't; after the grace period his default is marked, his market settles NO and round 2 pays out." },
  { id: "claim", title: "Insurers get paid", text: "Ece and Deniz split Can's whole pool: his self-stake plus the YES side." },
  { id: "finish", title: "Rounds 3-4 and the circle completes", text: "Can's own round is skipped. Everyone else receives their pot." },
  { id: "badges", title: "Markets settle YES, badges minted", text: "Honest members get a soulbound reputation record that lowers their next self-stake." },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

export function readDemo(): Demo {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return { done: [], log: [] };
  }
}
function writeDemo(d: Demo) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(d, null, 2));
}
export function adoptDemo(d: unknown) {
  const x = d as Demo | null;
  if (!x || !Array.isArray(x.done) || !Array.isArray(x.log)) return;
  writeDemo(x); // the browser is the source of truth for its own run
}
export function resetDemo() {
  writeDemo({ done: [], log: [] });
}

const P = () => Object.fromEntries(PEOPLE.map((p) => [p, personKey(p)])) as Record<(typeof PEOPLE)[number], Keypair>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runNext(): Promise<Demo> {
  const d = readDemo();
  const next = STEPS.find((s) => !d.done.includes(s.id));
  if (!next) return d;
  const out = await runStep(next.id, d);
  d.done.push(next.id);
  d.log.push({ step: next.id, text: out.text, sigs: out.sigs, at: Date.now() });
  writeDemo(d);
  return d;
}

async function runStep(step: StepId, d: Demo): Promise<{ text: string; sigs: string[] }> {
  const admin = adminKey();
  const ppl = P();
  const sigs: string[] = [];
  const c = d.circleId ? await getCircle(d.circleId) : null;
  const need = (x: CircleView | null): CircleView => {
    if (!x) throw new Error("Open the circle first.");
    return x;
  };

  if (step === "create") {
    // Top up demo wallets: a little SOL for fees and rent, tUSDC for rounds.
    const tx = new Transaction();
    for (const p of Object.values(ppl)) {
      const bal = await conn.getBalance(p.publicKey);
      if (bal < 0.05 * LAMPORTS_PER_SOL) tx.add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: p.publicKey, lamports: 0.08 * LAMPORTS_PER_SOL }));
      const a = ata(p.publicKey);
      let tok = 0;
      try {
        tok = Number((await getAccount(conn, a)).amount) / 1e6;
      } catch {}
      if (tok < 1000) {
        tx.add(createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, a, p.publicKey, MINT));
        tx.add(createMintToInstruction(MINT, a, admin.publicKey, toUnits(2000 - tok).toNumber()));
      }
    }
    if (tx.instructions.length) sigs.push(await sendTx(tx, [admin]));
    const id = Math.floor(Date.now() / 1000);
    const t = new Date();
    const name = `Demo circle · ${t.toISOString().slice(11, 16)} UTC`;
    const create = await programAs(admin)
      .methods.createCircle(new BN(id), toUnits(100), 5, new BN(60), new BN(30), toUnits(20), name)
      .accounts({ admin: admin.publicKey, mint: MINT, tokenProgram: TOKEN_PROGRAM_ID })
      .instruction();
    // Calendar: monthly gün, 15th at 20:00, 15-day grace. Fast-forward: 60 s on-chain = 1 month.
    sigs.push(await sendIxs([create, scheduleMemo(demoSchedule("monthly", 60, 15, "At the receiver's home, tea and börek"))], [admin]));
    d.circleId = id;
    return { text: `${name} is open on devnet.`, sigs };
  }

  if (step === "join") {
    const circle = need(c);
    const s = await getState(0);
    const plan: [string, number][] = [["Ali", 40], ["Ayşe", 30], ["Can", 20], ["Deniz", 25], ["Ece", 20]];
    const lines: string[] = [];
    for (const [name, want] of plan) {
      const kp = ppl[name as keyof typeof ppl];
      const rep = s.reputations.find((r) => r.wallet === kp.publicKey.toBase58());
      const stake = Math.max(want, requiredStake(circle.minStake, rep));
      sigs.push(await sendIxs([await ix.join(kp, circle, stake)], [kp]));
      lines.push(`${name} ${stake}`);
    }
    return { text: `Self-stakes: ${lines.join(", ")} tUSDC.`, sigs };
  }

  if (step === "market") {
    const circle = need(c);
    const w = (n: keyof typeof ppl) => ppl[n].publicKey.toBase58();
    const trades: [keyof typeof ppl, keyof typeof ppl, number, boolean][] = [
      ["Ayşe", "Ali", 30, true],
      ["Ali", "Ayşe", 20, true],
      ["Ece", "Deniz", 15, true],
      ["Deniz", "Ece", 10, true],
      ["Ece", "Can", 30, false],
      ["Deniz", "Can", 10, false],
    ];
    await Promise.all(
      trades.map(async ([t, m, amt, yes]) => {
        sigs.push(await sendIxs([await ix.trade(ppl[t], circle, w(m), amt, yes)], [ppl[t]]));
      })
    );
    return { text: "Vouches: Ayşe→Ali 30, Ali→Ayşe 20, Ece→Deniz 15, Deniz→Ece 10. Insurance against Can: Ece 30, Deniz 10.", sigs };
  }

  if (step === "start") {
    const circle = need(c);
    sigs.push(await sendIxs([await ix.start(admin, circle)], [admin]));
    const after = await getCircle(circle.id);
    const s = await getState(0);
    const order = after.order.map((i) => s.people[after.members[i]] ?? "?");
    // The organizer pins the first announcement in the gün chat (best effort: never blocks the demo).
    try {
      const org = PEOPLE.find((p) => ppl[p].publicKey.toBase58() === after.members[0]);
      if (org) {
        sigs.push(await sendTx(chatTx(ppl[org], after, `Order is set! First gathering at ${order[0]}'s place. I bring tea, Ayşe brings börek. Pay before the deadline 🙂`, true), [ppl[org]]));
        clearChat(after.id);
      }
    } catch {}
    return { text: `Payout order locked: ${order.join(" → ")}.`, sigs };
  }

  if (step === "round1" || step === "round2") {
    const circle = need(c);
    const payers = step === "round1" ? PEOPLE : PEOPLE.filter((p) => p !== "Can" && p !== "Deniz");
    await Promise.all(
      payers.map(async (p) => {
        const m = circle.markets.find((x) => x.member === ppl[p].publicKey.toBase58());
        if (m?.paidRounds.includes(circle.currentRound) || m?.defaulted) return;
        sigs.push(await sendIxs([await ix.contribute(ppl[p], circle)], [ppl[p]]));
      })
    );
    if (step === "round2") {
      try {
        sigs.push(await sendTx(chatTx(ppl.Deniz, circle, "Sorry friends, salary is late this month. I will pay in the grace period.", false), [ppl.Deniz]));
        clearChat(circle.id);
      } catch {}
      return { text: "Ali, Ayşe and Ece paid round 2. Can and Deniz did not. Deniz wrote in the chat that she will catch up.", sigs };
    }
    const fresh = await getCircle(circle.id);
    const r = recipientOf(fresh, fresh.currentRound)!;
    sigs.push(await sendIxs([await ix.payout(admin, fresh, r)], [admin]));
    const s = await getState(0);
    return { text: `Round 1 pot of ${fresh.pot} tUSDC paid to ${s.people[r]}.`, sigs };
  }

  if (step === "default") {
    let circle = need(c);
    const can = ppl.Can.publicKey.toBase58();
    // 1) Deadline passes: the collection agent offers Deniz a catch-up plan; she takes it in the grace period.
    let recovered = "";
    for (let i = 0; i < 60; i++) {
      const s = await getState(0);
      if (s.chainTime > circle.roundStartedAt + circle.roundSecs + 1) break;
      await sleep(1500);
    }
    try {
      const fresh = await getCircle(circle.id);
      const dm = fresh.markets.find((x) => x.member === ppl.Deniz.publicKey.toBase58());
      if (dm && !dm.paidRounds.includes(fresh.currentRound)) {
        const r = await recover(ppl.Deniz, fresh, (await getState(0)).chainTime);
        sigs.push(r.sig);
        recovered = `Deniz missed the deadline, took the collection agent's catch-up plan in the grace period (100 + ${r.penalty} tUSDC late fee to the recipient) and is marked "recovered", not defaulted. `;
      }
    } catch (e) {
      console.error("[demo] recovery", e);
    }
    // 2) Wait for the cluster clock to pass deadline + grace (the UI shows a countdown).
    for (let i = 0; i < 40; i++) {
      const s = await getState(0);
      if (s.chainTime > lateAfter(circle) + 1) break;
      await sleep(1500);
    }
    let marked = false;
    for (let i = 0; i < 8 && !marked; i++) {
      try {
        sigs.push(await sendIxs([await ix.markDefault(admin, circle, can), await ix.resolve(admin, circle, can)], [admin]));
        marked = true;
      } catch (e) {
        if (!/NotLateYet|0x177d/.test(String(e))) throw e;
        await sleep(2500);
      }
    }
    if (!marked) throw new Error("The grace period has not passed on-chain yet. Try again in a few seconds.");
    circle = await getCircle(circle.id);
    const r = recipientOf(circle, circle.currentRound)!;
    sigs.push(await sendIxs([await ix.payout(admin, circle, r)], [admin]));
    const s = await getState(0);
    return { text: recovered + `Can marked as defaulted, his market settled NO. Round 2 pot of ${circle.pot} tUSDC paid to ${s.people[r]}.`, sigs };
  }

  if (step === "claim") {
    const circle = need(c);
    const can = ppl.Can.publicKey.toBase58();
    const m = circle.markets.find((x) => x.member === can)!;
    const s = await getState(0);
    const out: string[] = [];
    const insurers = circle.positions.filter((p) => p.market === m.pda && p.no > 0 && !p.claimed);
    for (const p of insurers) {
      const name = s.people[p.owner] as keyof typeof ppl;
      const kp = ppl[name];
      if (!kp) continue;
      sigs.push(await sendIxs([await ix.claim(kp, circle, can)], [kp]));
      out.push(`${name} +${Math.round((p.no / m.no) * (m.yes + m.no) * 100) / 100}`);
    }
    return { text: `Insurers paid from Can's ${m.yes + m.no} tUSDC pool: ${out.join(", ")} tUSDC.`, sigs };
  }

  if (step === "finish") {
    let circle = need(c);
    const s = await getState(0);
    const paid: string[] = [];
    while (circle.state === "active") {
      const live = circle;
      await Promise.all(
        live.markets
          .filter((m) => !m.defaulted && !m.paidRounds.includes(live.currentRound))
          .map(async (m) => {
            const kp = ppl[s.people[m.member] as keyof typeof ppl];
            sigs.push(await sendIxs([await ix.contribute(kp, live)], [kp]));
          })
      );
      const fresh = await getCircle(live.id);
      const r = recipientOf(fresh, fresh.currentRound)!;
      sigs.push(await sendIxs([await ix.payout(admin, fresh, r)], [admin]));
      paid.push(`${s.people[r]} ${fresh.pot}`);
      circle = await getCircle(live.id);
    }
    return { text: `Pots paid: ${paid.join(", ")} tUSDC. Can's round was skipped. Circle completed.`, sigs };
  }

  if (step === "badges") {
    const circle = need(c);
    const s = await getState(0);
    const honest = circle.markets.filter((m) => !m.defaulted && m.outcome === "open");
    const resolveIxs = await Promise.all(honest.map((m) => ix.resolve(admin, circle, m.member)));
    if (resolveIxs.length) sigs.push(await sendIxs(resolveIxs, [admin]));
    const fresh = await getCircle(circle.id);
    await Promise.all(
      fresh.positions
        .filter((p) => !p.claimed)
        .map(async (p) => {
          const m = fresh.markets.find((x) => x.pda === p.market)!;
          if (m.outcome === "open") return;
          const kp = ppl[s.people[p.owner] as keyof typeof ppl];
          if (!kp) return;
          sigs.push(await sendIxs([await ix.claim(kp, fresh, m.member)], [kp]));
        })
    );
    return { text: `${honest.map((m) => s.people[m.member]).join(", ")} settled YES and got back their stakes and vouches. Reputation updated: completed circles +1, Can's defaults +1.`, sigs };
  }
  throw new Error("Unknown step");
}
