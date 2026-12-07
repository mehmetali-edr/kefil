// Lets visitors without a wallet act as one of the demo personas.
import { ALL_PERSONAS, adminKey, getCircle, getState, ix, personKey, sendIxs } from "@/lib/server";
import { recipientOf, requiredStake } from "@/lib/chain";
import { programError } from "@/lib/errors";
import { recover } from "@/lib/recovery";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const { as, action, circle: id, member, amount } = b as { as: string; action: string; circle: number; member?: string; amount?: number };
  if (!ALL_PERSONAS.includes(as)) return Response.json({ error: "Unknown persona" }, { status: 400 });
  try {
    const kp = personKey(as);
    const c = await getCircle(Number(id));
    let sig: string;
    if (action === "vouch" || action === "insure") {
      const amt = Number(amount);
      if (!member || !(amt > 0) || amt > 200) throw new Error("Amount must be between 1 and 200 tUSDC.");
      sig = await sendIxs([await ix.trade(kp, c, member, amt, action === "vouch")], [kp]);
    } else if (action === "join") {
      // Accepting an invite: join with the self-stake this wallet's reputation requires.
      const s = await getState(0);
      const rep = s.reputations.find((r) => r.wallet === kp.publicKey.toBase58());
      sig = await sendIxs([await ix.join(kp, c, requiredStake(c.minStake, rep))], [kp]);
    } else if (action === "start") {
      const admin = adminKey();
      sig = await sendIxs([await ix.start(admin, c)], [admin]);
    } else if (action === "contribute") {
      sig = await sendIxs([await ix.contribute(kp, c)], [kp]);
    } else if (action === "recover") {
      sig = (await recover(kp, c, (await getState(0)).chainTime)).sig;
    } else if (action === "markDefault") {
      if (!member) throw new Error("Pick a member");
      sig = await sendIxs([await ix.markDefault(kp, c, member), await ix.resolve(kp, c, member)], [kp]);
    } else if (action === "payout") {
      const admin = adminKey();
      sig = await sendIxs([await ix.payout(admin, c, recipientOf(c, c.currentRound))], [admin]);
    } else if (action === "claim") {
      if (!member) throw new Error("Pick a market");
      sig = await sendIxs([await ix.claim(kp, c, member)], [kp]);
    } else throw new Error("Unknown action");
    return Response.json({ sig });
  } catch (e) {
    return Response.json({ error: programError(e) }, { status: 400 });
  }
}
