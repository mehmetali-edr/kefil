"use client";
import { useSearch } from "@/lib/search";
import Link from "next/link";
import { useChain } from "@/lib/useChain";
import { Avatar, KindTag } from "@/components/Bits";
import { InviteButton, RisingChip, ScoreRing, useDiscover } from "@/components/Discover";
import { useActor } from "@/lib/actor";
import TrustNetwork from "./TrustNetwork";
import "./discover.css";

export default function DiscoverPage() {
  const { state } = useChain();
  const version = state ? String(state.reputations.map((r) => r.completed + r.defaults * 100).join()) : "";
  const d = useDiscover(undefined, version);
  const { actor } = useActor();
  const me = actor?.publicKey.toBase58();
  const [q] = useSearch();
  const term = q.trim().toLowerCase();
  const ranking = d?.ranking.filter((r) => !term || r.name.toLowerCase().includes(term));
  const name = (id: number) => state?.circles.find((c) => c.id === id)?.name ?? `#${id}`;

  return (
    <div className="tn">
{state ? <TrustNetwork state={state} me={me} q={q} /> : <div className="empty">Reading the trust network from devnet…</div>}
      <div className="tn-rank-head">
        <h2>Ranked members</h2>
        <p>
          The more circles you finish without a default, the higher you rank and the more circles recommend you. The Kefil score combines completed
          circles, defaults, the average trust the markets gave you and how many friends vouched for you. Higher reputation also means a smaller
          self-stake: half after one circle, a quarter after two.
        </p>
      </div>
      {!d && <div className="empty">Ranking wallets from devnet…</div>}
      <div className="grid" style={{ gap: 12 }}>
        {ranking?.map((r, i) => (
          <div key={r.wallet} className={`card member rank ${r.defaults ? "def" : ""}`}>
            <div className="row" style={{ gap: 14 }}>
              <span className="rank-n">#{i + 1}</span>
              <Avatar name={r.name} size="lg" out={r.defaults > 0} />
            </div>
            <div className="col" style={{ gap: 6, minWidth: 0 }}>
              <div className="row wrap" style={{ gap: 8 }}>
                <Link href={`/passport/${r.wallet}`} className="name name-link" title="Open trust passport">{r.name}</Link>
                <KindTag s={state} w={r.wallet} />
                <span className={`chip ${r.defaults ? "no" : r.completed ? "gold" : ""}`}>{r.tier}</span>
                {r.rising && <RisingChip why={r.risingWhy} />}
                {(() => {
                  const n = (state?.recoveries ?? []).filter((x) => x.member === r.wallet).length;
                  return n ? <span className="chip recovered" title="Missed a deadline but caught up in the grace period with a late fee">↺ recovered {n > 1 ? `×${n}` : ""}</span> : null;
                })()}
                {r.rising && <span className="note">{r.risingWhy}</span>}
              </div>
              <p className="note">{r.reason}</p>
              <div className="row wrap note" style={{ gap: 16 }}>
                <span>
                  <b className="yes">{r.completed}</b> completed
                </span>
                <span>
                  <b className={r.defaults ? "no" : ""}>{r.defaults}</b> defaults
                </span>
                <span>
                  avg trust <b>{r.avgTrust}%</b>
                </span>
                <span>
                  <b>{r.vouchesReceived}</b> vouches received
                </span>
                <span>
                  next self-stake <b className={r.nextStake < 20 ? "yes" : r.nextStake > 20 ? "no" : ""}>{r.nextStake} tUSDC</b>
                  {r.nextStake < 20 ? " (reduced by reputation)" : r.nextStake > 20 ? " (doubled after default)" : ""}
                </span>
                <span>
                  circles:{" "}
                  {r.inCircles.map((id, k) => (
                    <Link key={id} href={`/circle/${id}`} className="gold">
                      {k ? ", " : ""}
                      {name(id)}
                    </Link>
                  ))}
                </span>
              </div>
            </div>
            <div className="row" style={{ gap: 12 }}>
              <ScoreRing score={r.score} />
              <InviteButton who={r} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
