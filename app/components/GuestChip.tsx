"use client";
// Shows the browser guest wallet in the header (when no wallet is connected),
// with a link to the profile and a way to forget it on this device.
import Link from "next/link";
import { useEffect, useState } from "react";
import { forgetGuest, guestName, useActor } from "@/lib/actor";

export function GuestChip() {
  const { actor } = useActor();
  const [name, setName] = useState("");
  useEffect(() => setName(guestName()), [actor]);
  if (actor?.kind !== "guest") return null;
  const pk = actor.publicKey.toBase58();
  return (
    <span className="guest-chip" title={`Guest wallet ${pk} (devnet, kept in this browser)`}>
      <Link href="/profile">Guest · {name || pk.slice(0, 4) + "…"}</Link>
      <button
        aria-label="Forget the guest wallet on this device"
        onClick={() => {
          if (confirm("Forget this guest wallet on this device? Its devnet test money and memberships stay on chain, but this browser loses access.")) {
            forgetGuest();
            location.reload();
          }
        }}
      >
        ×
      </button>
    </span>
  );
}
