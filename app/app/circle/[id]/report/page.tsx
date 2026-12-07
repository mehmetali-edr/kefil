"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Report } from "@/lib/report";
import { Avatar } from "@/components/Bits";

const ST = { "on time": ["✓ paid every round", "yes"], recovered: ["↺ recovered", "recovered"], defaulted: ["✕ defaulted", "no"], "in progress": ["in progress", ""] } as const;

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const [r, setR] = useState<Report | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    fetch(`/api/report?id=${id}`)
      .then((x) => x.json())
      .then(setR);
  }, [id]);
  if (!r) return <div className="empty">Reading the gün from devnet…</div>;
  const url = typeof window !== "undefined" ? location.href : "";
  const text = `Our gün "${r.name}" on Kefil: ${r.potTotal} tUSDC saved together.`;
  return (
    <div className="report col" style={{ gap: 16, marginTop: 10 }}>
      <div className="card pad">
        <div className="eyebrow">{r.state === "completed" ? "Gün report card" : "Gün in progress"}</div>
        <h1 className="serif" style={{ fontSize: 44 }}>
          {r.name}
        </h1>
        <p className="muted">
          {r.rounds} turns · {r.contribution} tUSDC each · {r.potTotal} tUSDC saved together · {r.vouches} tUSDC of vouches, {r.insurance} tUSDC of insurance
        </p>
        <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text + " " + url)}`} target="_blank" rel="noreferrer">
            Share on WhatsApp
          </a>
          <a className="btn ghost" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">
            Post on X
          </a>
          <button
            className="btn ghost"
            onClick={() => {
              navigator.clipboard?.writeText(url);
              setCopied(true);
            }}
          >
            {copied ? "Copied ✓" : "Copy link"}
          </button>
          <Link className="btn ghost" href={`/circle/${r.id}`}>
            Open the gün
          </Link>
        </div>
      </div>
      <div className="card pad">
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Member</th>
                <th>Payments</th>
                <th>Received the pot</th>
                <th>Final trust</th>
                <th>Vouch / insurance result</th>
                <th>Badge</th>
              </tr>
            </thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.wallet}>
                  <td>
                    <span className="row" style={{ gap: 8 }}>
                      <Avatar name={x.name} />
                      <Link className="name-link" href={`/passport/${x.wallet}`}>
                        {x.agent ? "🤖 " : ""}
                        {x.name}
                      </Link>
                    </span>
                  </td>
                  <td>
                    <span className={`chip ${ST[x.status][1]}`}>{ST[x.status][0]}</span> <span className="note">{x.roundsPaid} paid</span>
                  </td>
                  <td>{x.receivedRound ? `turn ${x.receivedRound}` : x.status === "defaulted" ? "skipped" : "–"}</td>
                  <td>{x.trust}%</td>
                  <td className={x.marketPnl > 0 ? "yes" : x.marketPnl < 0 ? "no" : ""}>
                    {x.marketPnl > 0 ? "+" : ""}
                    {x.marketPnl} tUSDC
                  </td>
                  <td>{x.badge ? "★ +1 completed gün" : x.status === "defaulted" ? "default on record" : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note" style={{ marginTop: 10 }}>
          Insurers earned {r.insurersWon} tUSDC and backers {r.backersWon} tUSDC from the trust markets. Self-stakes come back with the market payout.
        </p>
      </div>
      <img src={`/api/og/circle?id=${r.id}`} alt="Report card preview" style={{ width: "100%", maxWidth: 720, borderRadius: 16, border: "1px solid var(--line)" }} />
    </div>
  );
}
