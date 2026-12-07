"use client";
// Who is acting in the browser: a connected wallet (Phantom etc.) or a guest
// wallet. The guest wallet is a devnet keypair generated in this browser and
// kept in localStorage: no install, no seed phrase, no server-held key. It is
// funded from the devnet faucet (tUSDC + a little SOL for fees). Devnet demo
// only: anyone with access to this browser can use it.
import { useAnchorWallet, useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Keypair, PublicKey, Transaction, type TransactionInstruction } from "@solana/web3.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { confirmTx, connection as makeConn } from "./chain";

const KEY = "kefil-guest-wallet";
const NAME = "kefil-guest-name";

export function loadGuest(create = false): Keypair | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(KEY);
  if (raw)
    try {
      return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
    } catch {}
  if (!create) return null;
  const kp = Keypair.generate();
  localStorage.setItem(KEY, JSON.stringify([...kp.secretKey]));
  return kp;
}
export const guestName = () => (typeof window === "undefined" ? "" : localStorage.getItem(NAME) ?? "");
export const setGuestName = (n: string) => localStorage.setItem(NAME, n.slice(0, 20));
export function forgetGuest() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(NAME);
}

export async function fundGuest(pk: PublicKey) {
  const r = await fetch("/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: pk.toBase58() }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j.sig as string;
}

export type Actor = { kind: "wallet" | "guest"; publicKey: PublicKey; send: (ixs: TransactionInstruction[]) => Promise<string>; sendTx: (tx: Transaction) => Promise<string> };

/** The current actor: the connected wallet if any, otherwise the guest wallet (if one exists). */
export function useActor() {
  const wallet = useAnchorWallet();
  const { sendTransaction } = useWallet();
  const { connection } = useConnection();
  const [guest, setGuest] = useState<Keypair | null>(null);
  useEffect(() => {
    const sync = () =>
      setGuest((prev) => {
        const k = loadGuest();
        return k && prev && k.publicKey.equals(prev.publicKey) ? prev : k;
      });
    sync();
    window.addEventListener("kefil-guest", sync);
    return () => window.removeEventListener("kefil-guest", sync);
  }, []);

  const sendGuest = useCallback(
    async (kp: Keypair, ixs: TransactionInstruction[] | Transaction) => {
      const conn = connection ?? makeConn();
      const tx = Array.isArray(ixs) ? new Transaction().add(...ixs) : ixs;
      tx.feePayer = kp.publicKey;
      if (Array.isArray(ixs) || !tx.recentBlockhash) tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
      tx.partialSign(kp);
      const sig = await conn.sendRawTransaction(tx.serialize());
      await confirmTx(conn, sig);
      return sig;
    },
    [connection]
  );

  const wpk = wallet?.publicKey.toBase58();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const actor: Actor | null = useMemo(() => wallet
    ? {
        kind: "wallet",
        publicKey: wallet.publicKey,
        send: async (ixs) => {
          const sig = await sendTransaction(new Transaction().add(...ixs), connection);
          await confirmTx(connection, sig);
          return sig;
        },
        sendTx: async (tx) => {
          const sig = await sendTransaction(tx, connection);
          await confirmTx(connection, sig);
          return sig;
        },
      }
    : guest
      ? { kind: "guest", publicKey: guest.publicKey, send: (ixs) => sendGuest(guest, ixs), sendTx: (tx) => sendGuest(guest, tx) }
      : null, [wpk, guest, sendGuest, sendTransaction, connection]);

  const becomeGuest = useCallback(() => {
    const kp = loadGuest(true)!;
    setGuest(kp);
    window.dispatchEvent(new Event("kefil-guest"));
    return kp;
  }, []);
  return { actor, guest, becomeGuest, anchorWallet: wallet };
}
