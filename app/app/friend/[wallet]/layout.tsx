import type { Metadata } from "next";
import { getState } from "@/lib/server";

export async function generateMetadata({ params }: { params: Promise<{ wallet: string }> }): Promise<Metadata> {
  const { wallet } = await params;
  let name = wallet.slice(0, 4) + "…";
  try {
    name = (await getState()).people[wallet] ?? name;
  } catch {}
  const title = `Add ${name} as a friend on Kefil`;
  const description = "Savings circles between friends, with trust you can see. Open the link to add them in one tap.";
  return { title, description, openGraph: { title, description, images: [`/api/og/friend?wallet=${wallet}`] }, twitter: { card: "summary_large_image", title, description } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
