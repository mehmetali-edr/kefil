import { after } from "next/server";
import { getState } from "@/lib/server";
import { sweepAutopay } from "@/lib/autopay";
import { scan, telegramOn } from "@/lib/notify";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getState();
    // The auto-pay agent pays what auto-pay members owe (after the response, best effort).
    after(() => sweepAutopay(state).catch(() => []));
    const notes = await scan(state);
    return Response.json({ notes: notes.slice(-40).reverse(), telegram: telegramOn() });
  } catch (e) {
    return Response.json({ notes: [], telegram: telegramOn(), error: String(e) }, { status: 200 });
  }
}
