import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono, Playfair_Display, Caveat } from "next/font/google";
import "./globals.css";
import "./theme.css";
import Providers from "@/components/Providers";
import Shell from "@/components/Shell";

const sans = Plus_Jakarta_Sans({ variable: "--font-sans", subsets: ["latin", "latin-ext"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });
const serif = Playfair_Display({ variable: "--font-serif", subsets: ["latin", "latin-ext"], style: ["normal", "italic"] });
const script = Caveat({ variable: "--font-script", subsets: ["latin", "latin-ext"], weight: "600" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3400"),
  title: "Kefil · Savings circles with a trust market on every member",
  description:
    "A rotating savings circle on Solana where every member has a market: friends vouch, late receivers insure, and defaults settle on-chain without an oracle.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable} ${script.variable}`}>
      <body>
        <Providers>
          <Shell>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
