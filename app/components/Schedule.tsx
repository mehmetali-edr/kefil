"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { deadline, lateAfter, type ChainState, type CircleView } from "@/lib/chain";
import { refreshChain, useChain } from "@/lib/useChain";
import { PublicKey } from "@solana/web3.js";
import { useActor } from "@/lib/actor";
import { inviteIxs } from "@/lib/clientIx";
import { addPeriods, fmtDate, periodLabel, periodSecs, turns, zonedToDate, type Period, type Schedule } from "@/lib/schedule";
import { Avatar, Toast, fmtSecs, useChainNow } from "./Bits";

const TZS = ["Europe/Istanbul", "Europe/Berlin", "Europe/London", "America/New_York", "Asia/Dubai", "UTC"];

function nextDay(day: number, hour = 20) {
  const d = new Date();
  d.setDate(d.getDate() + ((7 + day - d.getDay()) % 7 || 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00`;
}

/** "Start a gün": name, installment (tUSDC or gold), period, first payment day/time, grace, place, hosts. */
export function NewGun({ compact }: { compact?: boolean } = {}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("Our monthly gün");
  const [unit, setUnit] = useState<"usd" | "gold">("usd");
  const [contribution, setContribution] = useState(100);
  const [grams, setGrams] = useState(1);
  const [members, setMembers] = useState(5);
  const [period, setPeriod] = useState<Period>("monthly");
  const [days, setDays] = useState(10);
  const [first, setFirst] = useState(nextDay(0));
  const [tz, setTz] = useState("Europe/Istanbul");
  const [graceDays, setGraceDays] = useState(3);
  const [place, setPlace] = useState("");
  const [hosts, setHosts] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);

  const { actor } = useActor();
  const { state } = useChain();
  const [invitees, setInvitees] = useState<string[]>([]);
  useEffect(() => {
    const w = new URLSearchParams(location.search).get("with");
    if (!w) return;
    const list = w.split(",").filter((x) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x)).slice(0, 7);
    if (!list.length) return;
    setInvitees(list);
    setMembers(Math.min(8, Math.max(3, list.length + 1)));
    setName("Our gün with friends");
    setOpen(true);
  }, []);
  useEffect(() => {
    try {
      const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (z) setTz(z);
    } catch {}
  }, []);

  const sched: Schedule = { v: 1, period, days, first, tz, graceDays };
  const preview = useMemo(() => {
    try {
      const f = zonedToDate(first, tz);
      return Array.from({ length: members }, (_, r) => addPeriods(f, sched, r));
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, tz, members, period, days]);

  async function create() {
    setBusy(true);
    try {
      const r = await fetch("/api/circle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, contribution, grams: unit === "gold" ? grams : 0, members, period, days, first, tz, graceDays, place, hosts }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (actor && invitees.length)
        try {
          await actor.send(inviteIxs(actor.publicKey, j.id, invitees.map((w) => new PublicKey(w))));
        } catch {}
      await refreshChain();
      router.push(`/circle/${j.id}${invitees.length ? "?invite=1" : ""}`);
    } catch (e) {
      setToast({ text: (e as Error).message, err: true });
      setBusy(false);
    }
  }

  useEffect(() => {
    const o = () => setOpen(true);
    window.addEventListener("kefil-new-gun", o);
    return () => window.removeEventListener("kefil-new-gun", o);
  }, []);

  if (!open && compact) return null;
  if (!open)
    return (
      <div className="card pad row wrap between" style={{ gap: 14, marginBottom: 16 }}>
        <div>
          <div className="eyebrow">New gün</div>
          <b style={{ fontSize: 18 }}>Start a gün with a real calendar</b>
          <p className="note">Weekly, every 2 weeks or monthly. Pick the payment day and time, the grace period and who hosts each gathering.</p>
        </div>
        <button className="btn" onClick={() => setOpen(true)}>
          + Start a gün
        </button>
      </div>
    );

  return (
    <div className="card pad new-gun" style={{ marginBottom: 16 }}>
      <div className="row between">
        <div className="eyebrow">Start a gün</div>
        <button className="btn ghost sm" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      {!!invitees.length && (
        <div className="row wrap invitees" style={{ gap: 8, margin: "8px 0 4px" }}>
          <span className="note">With friends:</span>
          {invitees.map((w) => {
            const n = state?.people[w] ?? w.slice(0, 4) + "…";
            return (
              <span key={w} className="row chip" style={{ gap: 6 }}>
                <Avatar name={n} size="sm" /> {n}
              </span>
            );
          })}
          <span className="note">They get the invite on their Friends page{actor ? "" : " once you connect a wallet or continue as guest"}, and you get a link + QR to send.</span>
        </div>
      )}
      <div className="gun-form">
        <label>
          Name
          <input value={name} maxLength={48} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Installment
          <div className="row" style={{ gap: 6 }}>
            <div className="seg">
              <button className={unit === "usd" ? "on" : ""} onClick={() => setUnit("usd")}>
                tUSDC
              </button>
              <button className={unit === "gold" ? "on" : ""} onClick={() => setUnit("gold")}>
                gold
              </button>
            </div>
            {unit === "usd" ? (
              <input type="number" min={1} max={10000} value={contribution} onChange={(e) => setContribution(Number(e.target.value))} style={{ width: 100 }} />
            ) : (
              <select value={grams} onChange={(e) => setGrams(Number(e.target.value))}>
                {[0.5, 1, 2, 5].map((g) => (
                  <option key={g} value={g}>
                    {g} g
                  </option>
                ))}
              </select>
            )}
          </div>
        </label>
        <label>
          Members
          <select value={members} onChange={(e) => setMembers(Number(e.target.value))}>
            {[3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          How often
          <select value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            <option value="weekly">Every week</option>
            <option value="biweekly">Every 2 weeks</option>
            <option value="monthly">Every month</option>
            <option value="custom">Custom</option>
          </select>
        </label>
        {period === "custom" && (
          <label>
            Every … days
            <input type="number" min={1} max={90} value={days} onChange={(e) => setDays(Number(e.target.value))} />
          </label>
        )}
        <label>
          First payment (day and time)
          <input type="datetime-local" value={first} onChange={(e) => setFirst(e.target.value)} />
        </label>
        <label>
          Time zone
          <select value={tz} onChange={(e) => setTz(e.target.value)}>
            {[...new Set([tz, ...TZS])].map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <label>
          Grace period
          <select value={graceDays} onChange={(e) => setGraceDays(Number(e.target.value))}>
            {[1, 2, 3, 5, 7].map((d) => (
              <option key={d} value={d}>
                {d} day{d > 1 ? "s" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Where you meet (optional)
          <input value={place} maxLength={60} placeholder="e.g. at the receiver's home" onChange={(e) => setPlace(e.target.value)} />
        </label>
      </div>
      <div className="eyebrow" style={{ margin: "14px 0 6px" }}>
        Calendar preview · hosts (empty = the receiver hosts, as tradition goes)
      </div>
      <div className="gun-preview">
        {preview.map((d, r) => (
          <div key={r} className="row" style={{ gap: 10 }}>
            <span className="chip">Turn {r + 1}</span>
            <span style={{ minWidth: 200 }}>{fmtDate(d, tz)}</span>
            <input
              placeholder="host (optional)"
              value={hosts[r] ?? ""}
              maxLength={24}
              onChange={(e) => setHosts((h) => Object.assign([...h], { [r]: e.target.value }))}
              style={{ maxWidth: 180 }}
            />
          </div>
        ))}
      </div>
      <p className="note" style={{ marginTop: 10 }}>
        On-chain each round lasts {Math.round(periodSecs(sched) / 86400)} days ({periodLabel(sched)}{period === "monthly" ? "; a month is 30 days on-chain, the calendar shows real dates" : ""}) and a missed payment can be marked
        as a default {graceDays} day{graceDays > 1 ? "s" : ""} after the due date. The schedule is saved on-chain as a memo in the creation transaction. Start the circle one period
        before the first payment.
      </p>
      <div className="row" style={{ gap: 10, marginTop: 10 }}>
        <button className="btn" disabled={busy} onClick={create}>
          {busy ? <span className="spinner" /> : null} Open the gün on devnet
        </button>
      </div>
      <Toast msg={toast} onClose={() => setToast(null)} />
    </div>
  );
}

/** Calendar of every turn: date, who receives, who hosts, status, countdown to the next payment. */
export function GunCalendar({ circle: c, state: s }: { circle: CircleView; state: ChainState }) {
  const sch = s.schedules?.[c.id];
  const now = useChainNow(s);
  if (!sch) return null;
  const rows = turns(c, sch, s.people);
  const active = c.state === "active";
  const due = active ? deadline(c) : 0;
  const late = active ? lateAfter(c) : 0;
  const unit = sch.period === "monthly" ? "month" : sch.period === "weekly" ? "week" : "period";
  return (
    <div className="card pad gun-cal">
      <div className="row between wrap" style={{ gap: 10 }}>
        <div>
          <div className="eyebrow">Gün calendar · {periodLabel(sch)}</div>
          <b>
            {sch.gold ? `${sch.gold.grams} g gold` : `${c.contribution} tUSDC`} {periodLabel(sch)}, grace {sch.graceDays} day{sch.graceDays > 1 ? "s" : ""}
            {sch.place ? ` · ${sch.place}` : ""}
          </b>
        </div>
        {sch.ff && (
          <span className="chip gold" title="Demo circles run on a fast clock so the whole gün fits in a few minutes">
            ⏩ fast-forward: 1 minute = 1 {unit}
          </span>
        )}
        {active && (
          <div className="countdown-box">
            <span className="note">{now <= due ? `Turn ${c.currentRound + 1} payment due in` : now <= late ? "Grace period ends in" : "Past grace"}</span>
            <b className="countdown">{now <= late ? fmtSecs((now <= due ? due : late) - now) : "default can be marked"}</b>
          </div>
        )}
      </div>
      <div className="table-wrap" style={{ marginTop: 10 }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Turn</th>
              <th>Payment day</th>
              <th>Receives the pot</th>
              <th>Hosts</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const w = t.recipient;
              const name = w ? s.people[w] ?? w.slice(0, 4) + "…" : null;
              const rec = (s.recoveries ?? []).filter((x) => x.circle === c.id && x.round === t.round);
              const paid = t.status === "now" ? c.markets.filter((m) => m.paidRounds.includes(c.currentRound)).length : 0;
              const live = c.markets.filter((m) => !m.defaulted).length;
              return (
                <tr key={t.round} className={t.status === "now" ? "now" : ""}>
                  <td>{t.round + 1}</td>
                  <td>{fmtDate(t.date, sch.tz)}</td>
                  <td>
                    {name ? (
                      <span className="row" style={{ gap: 6 }}>
                        <Avatar name={name} /> {name}
                      </span>
                    ) : (
                      <span className="note">set by trust at the start</span>
                    )}
                  </td>
                  <td>{t.host}</td>
                  <td>
                    {t.status === "done" && <span className="chip yes">✓ paid out</span>}
                    {t.status === "skipped" && <span className="chip no">skipped (receiver defaulted)</span>}
                    {t.status === "now" && (
                      <span className={`chip ${now > due ? "no" : "gold"}`}>
                        {now > late ? "late" : now > due ? "grace" : "collecting"} · {paid}/{live} paid
                      </span>
                    )}
                    {t.status === "upcoming" && <span className="chip">upcoming</span>}
                    {rec.map((x) => (
                      <span key={x.sig} className="chip recovered" style={{ marginLeft: 4 }}>
                        ↺ {s.people[x.member] ?? "member"} recovered
                      </span>
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
