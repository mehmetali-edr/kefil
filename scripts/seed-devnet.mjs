// Seeds Kefil on devnet: tUSDC mint, demo keys (admin + 5 people), balances,
// and one long-running showcase circle. Safe to re-run (skips what exists).
//
// Run from the repo root on Windows:  node scripts/seed-devnet.mjs
// Payer: the WSL Solana CLI wallet (read at runtime, never copied).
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
const RPC = process.env.KEFIL_RPC || envRpc || "https://api.devnet.solana.com";
const PAYER_PATH = process.env.PAYER || "\\\\wsl.localhost\\Ubuntu\\home\\mali\\.config\\solana\\id.json";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(KEYS, { recursive: true });
function key(name) {
  const p = path.join(KEYS, name + ".json");
  if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify([...Keypair.generate().secretKey]));
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

const conn = new Connection(RPC, "confirmed");
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(PAYER_PATH, "utf8"))));
const admin = key("admin");
const NAMES = ["Ali", "Ayşe", "Can", "Deniz", "Ece"];
const people = NAMES.map((n) => key(n.toLowerCase().replace("ş", "s")));

const program = new Program(IDL, new AnchorProvider(conn, new Wallet(admin), { commitment: "confirmed" }));
const U = (x) => new BN(Math.round(x * 1e6));

async function send(tx, signers, label) {
  for (let attempt = 1; ; attempt++) {
    try {
      tx.feePayer = signers[0].publicKey;
      tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
      tx.signatures = [];
      tx.sign(...signers);
      const sig = await conn.sendRawTransaction(tx.serialize());
      for (let i = 0; i < 80; i++) {
        const s = (await conn.getSignatureStatuses([sig])).value[0];
        if (s?.err) throw new Error("custom program error " + JSON.stringify(s.err));
        if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") break;
        await sleep(700);
      }
      console.log("  ✓", label, sig.slice(0, 12));
      return sig;
    } catch (e) {
      const msg = String(e?.message || e);
      if (attempt >= 5 || /custom program error|already in use/.test(msg)) throw e;
      console.log("  … retry", label, msg.slice(0, 80));
      await sleep(1500 * attempt);
    }
  }
}

async function fund(kp, sol) {
  const bal = await conn.getBalance(kp.publicKey);
  if (bal >= sol * LAMPORTS_PER_SOL * 0.6) return;
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: kp.publicKey, lamports: Math.round(sol * LAMPORTS_PER_SOL) - bal })
  );
  await send(tx, [payer], "fund " + kp.publicKey.toBase58().slice(0, 6));
}

const pda = (seeds) => PublicKey.findProgramAddressSync(seeds, program.programId)[0];
const circlePda = (id) => pda([Buffer.from("circle"), new BN(id).toArrayLike(Buffer, "le", 8)]);
const vaultPda = (c) => pda([Buffer.from("vault"), c.toBuffer()]);
const marketPda = (c, m) => pda([Buffer.from("market"), c.toBuffer(), m.toBuffer()]);

// --------------------------------------------------------------- run
console.log("payer", payer.publicKey.toBase58(), (await conn.getBalance(payer.publicKey)) / LAMPORTS_PER_SOL, "SOL");
const existing = fs.existsSync(CFG_PATH) ? JSON.parse(fs.readFileSync(CFG_PATH, "utf8")) : {};

await fund(admin, 0.8);
for (const p of people) await fund(p, 0.12);

let mint = existing.mint && existing.programId === IDL.address ? new PublicKey(existing.mint) : null;
if (!mint) {
  mint = await spl.createMint(conn, admin, admin.publicKey, null, 6);
  console.log("  ✓ mint", mint.toBase58());
}
const cfg = {
  cluster: "devnet",
  rpc: "https://api.devnet.solana.com", // public default; private RPC goes in app/.env.local
  programId: IDL.address,
  mint: mint.toBase58(),
  token: "tUSDC",
  admin: admin.publicKey.toBase58(),
  people: Object.fromEntries(people.map((p, i) => [p.publicKey.toBase58(), NAMES[i]])),
};
fs.writeFileSync(CFG_PATH, JSON.stringify(cfg, null, 2));

