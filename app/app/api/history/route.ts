import { trustSeries } from "@/lib/history";
import { getState } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("circle"));
  try {
    const s = await getState();
    const c = s.circles.find((x) => x.id === id);
    if (!c) return Response.json({ error: "Circle not found" }, { status: 404 });
    return Response.json(await trustSeries(c, s.people));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
}
