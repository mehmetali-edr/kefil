// Gives the discovery page real history: four extra wallets (Selin, Mert,
// Zeynep, Burak) play two short circles on devnet, Burak defaults in one,
// and one circle is left open so it can receive recommendations.
// Run after seed-devnet.mjs, from the repo root:  node scripts/seed-reputation.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import anchorPkg from "@anchor-lang/core";
import * as spl from "@solana/spl-token";
import web3 from "@solana/web3.js";

const { AnchorProvider, Program, BN, Wallet } = anchorPkg;
const { Connection, Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } = web3;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEYS = path.join(ROOT, ".keys");
const CFG_PATH = path.join(ROOT, "app/lib/chain-config.json");
const IDL = JSON.parse(fs.readFileSync(path.join(ROOT, "target/idl/kefil.json"), "utf8"));
const envRpc = (() => {
  try {
    return fs.readFileSync(path.join(ROOT, "app/.env.local"), "utf8").match(/^NEXT_PUBLIC_KEFIL_RPC=(.+)$/m)?.[1]?.trim();
  } catch {
    return undefined;
  }
})();
const conn = new Connection(process.env.KEFIL_RPC || envRpc || "https://api.devnet.solana.com", "confirmed");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keyOf = (name) => {
  const p = path.join(KEYS, name.toLowerCase().replace("ş", "s") + ".json");
  if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify([...Keypair.generate().secretKey]));
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
};

const cfg = JSON.parse(fs.readFileSync(CFG_PATH, "utf8"));
const mint = new PublicKey(cfg.mint);
const admin = keyOf("admin");
const program = new Program(IDL, new AnchorProvider(conn, new Wallet(admin), { commitment: "confirmed" }));
const U = (x) => new BN(Math.round(x * 1e6));
const P = Object.fromEntries(["Ali", "Ayşe", "Can", "Deniz", "Ece", "Selin", "Mert", "Zeynep", "Burak"].map((n) => [n, keyOf(n)]));
const ata = (kp) => spl.getAssociatedTokenAddressSync(mint, kp.publicKey);

async function send(ixs, signers, label) {
  for (let attempt = 1; ; attempt++) {
    try {
      const tx = new Transaction().add(...ixs);
      tx.feePayer = signers[0].publicKey;
      tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
      tx.sign(...signers);
      const sig = await conn.sendRawTransaction(tx.serialize());
      for (let i = 0; i < 80; i++) {
        const s = (await conn.getSignatureStatuses([sig])).value[0];
        if (s?.err) throw new Error("custom program error " + JSON.stringify(s.err));
        if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") break;
        await sleep(600);
      }
      console.log("  ✓", label);
      return sig;
    } catch (e) {
      const msg = String(e?.message || e);
      if (attempt >= 4 || /custom program error/.test(msg)) throw e;
      await sleep(1200 * attempt);
    }
  }
}

const pda = (seeds) => PublicKey.findProgramAddressSync(seeds, program.programId)[0];
const circlePda = (id) => pda([Buffer.from("circle"), new BN(id).toArrayLike(Buffer, "le", 8)]);
const vaultPda = (c) => pda([Buffer.from("vault"), c.toBuffer()]);
const marketPda = (c, m) => pda([Buffer.from("market"), c.toBuffer(), m.toBuffer()]);
const positionPda = (m, o) => pda([Buffer.from("position"), m.toBuffer(), o.toBuffer()]);
const repPda = (w) => pda([Buffer.from("reputation"), w.toBuffer()]);

async function required(kp, min) {
  try {
    const r = await program.account.reputation.fetch(repPda(kp.publicKey));
    if (r.defaults > 0) return min * 2;
    return min / 2 ** Math.min(r.circlesCompleted, 2);
  } catch {
    return min;
  }
}

