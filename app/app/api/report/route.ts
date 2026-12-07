import { getState } from "@/lib/server";
import { buildReport } from "@/lib/report";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const s = await getState();
  const c = s.circles.find((x) => x.id === Number(new URL(req.url).searchParams.get("id")));
  if (!c) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(buildReport(s, c));
}
