// Trust over time, rebuilt from on-chain events: reads every transaction that
// touched a circle, decodes the Kefil instructions and replays them. The
// plotted value is each market's price of YES: the YES share while open,
// 0% once the member defaults (market settles NO), 100% on a YES settlement.
import "server-only";
import { PROGRAM_ID, fromUnits, type CircleView } from "./chain";
import { conn, programAs } from "./server";
import { Keypair, PublicKey } from "@solana/web3.js";

export type TrustPoint = { t: number; round: number; label: string; kind: string; values: Record<string, number> };
export type TrustSeries = { circle: number; members: string[]; points: TrustPoint[]; rounds: { round: number; index: number }[] };

const cache = new Map<string, { key: string; series: TrustSeries }>();
let coder: { instruction: { decode(data: Buffer): { name: string; data: Record<string, unknown> } | null } } | null = null;

export async function trustSeries(c: CircleView, names: Record<string, string>): Promise<TrustSeries> {
  const key = JSON.stringify([c.state, c.currentRound, c.markets.map((m) => [m.yes, m.no, m.outcome, m.paidRounds.length])]);
  const hit = cache.get(c.pda);
  if (hit && hit.key === key) return hit.series;

  if (!coder) coder = programAs(Keypair.generate()).coder;
  const sigs = (await conn.getSignaturesForAddress(new PublicKey(c.pda), { limit: 1000 })).filter((s) => !s.err).reverse();
  const txs: Awaited<ReturnType<typeof conn.getTransactions>> = [];
  for (let i = 0; i < sigs.length; i += 50) {
    txs.push(...(await conn.getTransactions(sigs.slice(i, i + 50).map((s) => s.signature), { maxSupportedTransactionVersion: 0, commitment: "confirmed" })));
  }
  const marketToMember = new Map(c.markets.map((m) => [m.pda, m.member]));
  const st = new Map<string, { yes: number; no: number; out: "open" | "yes" | "no" }>();
  const members: string[] = [];
  const points: TrustPoint[] = [];
  const rounds: { round: number; index: number }[] = [];
  let round = -1;
  const nm = (w: string) => names[w] ?? w.slice(0, 4);
  const price = (w: string) => {
    const s = st.get(w)!;
    if (s.out === "no") return 0;
    if (s.out === "yes") return 100;
    return s.yes + s.no > 0 ? Math.round((s.yes / (s.yes + s.no)) * 1000) / 10 : 0;
  };
  const push = (t: number, label: string, kind: string) =>
    points.push({ t, round, label, kind, values: Object.fromEntries(members.map((w) => [w, price(w)])) });

  for (const tx of txs) {
    if (!tx || tx.meta?.err) continue;
    const msg = tx.transaction.message;
    const keys = msg.staticAccountKeys.map((k) => k.toBase58());
    const t = tx.blockTime ?? 0;
    for (const ix of msg.compiledInstructions) {
      if (keys[ix.programIdIndex] !== PROGRAM_ID.toBase58()) continue;
      const dec = coder!.instruction.decode(Buffer.from(ix.data));
      if (!dec) continue;
      const acc = (i: number) => keys[ix.accountKeyIndexes[i]];
      const amount = (v: unknown) => fromUnits(v as { toString(): string });
      switch (dec.name) {
        case "join": {
          const w = acc(0);
          members.push(w);
          st.set(w, { yes: amount(dec.data.stake), no: 0, out: "open" });
          push(t, `${nm(w)} joins (stake ${amount(dec.data.stake)})`, "join");
          break;
        }
        case "vouch":
        case "insure": {
          const w = marketToMember.get(acc(2));
          const trader = acc(0);
          if (!w || !st.has(w)) break;
          const a = amount(dec.data.amount);
          if (dec.name === "vouch") st.get(w)!.yes += a;
          else st.get(w)!.no += a;
          push(t, `${nm(trader)} ${dec.name === "vouch" ? "vouches" : "insures against"} ${nm(w)} (${a})`, dec.name);
          break;
        }
        case "startCircle":
        case "start_circle":
          round = 0;
          rounds.push({ round: 0, index: points.length });
          push(t, "Order locked, round 1 starts", "start");
          break;
        case "markDefault":
        case "mark_default": {
          const w = marketToMember.get(acc(2));
          if (!w || !st.has(w)) break;
          st.get(w)!.out = "no";
          push(t, `${nm(w)} missed round ${round + 1}: default, market settles NO`, "default");
          break;
        }
        case "payout":
          push(t, `Round ${round + 1} pot paid out`, "payout");
          round += 1;
          if (round < c.members.length) rounds.push({ round, index: points.length });
          break;
        case "resolveMarket":
        case "resolve_market": {
          const w = marketToMember.get(acc(2));
          if (!w || !st.has(w) || st.get(w)!.out === "no") break;
          st.get(w)!.out = "yes";
          push(t, `${nm(w)} completed: market settles YES`, "resolve");
          break;
        }
      }
    }
  }
  const series = { circle: c.id, members, points, rounds };
  cache.set(c.pda, { key, series });
  return series;
}