const atas = [];
for (const p of people) {
  const a = (await spl.getOrCreateAssociatedTokenAccount(conn, admin, mint, p.publicKey)).address;
  atas.push(a);
  const bal = Number((await spl.getAccount(conn, a)).amount) / 1e6;
  if (bal < 1500) await send(new Transaction().add(spl.createMintToInstruction(mint, a, admin.publicKey, (5000 - bal) * 1e6)), [admin], "mint to " + NAMES[people.indexOf(p)]);
}

// Showcase circle: weekly rounds, round 1 already paid out.
const ID = 1;
const circle = circlePda(ID);
const vault = vaultPda(circle);
if (!(await conn.getAccountInfo(circle))) {
  const tx = await program.methods
    .createCircle(new BN(ID), U(100), 5, new BN(7 * 86400), new BN(86400), U(20), "Friday Gold Circle")
    .accounts({ admin: admin.publicKey, mint, tokenProgram: spl.TOKEN_PROGRAM_ID })
    .transaction();
  await send(tx, [admin], "create showcase circle");
}
let c = await program.account.circle.fetch(circle);
const stakes = [40, 30, 20, 25, 20];
for (let i = c.members.length; i < people.length; i++) {
  const p = people[i];
  const tx = await program.methods
    .join(U(stakes[i]))
    .accounts({ member: p.publicKey, circle, mint, vault, memberToken: atas[i], tokenProgram: spl.TOKEN_PROGRAM_ID })
    .transaction();
  await send(tx, [p], "join " + NAMES[i]);
}
c = await program.account.circle.fetch(circle);
if (c.state === 0) {
  const trades = [
    [1, 0, 30, true],
    [0, 1, 20, true],
    [4, 3, 15, true],
    [3, 4, 10, true],
    [4, 2, 25, false],
    [3, 2, 10, false],
  ];
  for (const [t, m, amt, yes] of trades) {
    const mm = program.methods;
    const tx = await (yes ? mm.vouch(U(amt)) : mm.insure(U(amt)))
      .accounts({ trader: people[t].publicKey, circle, market: marketPda(circle, people[m].publicKey), mint, vault, traderToken: atas[t], tokenProgram: spl.TOKEN_PROGRAM_ID })
      .transaction();
    await send(tx, [people[t]], `${NAMES[t]} ${yes ? "vouches for" : "insures against"} ${NAMES[m]} ${amt}`);
  }
  const tx = await program.methods
    .startCircle()
    .accounts({ admin: admin.publicKey, circle })
    .remainingAccounts(people.map((p) => ({ pubkey: marketPda(circle, p.publicKey), isSigner: false, isWritable: false })))
    .transaction();
  await send(tx, [admin], "start");
  c = await program.account.circle.fetch(circle);
}
if (c.state === 1 && c.currentRound === 0) {
  for (let i = 0; i < people.length; i++) {
    const m = await program.account.market.fetch(marketPda(circle, people[i].publicKey));
    if (m.paidMask & 1) continue;
    const tx = await program.methods
      .contribute()
      .accounts({ member: people[i].publicKey, circle, market: marketPda(circle, people[i].publicKey), mint, vault, memberToken: atas[i], tokenProgram: spl.TOKEN_PROGRAM_ID })
      .transaction();
    await send(tx, [people[i]], "contribute " + NAMES[i]);
  }
  const r = c.order[0];
  const tx = await program.methods
    .payout()
    .accounts({ caller: admin.publicKey, circle, mint, vault, recipientToken: atas[r], tokenProgram: spl.TOKEN_PROGRAM_ID })
    .remainingAccounts(people.map((p) => ({ pubkey: marketPda(circle, p.publicKey), isSigner: false, isWritable: true })))
    .transaction();
  await send(tx, [admin], "payout round 1 to " + NAMES[r]);
}
// Round 2: Ali, Ayşe and Deniz already paid this week.
c = await program.account.circle.fetch(circle);
if (c.state === 1 && c.currentRound === 1) {
  for (const i of [0, 1, 3]) {
    const m = await program.account.market.fetch(marketPda(circle, people[i].publicKey));
    if (m.paidMask & 2) continue;
    const tx = await program.methods
      .contribute()
      .accounts({ member: people[i].publicKey, circle, market: marketPda(circle, people[i].publicKey), mint, vault, memberToken: atas[i], tokenProgram: spl.TOKEN_PROGRAM_ID })
      .transaction();
    await send(tx, [people[i]], "round 2 contribute " + NAMES[i]);
  }
}
console.log("done. payer left:", (await conn.getBalance(payer.publicKey)) / LAMPORTS_PER_SOL, "SOL");
