"use client";
import Link from "next/link";
import { useChain } from "@/lib/useChain";
import { Avatar, nameOf } from "@/components/Bits";
import { GoldCreator } from "@/components/Gold";

export default function Circles() {
  const { state, error } = useChain();
  if (!state) return <div className="empty">{error ?? "Reading circles from devnet…"}</div>;
  return (
    <>
      <div className="section-title" style={{ marginTop: 10 }}>
        <div>
          <div className="eyebrow">On-chain</div>
          <h2>Savings circles</h2>
        </div>
        <Link className="btn" href="/demo">Run the live demo</Link>
      </div>
      <GoldCreator />
      <div className="circles">
        {state.circles.map((c) => {
          const avgTrust = c.markets.length ? c.markets.reduce((s, m) => s + m.trust, 0) / c.markets.length : 0;
          return (
            <Link key={c.pda} href={`/circle/${c.id}`} className="card circle-card col" style={{ gap: 12 }}>
              <div className="row between">
                <span className={`chip ${c.state === "active" ? "gold" : c.state === "completed" ? "yes" : ""}`}>{c.state}</span>
                <span className="note">#{c.id}</span>
              </div>
              <h3 style={{ fontFamily: "var(--serif)", fontWeight: 400, fontSize: 26 }}>{c.name}</h3>
              <div className="row" style={{ gap: -6 }}>
                {c.members.map((m) => (
                  <Avatar key={m} name={nameOf(state, m)} size="sm" out={c.markets.find((x) => x.member === m)?.defaulted} />
                ))}
              </div>
              <div className="row between note">
                <span>{c.contribution} tUSDC · {c.state === "active" ? `round ${c.currentRound + 1}/${c.members.length}` : `${c.members.length}/${c.maxMembers} members`}</span>
                <span>avg trust <b className="yes">{Math.round(avgTrust * 100)}%</b></span>
              </div>
              {c.defaults > 0 && <span className="chip no">{c.defaults} default settled NO</span>}
            </Link>
          );
        })}
      </div>
    </>
  );
}
