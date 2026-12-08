"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Note = { id: string; circle: number; circleName: string; kind: string; text: string; at: number };
const ICON: Record<string, string> = { reminder: "🔔", grace: "⏰", default: "⚠️", payout: "💰", recovered: "↺", completed: "🏁" };
const KEY = "kefil-notes-read";

export function Bell() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [tg, setTg] = useState(false);
  const [open, setOpen] = useState(false);
  const [readAt, setReadAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReadAt(Number(localStorage.getItem(KEY) || 0));
    let alive = true;
    const load = () =>
      fetch("/api/notifications")
        .then((r) => r.json())
        .then((j) => {
          if (!alive) return;
          setNotes(j.notes ?? []);
          setTg(!!j.telegram);
        })
        .catch(() => {});
    load();
    const id = setInterval(load, 8000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const unread = notes.filter((n) => n.at > readAt).length;
  const toggle = () => {
    setOpen((o) => !o);
    const t = Date.now();
    localStorage.setItem(KEY, String(t));
    setReadAt(t);
  };

  return (
    <div className="bell" ref={box}>
      <button className="btn ghost sm bell-btn" onClick={toggle} aria-label={`Notifications${unread ? `, ${unread} new` : ""}`}>
        <svg viewBox="0 0 24 24" aria-hidden className="bell-ic-svg"><path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" /></svg>
        {unread > 0 && <span className="bell-n">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="bell-pop card">
          <div className="row between" style={{ marginBottom: 8 }}>
            <b>Collection agent</b>
            <span className="note">{tg ? "also sent to Telegram" : "in-app feed · Telegram off"}</span>
          </div>
          {!notes.length && <p className="note">No notifications yet. Reminders, catch-up offers, payouts and defaults show up here.</p>}
          <div className="bell-list">
            {notes.map((n) => (
              <Link key={n.id} href={`/circle/${n.circle}`} className={`bell-item ${n.at > readAt ? "new" : ""}`} onClick={() => setOpen(false)}>
                <span className="bell-ic">{ICON[n.kind] ?? "•"}</span>
                <span style={{ minWidth: 0 }}>
                  <span className="note">
                    {n.circleName} · {new Date(n.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  <br />
                  {n.text}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
