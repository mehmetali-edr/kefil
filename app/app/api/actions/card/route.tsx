// PNG card for the Blink: member, trust score and the YES/NO split.
import { ImageResponse } from "next/og";
import { getState } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const s = await getState();
  const c = s.circles.find((x) => x.id === Number(u.searchParams.get("circle")));
  const m = c?.markets.find((x) => x.member === u.searchParams.get("member"));
  const name = m ? (s.people[m.member] ?? m.member.slice(0, 4)) : "?";
  const t = m ? Math.round(m.trust * 100) : 0;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 56, background: "radial-gradient(circle at 70% 120%, #6a2a14 0%, #1d0f0c 55%, #0e0807 100%)", color: "#f7ece0", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 30, color: "#f3c06b", letterSpacing: 4 }}>KEFIL · VOUCH</div>
        <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
          <div style={{ width: 200, height: 200, borderRadius: 100, background: "linear-gradient(135deg,#ffd98a,#e89a4c)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 110, fontWeight: 800, color: "#2a1208" }}>{name[0]}</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 84, fontWeight: 700 }}>{name}</div>
            <div style={{ fontSize: 34, color: "#bfa892" }}>{c?.name ?? ""}</div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 34 }}>
            <span style={{ color: "#5fd3a0" }}>Trust {t}%</span>
            <span style={{ color: "#bfa892" }}>{m ? `${m.yes} YES · ${m.no} NO` : ""}</span>
          </div>
          <div style={{ display: "flex", height: 26, borderRadius: 13, overflow: "hidden", background: "#3a2a24" }}>
            <div style={{ width: `${t}%`, background: "#5fd3a0" }} />
            <div style={{ width: `${100 - t}%`, background: "#ff7a6b" }} />
          </div>
        </div>
      </div>
    ),
    { width: 1000, height: 1000 }
  );
}
