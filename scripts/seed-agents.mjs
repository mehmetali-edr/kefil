// Creates the AI agent wallets (devnet) and tags every known wallet as
// human or agent in app/lib/chain-config.json. Funds agents with a little SOL
// (from the WSL CLI wallet) and tUSDC treasuries (minted by the admin).
// Run from the repo root:  node scripts/seed-agents.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as spl from "@solana/spl-token";
import web3 from "@solana/web3.js";

const { Connection, Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } = web3;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEYS = path.join(ROOT, ".keys");
const CFG_PATH = path.join(ROOT, "app/lib/chain-config.json");
const PAYER_PATH = process.env.PAYER || "\\\\wsl.localhost\\Ubuntu\\home\\mali\\.config\\solana\\id.json";
const envRpc = fs.readFileSync(path.join(ROOT, "app/.env.local"), "utf8").match(/^NEXT_PUBLIC_KEFIL_RPC=(.+)$/m)?.[1]?.trim();
const conn = new Connection(envRpc || "https://api.devnet.solana.com", "confirmed");
const load = (n) => {
  const p = path.join(KEYS, n + ".json");
  if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify([...Keypair.generate().secretKey]));
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
};
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(PAYER_PATH, "utf8"))));
const admin = load("admin");
const cfg = JSON.parse(fs.readFileSync(CFG_PATH, "utf8"));
const mint = new PublicKey(cfg.mint);

export const AGENTS = [
  { key: "computebot", name: "ComputeBot", role: "Buys GPU hours for an inference service", treasury: 600 },
  { key: "scraperbot", name: "ScraperBot", role: "Sells cleaned web data, prepays proxy credits", treasury: 500 },
  { key: "traderbot", name: "TraderBot", role: "Market-making bot; acts as the circle's risk desk", treasury: 900 },
  { key: "flakybot", name: "FlakyBot", role: "Ad-revenue bot whose income is drying up", treasury: 75 },
];

async function send(ixs, signers, label) {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = signers[0].publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  tx.sign(...signers);
  const sig = await conn.sendRawTransaction(tx.serialize());
  for (let i = 0; i < 80; i++) {
    const s = (await conn.getSignatureStatuses([sig])).value[0];
    if (s?.err) throw new Error(JSON.stringify(s.err));
    if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") break;
    await new Promise((r) => setTimeout(r, 600));
  }
  console.log("  ✓", label);
}

const fundIxs = [];
if ((await conn.getBalance(admin.publicKey)) < 0.6 * LAMPORTS_PER_SOL)
  fundIxs.push(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: admin.publicKey, lamports: 0.5 * LAMPORTS_PER_SOL }));
const mintIxs = [];
for (const a of AGENTS) {
  const kp = load(a.key);
  if ((await conn.getBalance(kp.publicKey)) < 0.03 * LAMPORTS_PER_SOL)
    fundIxs.push(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: kp.publicKey, lamports: 0.06 * LAMPORTS_PER_SOL }));
  const ata = spl.getAssociatedTokenAddressSync(mint, kp.publicKey);
  mintIxs.push(spl.createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, ata, kp.publicKey, mint));
  cfg.people[kp.publicKey.toBase58()] = a.name;
}
if (fundIxs.length) await send(fundIxs, [payer], "fund admin + agents (SOL)");
await send(mintIxs, [admin], "agent token accounts");

cfg.kinds = Object.fromEntries(Object.entries(cfg.people).map(([w, n]) => [w, AGENTS.some((a) => a.name === n) ? "agent" : "human"]));
cfg.agents = Object.fromEntries(AGENTS.map((a) => [load(a.key).publicKey.toBase58(), { name: a.name, role: a.role, key: a.key, treasury: a.treasury }]));
fs.writeFileSync(CFG_PATH, JSON.stringify(cfg, null, 2));
console.log("payer left", (await conn.getBalance(payer.publicKey)) / LAMPORTS_PER_SOL, "SOL");
