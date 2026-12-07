import { getState } from "@/lib/server";
import { scan, telegramOn } from "@/lib/notify";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const notes = await scan(await getState());
    return Response.json({ notes: notes.slice(-40).reverse(), telegram: telegramOn() });
  } catch (e) {
    return Response.json({ notes: [], telegram: telegramOn(), error: String(e) }, { status: 200 });
  }
}
