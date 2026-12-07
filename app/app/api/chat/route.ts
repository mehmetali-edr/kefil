import { ALL_PERSONAS, conn, getState, personKey, sendTx } from "@/lib/server";
import { chatOf, chatTx, clearChat, hostsOf } from "@/lib/chat";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const s = await getState();
  const c = s.circles.find((x) => x.id === Number(q.get("circle")));
  if (!c) return Response.json({ error: "Circle not found" }, { status: 404 });
  try {
    return Response.json({ messages: await chatOf(conn, s, c, q.has("fresh")), hosts: hostsOf(s, c) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}

// Demo personas can post (visitors without a wallet), only in circles they are members of.
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const text = String(b.text ?? "").trim().slice(0, 280);
  if (!ALL_PERSONAS.includes(b.as) || !text) return Response.json({ error: "Pick a persona and write a message" }, { status: 400 });
  const s = await getState();
  const c = s.circles.find((x) => x.id === Number(b.circle));
  if (!c) return Response.json({ error: "Circle not found" }, { status: 404 });
  const kp = personKey(b.as);
  const w = kp.publicKey.toBase58();
  if (!c.members.includes(w)) return Response.json({ error: `${b.as} is not a member of this gün` }, { status: 400 });
  const announce = !!b.announce && hostsOf(s, c).includes(w);
  const sig = await sendTx(chatTx(kp, c, text, announce), [kp]);
  clearChat(c.id);
  return Response.json({ ok: true, sig });
}
