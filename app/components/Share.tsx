"use client";
import Link from "next/link";
import { dialUrl, vouchActionUrl } from "@/lib/actions";

export function ShareModal({ circle, member, name, onClose }: { circle: number; member: string; name: string; onClose: () => void }) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const action = vouchActionUrl(origin, circle, member);
  // Shared link = our own Blink page (works everywhere; Blink clients map it to the Action via actions.json).
  const blink = `${origin}/blink?circle=${circle}&member=${member}`;
  const dial = dialUrl(action);
  const text = `I trust ${name} in our Kefil savings circle. Vouch for ${name} on Solana: ${blink}`;
  const local = /localhost|127\.0\.0\.1/.test(origin);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="card modal col" style={{ gap: 14 }} onClick={(e) => e.stopPropagation()}>
        <div className="eyebrow">Solana Blink</div>
        <h3 style={{ fontSize: 22 }}>Share “Vouch for {name}”</h3>
        <p className="note">
          A Blink turns this vouch into a link: friends open it in X, WhatsApp or any Blink-aware wallet and vouch in one tap. First-time vouchers get a small tUSDC devnet gift in the same transaction.
        </p>
        <div className="row wrap">
          <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">WhatsApp</a>
          <a className="btn ghost" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Post on X</a>
          <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(blink)}>Copy link</button>
          <Link className="btn ghost" href={`/blink?circle=${circle}&member=${member}`}>Preview Blink</Link>
          <a className="btn ghost" href={dial} target="_blank" rel="noreferrer">Open in dial.to</a>
        </div>
        <div className="note mono" style={{ wordBreak: "break-all" }}>{action}</div>
        {local && <p className="note warn-box" style={{ background: "var(--warn-bg)", color: "var(--warn)" }}>Running on localhost: dial.to and X can only unfurl the Blink once the app is publicly hosted. “Preview Blink” runs the same Action API inside the app.</p>}
      </div>
    </div>
  );
}
