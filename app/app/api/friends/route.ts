import { PublicKey } from "@solana/web3.js";
import { ALL_PERSONAS, conn, getState, personKey, sendTx } from "@/lib/server";
import { clearScans, friendsOf, mutualTx, requestTx, scanWallet } from "@/lib/friends";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const wallet = q.get("wallet") ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) return Response.json({ error: "Invalid wallet" }, { status: 400 });
  try {
    return Response.json(await friendsOf(conn, await getState(), wallet, q.has("fresh")));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

// Seed the demo personas' friendships (idempotent: skips pairs already linked).
const MUTUAL: [string, string][] = [
  ["Ali", "Ayşe"], ["Ali", "Can"], ["Ali", "Deniz"], ["Ali", "Ece"], ["Ayşe", "Can"], ["Ayşe", "Deniz"], ["Ayşe", "Ece"], ["Can", "Deniz"], ["Can", "Ece"], ["Deniz", "Ece"],
  ["Selin", "Ali"], ["Selin", "Ayşe"], ["Mert", "Can"], ["Zeynep", "Ece"], ["Burak", "Deniz"], ["Mert", "Zeynep"],
];
const PENDING: [string, string][] = [["Burak", "Ali"], ["Zeynep", "Ayşe"]];

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (body.action === "persona-accept") {
    // Demo personas accept friend requests sent to them (after checking the signed request on chain).
    const from = String(body.from ?? "");
    const persona = ALL_PERSONAS.find((p) => personKey(p).publicKey.toBase58() === body.to);
    if (!persona || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(from)) return Response.json({ ok: false });
    const kp = personKey(persona);
    const scan = await scanWallet(conn, from, 0);
    const to = kp.publicKey.toBase58();
    if (!scan.edges.some((e) => e.f === from && e.t === to)) return Response.json({ ok: false, error: "No request found" }, { status: 400 });
    if (scan.edges.some((e) => e.f === to && e.t === from)) return Response.json({ ok: true, already: true });
    const sig = await sendTx(requestTx(kp, new PublicKey(from)), [kp]);
    clearScans();
    return Response.json({ ok: true, persona, sig });
  }
  if (body.action !== "seed") return Response.json({ error: "Unknown action" }, { status: 400 });
  const done: string[] = [];
  for (const [a, b] of [...MUTUAL, ...PENDING]) {
    const ka = personKey(a);
    const kb = personKey(b);
    const scan = await scanWallet(conn, ka.publicKey.toBase58(), 0);
    const has = (f: string, t: string) => scan.edges.some((e) => e.f === f && e.t === t);
    const A = ka.publicKey.toBase58();
    const B = kb.publicKey.toBase58();
    const mutual = MUTUAL.some((p) => p[0] === a && p[1] === b);
    if (mutual ? has(A, B) && has(B, A) : has(A, B)) continue;
    await sendTx(mutual ? mutualTx(ka, kb) : requestTx(ka, kb.publicKey), mutual ? [ka, kb] : [ka]);
    done.push(`${a}${mutual ? "↔" : "→"}${b}`);
  }
  clearScans();
  return Response.json({ ok: true, done });
}
