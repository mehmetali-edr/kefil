import { agentWallets, AGENT_STEPS as STEPS, adoptRun as adoptDemo, readRun as readDemo, resetRun as resetDemo, runAgentNext as runNext } from "@/lib/agentCircle";
import { programError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

let running = false;

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("wallets")) return Response.json(await agentWallets().catch(() => null));
  return Response.json({ steps: STEPS, demo: readDemo(), running });
}

export async function POST(req: Request) {
  const { action, demo: known } = await req.json().catch(() => ({ action: "next" }));
  if (action === "reset") {
    if (running) return Response.json({ error: "A step is still running." }, { status: 409 });
    resetDemo();
    return Response.json({ steps: STEPS, demo: readDemo(), running });
  }
  if (running) return Response.json({ error: "A step is already running." }, { status: 409 });
  adoptDemo(known);
  running = true;
  try {
    const demo = await runNext();
    return Response.json({ steps: STEPS, demo, running: false });
  } catch (e) {
    console.error("[agent-circle]", e);
    return Response.json({ error: programError(e) }, { status: 500 });
  } finally {
    running = false;
  }
}
