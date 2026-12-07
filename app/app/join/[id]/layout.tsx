import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getState } from "@/lib/server";
import { periodLabel } from "@/lib/schedule";

// Link previews (WhatsApp, X): name, installment and calendar of the gün.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    const s = await getState();
    const c = s.circles.find((x) => x.id === Number(id));
    if (!c) return { title: "Kefil · join a gün" };
    const sch = s.schedules?.[c.id];
    const title = `Join "${c.name}" on Kefil`;
    const description = `${c.contribution} tUSDC ${sch ? periodLabel(sch) : "each round"} · ${c.members.length}/${c.maxMembers} joined · savings circle with a trust market on every member (Solana devnet).`;
    const image = `/api/og/circle?id=${c.id}`;
    return { title, description, openGraph: { title, description, images: [image] }, twitter: { card: "summary_large_image", title, description, images: [image] } };
  } catch {
    return { title: "Kefil · join a gün" };
  }
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
