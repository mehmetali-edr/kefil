import { agentReport } from "@/lib/agents";
import { getState } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = Number(url.searchParams.get("circle"));
  const llm = url.searchParams.get("llm") !== "0";
  try {
    const s = await getState();
    const c = s.circles.find((x) => x.id === id);
    if (!c) return Response.json({ error: "Circle not found" }, { status: 404 });
    return Response.json(await agentReport(s, c, llm));
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
}
