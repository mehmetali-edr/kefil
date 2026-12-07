"use client";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

export function useQr(text: string) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    if (!text) return;
    QRCode.toString(text, { type: "svg", margin: 1, color: { dark: "#1b100d", light: "#f6e7cf" } }).then(setSvg).catch(() => setSvg(""));
  }, [text]);
  return svg;
}

export function ShareRow({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row wrap" style={{ gap: 8 }}>
      <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noreferrer">
        WhatsApp
      </a>
      <a className="btn ghost" href={`https://x.com/intent/post?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noreferrer">
        X
      </a>
      <button
        className="btn ghost"
        onClick={() => {
          navigator.clipboard?.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? "Copied ✓" : "Copy link"}
      </button>
    </div>
  );
}

/** Invite to a gün: link + QR, WhatsApp-friendly. */
export function InviteModal({ circle, name, onClose }: { circle: number; name: string; onClose: () => void }) {
  const url = typeof window !== "undefined" ? `${location.origin}/join/${circle}` : "";
  const svg = useQr(url);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="card modal col" style={{ gap: 14, alignItems: "center", textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
        <div className="eyebrow">Invite to the gün</div>
        <h3 style={{ fontSize: 22 }}>{name}</h3>
        <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="note">Scan or tap the link: friends see the calendar, the members and their stake, then join in one tap, with or without a wallet.</p>
        <ShareRow url={url} text={`Join our gün "${name}" on Kefil:`} />
        <div className="note mono" style={{ wordBreak: "break-all" }}>
          {url}
        </div>
      </div>
    </div>
  );
}

/** "Vouch for me": a link friends open to vouch for you (the vouch Blink). */
export function VouchForMe({ circle, member, name }: { circle: number; member: string; name: string }) {
  const url = typeof window !== "undefined" ? `${location.origin}/blink?circle=${circle}&member=${member}` : "";
  const svg = useQr(url);
  return (
    <div className="col vouch-me" style={{ gap: 10 }}>
      <div className="row" style={{ gap: 12 }}>
        <div className="qr small" dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="note">
          Send this to people who trust you. Each vouch raises your trust score, which moves you earlier in the payout order and can make up for a small
          stake.
        </p>
      </div>
      <ShareRow url={url} text={`I'm joining a savings circle on Kefil. Vouch for ${name}:`} />
    </div>
  );
}
