// Opens a gün with a real calendar. The schedule (period, first payment day and
// time, grace, hosts, place) is written as a memo in the same transaction as
// create_circle; the program gets round length = one period, grace in seconds.
import { BN } from "@anchor-lang/core";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { MINT, toUnits } from "@/lib/chain";
import { getGoldPrice, gramsToUsd } from "@/lib/gold/coingecko";
import { scheduleMemo } from "@/lib/memos";
import { graceSecs, periodSecs, type Period, type Schedule } from "@/lib/schedule";
import { adminKey, invalidate, programAs, sendIxs } from "@/lib/server";
import { programError } from "@/lib/errors";

export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const period = (["weekly", "biweekly", "monthly", "custom"].includes(b.period) ? b.period : "monthly") as Period;
  const days = Math.min(90, Math.max(1, Math.round(Number(b.days) || 7)));
  const graceDays = Math.min(14, Math.max(0.5, Number(b.graceDays) || 3));
  const members = Math.min(8, Math.max(3, Math.round(Number(b.members) || 5)));
  const first = String(b.first ?? "");
  const tz = String(b.tz || "Europe/Istanbul");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(first)) return Response.json({ error: "Pick the first payment date and time." }, { status: 400 });
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
  } catch {
    return Response.json({ error: "Unknown time zone" }, { status: 400 });
  }
  const grams = Number(b.grams) || 0;
  try {
    let contribution = Math.round(Number(b.contribution) || 0);
    let gold: Schedule["gold"];
    if (grams > 0) {
      if (![0.5, 1, 2, 5].includes(grams)) throw new Error("Pick 0.5, 1, 2 or 5 grams");
      const price = await getGoldPrice();
      contribution = gramsToUsd(grams, price);
      gold = { grams, usdPerGram: Math.round(price.usdPerGram * 100) / 100 };
    }
    if (!(contribution >= 1 && contribution <= 10000)) throw new Error("Installment must be between 1 and 10,000 tUSDC.");
    const hosts = Array.isArray(b.hosts) ? b.hosts.map((h: unknown) => String(h).slice(0, 24)).slice(0, members) : undefined;
    const schedule: Schedule = {
      v: 1,
      period,
      ...(period === "custom" ? { days } : {}),
      first,
      tz,
      graceDays,
      ...(b.place ? { place: String(b.place).slice(0, 60) } : {}),
      ...(hosts?.some((h: string) => h.trim()) ? { hosts } : {}),
      ...(gold ? { gold } : {}),
    };
    const id = Math.floor(Date.now() / 1000);
    const name = String(b.name || (gold ? `Altın Günü · ${grams} g gold` : "Our gün")).slice(0, 48);
    const admin = adminKey();
    const create = await programAs(admin)
      .methods.createCircle(new BN(id), toUnits(contribution), members, new BN(periodSecs(schedule)), new BN(graceSecs(schedule)), toUnits(20), name)
      .accounts({ admin: admin.publicKey, mint: MINT, tokenProgram: TOKEN_PROGRAM_ID })
      .instruction();
    const sig = await sendIxs([create, scheduleMemo(schedule)], [admin]);
    invalidate();
    return Response.json({ id, sig, contribution });
  } catch (e) {
    return Response.json({ error: programError(e) }, { status: 400 });
  }
}
