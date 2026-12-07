import { getState } from "@/lib/server";
import { passportFor } from "@/lib/passport";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) return Response.json({ error: "Invalid wallet" }, { status: 400 });
  return Response.json(passportFor(await getState(), wallet));
}
