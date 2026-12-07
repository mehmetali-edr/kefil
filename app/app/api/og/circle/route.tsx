// Link-preview image for a gün: an invite card while it fills or runs,
// the end-of-gün report card once it completes.
import { ImageResponse } from "next/og";
import { getState } from "@/lib/server";
import { buildReport } from "@/lib/report";
import { periodLabel } from "@/lib/schedule";

export const dynamic = "force-dynamic";
const ST = { "on time": ["paid every round", "#5fd3a0"], recovered: ["recovered late", "#7fd6c2"], defaulted: ["defaulted", "#ff7a6b"], "in progress": ["in progress", "#bfa892"] } as const;

export async function GET(req: Request) {
  const s = await getState();
  const c = s.circles.find((x) => x.id === Number(new URL(req.url).searchParams.get("id")));
  if (!c) return new Response("not found", { status: 404 });
  const sch = s.schedules?.[c.id];
  const r = buildReport(s, c);
  const done = c.state === "completed";
  const rows = r.rows.slice(0, 8);
  const h = Math.min(52, Math.floor(290 / Math.max(1, rows.length)) - 8);
  const fs = Math.round(h * 0.6);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 56, background: "radial-gradient(circle at 75% 120%, #6a2a14 0%, #1d0f0c 55%, #0e0807 100%)", color: "#f7ece0", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 26, color: "#f3c06b", letterSpacing: 4 }}>{done ? "KEFIL · GÜN REPORT CARD" : "KEFIL · YOU'RE INVITED"}</div>
        <div style={{ display: "flex", fontSize: 64, fontWeight: 700, marginTop: 14 }}>{c.name}</div>
        <div style={{ display: "flex", fontSize: 28, color: "#bfa892", marginTop: 6 }}>
          {sch?.gold ? `${sch.gold.grams} g gold` : `${c.contribution} tUSDC`} {sch ? periodLabel(sch) : "a round"} · {done ? `${r.rounds} turns, ${r.potTotal} tUSDC saved together` : `${c.members.length}/${c.maxMembers} joined`}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 24, flex: 1 }}>
          {rows.map((x) => (
            <div key={x.wallet} style={{ display: "flex", alignItems: "center", gap: 18, fontSize: fs }}>
              <div style={{ width: h, height: h, borderRadius: h / 2, background: "linear-gradient(135deg,#ffd98a,#e89a4c)", display: "flex", alignItems: "center", justifyContent: "center", color: "#2a1208", fontWeight: 800 }}>
                {x.agent ? "AI" : x.name[0]}
              </div>
              <div style={{ display: "flex", width: 260 }}>{x.name}</div>
              <div style={{ display: "flex", color: ST[x.status][1], width: 330 }}>{done ? ST[x.status][0] : `trust ${x.trust}%`}</div>
              {done && <div style={{ display: "flex", color: x.marketPnl > 0 ? "#5fd3a0" : x.marketPnl < 0 ? "#ff7a6b" : "#bfa892" }}>{x.marketPnl > 0 ? "+" : ""}{x.marketPnl} tUSDC</div>}
              {done && x.badge && <div style={{ display: "flex", color: "#f3c06b", marginLeft: 12 }}>+1 badge</div>}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "#bfa892" }}>
          <span>{done ? `Insurers earned ${r.insurersWon} · backers earned ${r.backersWon} tUSDC` : "Join with one tap · Solana devnet"}</span>
          <span>A shared trust layer for humans and agents</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