// ---------------------------------------------------------------- wallets
const extras = ["Selin", "Mert", "Zeynep", "Burak"];
const fundTx = new Transaction();
for (const n of extras) {
  const kp = P[n];
  if ((await conn.getBalance(kp.publicKey)) < 0.05 * LAMPORTS_PER_SOL)
    fundTx.add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: kp.publicKey, lamports: 0.1 * LAMPORTS_PER_SOL }));
  fundTx.add(spl.createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, ata(kp), kp.publicKey, mint));
  let bal = 0;
  try {
    bal = Number((await spl.getAccount(conn, ata(kp))).amount) / 1e6;
  } catch {}
  if (bal < 1000) fundTx.add(spl.createMintToInstruction(mint, ata(kp), admin.publicKey, (2000 - bal) * 1e6));
}
if (fundTx.instructions.length) await send(fundTx.instructions, [admin], "fund extra wallets");
cfg.people = { ...cfg.people, ...Object.fromEntries(extras.map((n) => [P[n].publicKey.toBase58(), n])) };
fs.writeFileSync(CFG_PATH, JSON.stringify(cfg, null, 2));

// ---------------------------------------------------------------- circles
async function playCircle({ id, name, members, roundSecs, graceSecs, trades = [], skip = [], stopAfterJoin = false, max }) {
  const circle = circlePda(id);
  const vault = vaultPda(circle);
  console.log(`circle ${id} · ${name}`);
  if (!(await conn.getAccountInfo(circle))) {
    const ix = await program.methods
      .createCircle(new BN(id), U(100), max ?? members.length, new BN(roundSecs), new BN(graceSecs), U(20), name)
      .accounts({ admin: admin.publicKey, mint, tokenProgram: spl.TOKEN_PROGRAM_ID })
      .instruction();
    await send([ix], [admin], "create");
  }
  let c = await program.account.circle.fetch(circle);
  if (c.state !== 0 && !stopAfterJoin) {
    console.log("  already started, skipping");
    return;
  }
  for (const [n, extra] of members) {
    if (c.members.some((m) => m.equals(P[n].publicKey))) continue;
    const stake = Math.max(await required(P[n], 20), extra ?? 0);
    const ix = await program.methods
      .join(U(stake))
      .accounts({ member: P[n].publicKey, circle, mint, vault, memberToken: ata(P[n]), tokenProgram: spl.TOKEN_PROGRAM_ID })
      .instruction();
    await send([ix], [P[n]], `join ${n} (stake ${stake})`);
  }
  for (const [t, m, amt, yes] of trades) {
    const mm = program.methods;
    const ix = await (yes ? mm.vouch(U(amt)) : mm.insure(U(amt)))
      .accounts({ trader: P[t].publicKey, circle, market: marketPda(circle, P[m].publicKey), mint, vault, traderToken: ata(P[t]), tokenProgram: spl.TOKEN_PROGRAM_ID })
      .instruction();
    await send([ix], [P[t]], `${t} ${yes ? "vouches" : "insures"} ${m} ${amt}`);
  }
  if (stopAfterJoin) return;
  c = await program.account.circle.fetch(circle);
  const rem = (w) => c.members.map((m) => ({ pubkey: marketPda(circle, m), isSigner: false, isWritable: w }));
  await send([await program.methods.startCircle().accounts({ admin: admin.publicKey, circle }).remainingAccounts(rem(false)).instruction()], [admin], "start");
  c = await program.account.circle.fetch(circle);
  const byKey = (k) => Object.keys(P).find((n) => P[n].publicKey.equals(k));
  while (c.state === 1) {
    const round = c.currentRound;
    const payers = [];
    for (const m of c.members) {
      const n = byKey(m);
      const mk = await program.account.market.fetch(marketPda(circle, m));
      if (mk.defaulted || mk.paidMask & (1 << round)) continue;
      if (skip.some(([sn, sr]) => sn === n && sr === round)) continue;
      payers.push(n);
    }
    await Promise.all(
      payers.map(async (n) => {
        const ix = await program.methods
          .contribute()
          .accounts({ member: P[n].publicKey, circle, market: marketPda(circle, P[n].publicKey), mint, vault, memberToken: ata(P[n]), tokenProgram: spl.TOKEN_PROGRAM_ID })
          .instruction();
        await send([ix], [P[n]], `round ${round + 1}: ${n} pays`);
      })
    );
    for (const [sn, sr] of skip) {
      if (sr !== round) continue;
      console.log(`  … waiting for ${sn}'s deadline + grace`);
      await sleep((roundSecs + graceSecs + 4) * 1000);
      for (let i = 0; i < 6; i++) {
        try {
          const mk = marketPda(circle, P[sn].publicKey);
          await send(
            [
              await program.methods.markDefault().accounts({ caller: admin.publicKey, circle, market: mk }).instruction(),
              await program.methods.resolveMarket().accounts({ caller: admin.publicKey, circle, market: mk, reputation: repPda(P[sn].publicKey) }).instruction(),
            ],
            [admin],
            `${sn} defaults`
          );
          break;
        } catch (e) {
          if (!/6013|0x177d/.test(String(e)) || i === 5) throw e;
          await sleep(3000);
        }
      }
    }
    c = await program.account.circle.fetch(circle);
    const recip = c.members[c.order[c.currentRound]];
    await send(
      [await program.methods.payout().accounts({ caller: admin.publicKey, circle, mint, vault, recipientToken: spl.getAssociatedTokenAddressSync(mint, recip), tokenProgram: spl.TOKEN_PROGRAM_ID }).remainingAccounts(rem(true)).instruction()],
      [admin],
      `payout round ${c.currentRound + 1} to ${byKey(recip)}`
    );
    c = await program.account.circle.fetch(circle);
  }
  for (const m of c.members) {
    const mk = marketPda(circle, m);
    const st = await program.account.market.fetch(mk);
    if (st.outcome === 0)
      await send([await program.methods.resolveMarket().accounts({ caller: admin.publicKey, circle, market: mk, reputation: repPda(m) }).instruction()], [admin], `resolve ${byKey(m)} YES`);
  }
  const positions = (await program.account.position.all()).filter((p) => c.members.some((m) => marketPda(circle, m).equals(p.account.market)) && !p.account.claimed);
  for (const p of positions) {
    const n = byKey(p.account.owner);
    const st = await program.account.market.fetch(p.account.market);
    await send(
      [await program.methods.claim().accounts({ owner: P[n].publicKey, circle, market: p.account.market, position: positionPda(p.account.market, P[n].publicKey), mint, vault, ownerToken: ata(P[n]), tokenProgram: spl.TOKEN_PROGRAM_ID }).instruction()],
      [P[n]],
      `claim ${n} on ${byKey(st.member)}`
    );
  }
}

await playCircle({
  id: 2,
  name: "Kadıköy Neighbours",
  members: [["Selin", 40], ["Mert"], ["Zeynep", 30], ["Ece"]],
  roundSecs: 60,
  graceSecs: 10,
  trades: [["Mert", "Selin", 25, true], ["Zeynep", "Mert", 15, true], ["Selin", "Zeynep", 20, true]],
});
await playCircle({
  id: 3,
  name: "Office Lunch Circle",
  members: [["Selin"], ["Zeynep"], ["Burak"], ["Deniz"]],
  roundSecs: 20,
  graceSecs: 5,
  trades: [["Zeynep", "Selin", 30, true], ["Selin", "Burak", 20, false], ["Deniz", "Burak", 10, false]],
  skip: [["Burak", 1]],
});
await playCircle({
  id: 4,
  name: "Sunday Brunch Circle",
  members: [["Ali"], ["Selin"]],
  roundSecs: 7 * 86400,
  graceSecs: 86400,
  max: 6,
  trades: [["Selin", "Ali", 20, true]],
  stopAfterJoin: true,
});
console.log("done");
