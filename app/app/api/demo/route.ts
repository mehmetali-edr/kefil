import { STEPS, adoptDemo, readDemo, resetDemo, runNext } from "@/lib/demo";
import { programError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

let running = false;

export async function GET() {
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
    console.error("[demo]", e);
    return Response.json({ error: programError(e) }, { status: 500 });
  } finally {
    running = false;
  }
}
