// Link preview for a personal friend link.
import { ImageResponse } from "next/og";
import { getState } from "@/lib/server";
import { rankWallets } from "@/lib/discover";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  const s = await getState();
  const name = s.people[wallet] ?? wallet.slice(0, 4) + "…" + wallet.slice(-4);
  const r = rankWallets(s).find((x) => x.wallet === wallet);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 72, background: "radial-gradient(circle at 75% 120%, #6a2a14 0%, #1d0f0c 55%, #0e0807 100%)", color: "#f7ece0", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 28, color: "#f3c06b", letterSpacing: 4 }}>KEFIL · FRIEND REQUEST</div>
        <div style={{ display: "flex", alignItems: "center", gap: 36, marginTop: 36 }}>
          <div style={{ width: 150, height: 150, borderRadius: 75, background: "linear-gradient(135deg,#ffd98a,#e89a4c)", display: "flex", alignItems: "center", justifyContent: "center", color: "#2a1208", fontWeight: 800, fontSize: 80 }}>{name[0]}</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 76, fontWeight: 700 }}>Add {name}</div>
            <div style={{ display: "flex", fontSize: 32, color: "#bfa892", marginTop: 8 }}>
              {r ? `Kefil score ${r.score} · ${r.tier} · ${r.completed} güns finished` : "New to Kefil"}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "#bfa892", marginTop: 60 }}>Savings circles between friends, with trust you can see.</div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
