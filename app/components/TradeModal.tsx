"use client";
import { useState } from "react";
import { useAnchorWallet, useConnection, useWallet } from "@solana/wallet-adapter-react";
import { AnchorProvider } from "@anchor-lang/core";
import { PublicKey, Transaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MINT, confirmTx, getProgram, marketPda, toUnits, vaultPda, type ChainState, type CircleView } from "@/lib/chain";
import { refreshChain } from "@/lib/useChain";
import { Avatar, nameOf } from "./Bits";

const PERSONAS = ["Ali", "Ayşe", "Can", "Deniz", "Ece"];

export type TradeReq = { side: "vouch" | "insure"; member: string };

export function TradeModal({
  req,
  circle,
  state,
  onClose,
  onDone,
}: {
  req: TradeReq;
  circle: CircleView;
  state: ChainState;
  onClose: () => void;
  onDone: (m: { text: string; sig?: string; err?: boolean }) => void;
}) {
  const wallet = useAnchorWallet();
  const { sendTransaction } = useWallet();
  const { connection } = useConnection();
  const name = nameOf(state, req.member);
  const others = PERSONAS.filter((p) => p !== name);
  const [as, setAs] = useState<string>(wallet ? "wallet" : req.side === "insure" ? (others.includes("Ece") ? "Ece" : others[0]) : others[0]);
  const [amount, setAmount] = useState(req.side === "vouch" ? 20 : 15);
  const [busy, setBusy] = useState(false);
  const m = circle.markets.find((x) => x.member === req.member)!;
  const yes = req.side === "vouch";
  const newYes = m.yes + (yes ? amount : 0);
  const newNo = m.no + (yes ? 0 : amount);
  const newTrust = Math.round((newYes / (newYes + newNo)) * 100);
  const winPool = m.yes + m.no + amount;
  const payoff = Math.round((amount / ((yes ? m.yes : m.no) + amount)) * winPool * 100) / 100;

  async function go() {
    setBusy(true);
    try {
      let sig: string;
      if (as === "wallet") {
        if (!wallet) throw new Error("Connect a wallet first");
        const program = getProgram(new AnchorProvider(connection, wallet, { commitment: "confirmed" }));
        const circlePk = new PublicKey(circle.pda);
        const ixb = yes ? program.methods.vouch(toUnits(amount)) : program.methods.insure(toUnits(amount));
        const ix = await ixb
          .accounts({
            trader: wallet.publicKey,
            circle: circlePk,
            market: marketPda(circlePk, new PublicKey(req.member)),
            mint: MINT,
            vault: vaultPda(circlePk),
            traderToken: getAssociatedTokenAddressSync(MINT, wallet.publicKey),
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .instruction();
        sig = await sendTransaction(new Transaction().add(ix), connection);
        await confirmTx(connection, sig);
      } else {
        const r = await fetch("/api/act", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ as, action: req.side, circle: circle.id, member: req.member, amount }),
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        sig = j.sig;
      }
      await refreshChain();
      onDone({ text: `${as === "wallet" ? "You" : as} ${yes ? "vouched for" : "insured against"} ${name}: ${amount} tUSDC.`, sig });
      onClose();
    } catch (e) {
      const msg = (e as Error).message;
      onDone({ text: /0x1\b|insufficient/i.test(msg) ? "Not enough tUSDC. Use the faucet on the Reputation page first." : msg, err: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="card modal col" style={{ gap: 16 }} onClick={(e) => e.stopPropagation()}>
        <div className="row">
          <Avatar name={name} size="lg" />
          <div>
            <div className="eyebrow">{yes ? "Vouch · buy YES" : "Insure · buy NO"}</div>
            <h3 style={{ fontSize: 22 }}>Will {name} pay every installment?</h3>
          </div>
        </div>
        <p className="note">
          {yes
            ? `If ${name} pays every round, YES holders split the whole pool (YES + NO) pro rata. If ${name} defaults, your vouch goes to the insurers.`
            : `If ${name} misses a round past the grace period, NO holders split the whole pool, including ${name}'s self-stake. Late receivers use this as insurance.`}
        </p>
        <div>
          <div className="note" style={{ marginBottom: 6 }}>Act as</div>
          <div className="seg">
            {wallet && (
              <button className={as === "wallet" ? "on" : ""} onClick={() => setAs("wallet")}>
                My wallet
              </button>
            )}
            {others.map((p) => (
              <button key={p} className={as === p ? "on" : ""} onClick={() => setAs(p)}>
                {p}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="note" style={{ marginBottom: 6 }}>Amount (tUSDC)</div>
          <input className="input" type="number" min={1} max={200} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))} />
        </div>
        <div className="row between note">
          <span>
            Trust after: <b className={newTrust >= 60 ? "yes" : "no"}>{newTrust}%</b> (now {Math.round(m.trust * 100)}%)
          </span>
          <span>
            Payout if right: <b className="gold">{payoff} tUSDC</b>
          </span>
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className={`btn ${yes ? "yes" : "no"}`} disabled={busy || !(amount > 0)} onClick={go}>
            {busy ? <span className="spinner" /> : null} {yes ? "Vouch" : "Insure"} {amount} tUSDC
          </button>
        </div>
      </div>
    </div>
  );
}
