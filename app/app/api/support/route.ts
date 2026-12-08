import { getState } from "@/lib/server";
import { answer, saveTicket, type Msg } from "@/lib/support";

export const dynamic = "force-dynamic";
const okWallet = (w: unknown): w is string => typeof w === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w);
const clean = (m: unknown): Msg[] =>
  (Array.isArray(m) ? m : [])
    .filter((x) => x && (x.role === "user" || x.role === "bot") && typeof x.text === "string")
    .slice(-12)
    .map((x) => ({ role: x.role, text: String(x.text).slice(0, 1200) }));

// POST {messages, wallet?, circle?} → {reply, handoff, source}
// POST {ticket: {contact, text}, messages, wallet?, circle?, page?} → {ticket: {id}}
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const wallet = okWallet(b.wallet) ? b.wallet : undefined;
  const circle = Number(b.circle) || undefined;
  try {
    const s = await getState();
    if (b.ticket) {
      const text = String(b.ticket.text ?? "").slice(0, 2000).trim();
      if (!text) return Response.json({ error: "Write a line about the problem." }, { status: 400 });
      const t = await saveTicket(s, { wallet, contact: String(b.ticket.contact ?? "").slice(0, 120), text, page: String(b.page ?? "").slice(0, 120), transcript: clean(b.messages) }, circle);
      return Response.json({ ticket: { id: t.id } });
    }
    const msgs = clean(b.messages);
    if (!msgs.length) return Response.json({ error: "Empty message" }, { status: 400 });
    return Response.json(await answer(s, msgs, wallet, circle));
  } catch (e) {
    console.error("[support]", e);
    return Response.json({ reply: "I can't reach the chain right now. Try again in a moment, or press “Talk to a human”.", handoff: true, source: "rules" });
  }
}
