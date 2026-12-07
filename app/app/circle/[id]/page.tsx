"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useChain } from "@/lib/useChain";
import { CircleBoard } from "@/components/CircleBoard";
import { GoldStrip } from "@/components/Gold";

export default function CirclePage() {
  const { id } = useParams<{ id: string }>();
  const { state, error } = useChain();
  const c = state?.circles.find((x) => x.id === Number(id));
  if (!state) return <div className="empty">{error ?? "Reading the circle from devnet…"}</div>;
  if (!c) return <div className="empty">Circle not found. <Link className="gold" href="/circles">All circles</Link></div>;
  return (
    <>
      <div className="circle-head">
        <div>
          <div className="eyebrow">Savings circle #{c.id}</div>
          <h1>{c.name}</h1>
        </div>
        <div className="row">
          <span className={`chip ${c.state === "active" ? "gold" : c.state === "completed" ? "yes" : ""}`}>{c.state}</span>
          <span className="chip">{c.members.length} members · {c.contribution} tUSDC / round</span>
        </div>
      </div>
      <div style={{ marginBottom: 18 }}>
        <GoldStrip circleId={c.id} contribution={c.contribution} members={c.maxMembers} />
      </div>
      <CircleBoard circle={c} state={state} />
    </>
  );
}
