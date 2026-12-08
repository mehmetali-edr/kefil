"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MINT, connection } from "@/lib/chain";
import { useActor } from "@/lib/actor";
import { setSearch, useSearch } from "@/lib/search";
import { Logo } from "./Bits";
import { Bell } from "./Bell";
import { GuestChip } from "./GuestChip";
import { Support } from "./Support";

const WalletMultiButton = dynamic(async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton, { ssr: false });

// Line icons, 24×24, stroke = currentColor.
const I: Record<string, ReactNode> = {
  home: <path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10" />,
  circles: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="4" r="1.8" />
      <circle cx="19.6" cy="14.5" r="1.8" />
      <circle cx="4.4" cy="14.5" r="1.8" />
    </>
  ),
  demo: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m10 8.5 5.5 3.5-5.5 3.5z" />
    </>
  ),
  members: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
      <path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.6.6 2.7 2.2 3 4.7" />
    </>
  ),
  rep: (
    <>
      <circle cx="12" cy="9" r="5.5" />
      <path d="m8.8 13.4-1.6 7.1 4.8-2.6 4.8 2.6-1.6-7.1" />
    </>
  ),
  risk: <path d="M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6z M9 12l2.2 2.2L15.5 10" />,
  agents: (
    <>
      <rect x="5" y="8" width="14" height="11" rx="3" />
      <path d="M12 8V4.5M9.5 13h.01M14.5 13h.01M9.5 16.2h5" />
      <circle cx="12" cy="3.8" r="1" />
    </>
  ),
};

const GROUPS = [
  {
    label: "Save together",
    items: [
      { href: "/", label: "How it works", icon: "home" },
      { href: "/circles", label: "Circles", icon: "circles" },
      { href: "/demo", label: "Live demo", icon: "demo" },
    ],
  },
  {
    label: "Trust",
    items: [
      { href: "/discover", label: "Trusted members", icon: "members" },
      { href: "/profile", label: "Reputation", icon: "rep" },
      { href: "/insure", label: "Risk desk", icon: "risk" },
    ],
  },
  { label: "Autonomous", items: [{ href: "/agents", label: "Agents", icon: "agents" }] },
];

const SEARCH: Record<string, string> = {
  "/circles": "Search circles or members…",
  "/discover": "Search members…",
  "/profile": "Search friends…",
  "/insure": "Search members or circles…",
  "/agents": "Search agents…",
};

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q] = useSearch();
  const carry = useRef(false);
  const { actor } = useActor();
  const [bal, setBal] = useState<{ usdc: number; sol: number } | null>(null);
  useEffect(() => {
    setOpen(false);
    if (carry.current) carry.current = false;
    else setSearch("");
  }, [path]);
  useEffect(() => {
    if (!actor) return setBal(null);
    let live = true;
    const conn = connection();
    Promise.all([
      conn.getTokenAccountBalance(getAssociatedTokenAddressSync(MINT, actor.publicKey)).then((r) => r.value.uiAmount ?? 0).catch(() => 0),
      conn.getBalance(actor.publicKey).then((l) => l / 1e9).catch(() => 0),
    ]).then(([usdc, sol]) => live && setBal({ usdc, sol }));
    return () => {
      live = false;
    };
  }, [actor, path]);
  const searchable = SEARCH[path];
  const on = (h: string) => (h === "/" ? path === "/" : path.startsWith(h) || (h === "/circles" && (path.startsWith("/circle/") || path.startsWith("/join/"))));
  return (
    <div className={`app ${open ? "side-open" : ""}`}>
      <div className="sky" aria-hidden>
        <svg className="sky-lines" viewBox="0 0 1440 900" preserveAspectRatio="none">
          <path d="M-40 640 C 280 520, 520 760, 860 610 S 1320 470, 1500 560" />
          <path d="M-40 700 C 320 600, 560 820, 900 670 S 1340 540, 1500 630" />
        </svg>
      </div>
      <aside className="side">
        <Link href="/" className="brand side-brand">
          <span className="brand-mark">
            <Logo />
          </span>
          <span>Kefil</span>
          <small>Trust, priced</small>
        </Link>
        <nav className="side-nav">
          {GROUPS.map((g) => (
            <div key={g.label} className="nav-group">
              <div className="nav-label">{g.label}</div>
              {g.items.map((n) => (
                <Link key={n.href} href={n.href} className={on(n.href) ? "on" : ""}>
                  <svg viewBox="0 0 24 24" aria-hidden>
                    {I[n.icon]}
                  </svg>
                  {n.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <a className="side-sol" href="https://solana.com" target="_blank" rel="noreferrer">
          <span className="side-sol-mark" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span>
            <small>Powered by</small>
            Solana
          </span>
          <b className="side-sol-dot" title="Devnet is live" />
        </a>
        <svg className="side-swoosh" viewBox="0 0 252 220" preserveAspectRatio="none" aria-hidden>
          <path d="M-10 200C40 120 120 170 270 40" />
          <path d="M-10 170C60 110 140 150 270 70" />
          <path d="M-10 214C80 160 170 190 270 110" />
        </svg>
        <div className="side-foot">
          <div className="script">
            Stronger together <span aria-hidden>♥</span>
          </div>
          <p>Solana devnet · test money (tUSDC), no real value</p>
        </div>
      </aside>
      {open && <div className="side-scrim" onClick={() => setOpen(false)} aria-hidden />}
      <div className="main">
        <header className="top">
          <button className="burger" aria-label="Open menu" onClick={() => setOpen(true)}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <Link href="/" className="brand mobile-brand">
            <span className="brand-mark">
              <Logo />
            </span>
            Kefil
          </Link>
          <label className={`top-search ${searchable ? "" : "go"}`}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
            <input
              placeholder={searchable ?? "Search circles…"}
              value={q}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !searchable && q.trim()) {
                  carry.current = true;
                  router.push("/circles");
                }
              }}
              aria-label="Search"
            />
          </label>
          <div className="top-actions">
            <Bell />
            <GuestChip />
            <span className="chip devnet" title="Every transaction runs on Solana devnet">
              <i /> Devnet
            </span>
            {actor && bal && (
              <Link href="/profile" className="top-bal" title="Your wallet">
                <span className="top-sol" aria-hidden>
                  <i />
                  <i />
                  <i />
                </span>
                <b>{bal.usdc.toLocaleString("en-US", { maximumFractionDigits: 2 })} tUSDC</b>
                <span>{bal.sol.toFixed(2)} SOL</span>
              </Link>
            )}
            <WalletMultiButton />
          </div>
        </header>
        <main className="page" key={path}>
          {children}
        </main>
        <footer className="foot">Kefil · rotating savings circles with a trust market on every member · Solana devnet · mock USDC (tUSDC), no real money</footer>
      </div>
      <Support />
    </div>
  );
}
