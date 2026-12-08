// Link-preview image for a gün: an invite card while it fills or runs,
// the end-of-gün report card once it completes.
import { ImageResponse } from "next/og";
import { getState } from "@/lib/server";
import { buildReport } from "@/lib/report";
import { periodLabel } from "@/lib/schedule";

export const dynamic = "force-dynamic";
const ST = { "on time": ["paid every round", "#1f9a68"], recovered: ["recovered late", "#1f8c7d"], defaulted: ["defaulted", "#d0402f"], "in progress": ["in progress", "#8a7d6c"] } as const;
const NAVY = "#17142a", MUTED = "#7a6f60", GOLD = "#b8862f";

const fontCache: Record<string, ArrayBuffer | null> = {};
async function gfont(family: string) {
  if (fontCache[family]) return fontCache[family];
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}`)).text();
    const url = css.match(/url\((https:[^)]+\.ttf)\)/)?.[1];
    fontCache[family] = url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    fontCache[family] = null;
  }
  return fontCache[family];
}

function titleOf(name: string, createdAt?: number) {
  const base = name.startsWith("Demo circle") ? "Demo gün" : name.startsWith("Agent Credit Circle") ? "Agent circle" : name;
  if (base === name || !createdAt) return base;
  return `${base} · ${new Date(createdAt * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`;
}

export async function GET(req: Request) {
  const s = await getState();
  const c = s.circles.find((x) => x.id === Number(new URL(req.url).searchParams.get("id")));
  if (!c) return new Response("not found", { status: 404 });
  const sch = s.schedules?.[c.id];
  const r = buildReport(s, c);
  const done = c.state === "completed";
  const rows = r.rows.slice(0, 8);
  const h = Math.min(52, Math.floor(250 / Math.max(1, rows.length)) - 8);
  const fs = Math.round(h * 0.6);
  const [font, sans] = await Promise.all([gfont("Playfair+Display:wght@700"), gfont("Plus+Jakarta+Sans:wght@600")]);
  const title = titleOf(c.name, c.createdAt);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 56, background: "linear-gradient(135deg, #fffaf0 0%, #f7ead2 60%, #efd9b0 100%)", color: NAVY, fontFamily: font && sans ? "Jakarta" : "sans-serif", border: "10px solid #e7c27a" }}>
        <div style={{ display: "flex", fontSize: 24, color: GOLD, letterSpacing: 4, fontWeight: 700 }}>{done ? "KEFIL · GÜN REPORT CARD" : "KEFIL · YOU'RE INVITED"}</div>
        <div style={{ display: "flex", fontSize: 62, fontWeight: 700, marginTop: 12, color: NAVY, fontFamily: font ? "Playfair" : "sans-serif" }}>{title}</div>
        <div style={{ display: "flex", fontSize: 28, color: MUTED, marginTop: 6 }}>
          {sch?.gold ? `${sch.gold.grams} g gold` : `${c.contribution} tUSDC`} {sch ? periodLabel(sch) : "a round"} · {done ? `${r.rounds} turns, ${r.potTotal} tUSDC saved together` : `${c.members.length}/${c.maxMembers} joined`}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 24, flex: 1 }}>
          {rows.map((x) => (
            <div key={x.wallet} style={{ display: "flex", alignItems: "center", gap: 18, fontSize: fs }}>
              <div style={{ width: h, height: h, borderRadius: h / 2, background: "linear-gradient(135deg,#ffe3a3,#e2a845)", display: "flex", alignItems: "center", justifyContent: "center", color: "#2a1a08", fontWeight: 800, border: "2px solid #fff" }}>
                {x.agent ? "AI" : x.name[0]}
              </div>
              <div style={{ display: "flex", width: 260, fontWeight: 600 }}>{x.name}</div>
              <div style={{ display: "flex", color: ST[x.status][1], width: 330 }}>{done ? ST[x.status][0] : `trust ${x.trust}%`}</div>
              {done && <div style={{ display: "flex", color: x.marketPnl > 0 ? "#1f9a68" : x.marketPnl < 0 ? "#d0402f" : MUTED }}>{x.marketPnl > 0 ? "+" : ""}{x.marketPnl} tUSDC</div>}
              {done && x.badge && <div style={{ display: "flex", color: GOLD, marginLeft: 12, fontWeight: 700 }}>+1 badge</div>}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: MUTED, borderTop: "2px solid rgba(184,134,47,.35)", paddingTop: 16 }}>
          <span>{done ? `Insurers earned ${r.insurersWon} · backers earned ${r.backersWon} tUSDC` : "Join with one tap · Solana devnet"}</span>
          <span>A shared trust layer for humans and agents</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: font && sans ? [{ name: "Jakarta", data: sans, weight: 600, style: "normal" }, { name: "Playfair", data: font, weight: 700, style: "normal" }] : undefined }
  );
}
