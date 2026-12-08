import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getState } from "@/lib/server";
import { circleTitle } from "@/lib/report";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const s = await getState().catch(() => null);
  const c = s?.circles.find((x) => x.id === Number(id));
  const title = c ? `${circleTitle(c.name, c.createdAt)} · gün report card` : "Kefil · gün report card";
  const description = "Who paid on time, who recovered, who defaulted, and what vouching and insurance earned. Savings circle on Solana devnet.";
  const image = `/api/og/circle?id=${id}`;
  return { title, description, openGraph: { title, description, images: [image] }, twitter: { card: "summary_large_image", title, description, images: [image] } };
}
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
