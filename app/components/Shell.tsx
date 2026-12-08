"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Logo } from "./Bits";
import { Bell } from "./Bell";
import { GuestChip } from "./GuestChip";
import { Support } from "./Support";

const WalletMultiButton = dynamic(async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton, { ssr: false });

const NAV = [
  { href: "/", label: "How it works" },
  { href: "/circles", label: "Circles" },
  { href: "/discover", label: "Trusted members" },
  { href: "/demo", label: "Live demo" },
  { href: "/profile", label: "Reputation" },
  { href: "/insure", label: "Risk desk" },
  { href: "/agents", label: "Agents" },
];

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const on = (h: string) => (h === "/" ? path === "/" : path.startsWith(h) || (h === "/circles" && path.startsWith("/circle/")));
  return (
    <>
      <div className="sky" aria-hidden>
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="blob b3" />
        <span className="stars" />
        <span className="grain" />
      </div>
      <header className="top">
        <Link href="/" className="brand">
          <Logo /> Kefil
        </Link>
        <nav className="nav">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={on(n.href) ? "on" : ""}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="top-actions">
          <Bell />
          <GuestChip />
          <span className="chip gold" title="Every transaction runs on Solana devnet">Devnet</span>
          <WalletMultiButton />
        </div>
      </header>
      <main className="page" key={path}>
        {children}
      </main>
      <footer className="foot">
        Kefil · rotating savings circles with a trust market on every member · Solana devnet · mock USDC (tUSDC), no real money
      </footer>
      <Support />
    </>
  );
}
