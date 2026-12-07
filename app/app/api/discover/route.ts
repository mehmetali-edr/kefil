import { rankWallets, recommendFor } from "@/lib/discover";
import { getState } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("circle");
  try {
    const s = await getState();
    const ranking = rankWallets(s);
    const c = id ? s.circles.find((x) => x.id === Number(id)) : undefined;
    return Response.json({ ranking, recommended: c && c.state === "open" ? recommendFor(s, c) : [] });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
}
