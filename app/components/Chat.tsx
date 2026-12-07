"use client";
// Gün chat: members talk and the host pins announcements (where we meet,
// "bring börek", "pay by Friday"). Every message is a signed memo on Solana.
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChainState, CircleView } from "@/lib/chain";
import type { ChatMsg } from "@/lib/chat";
import { useActor } from "@/lib/actor";
import { chatIxs } from "@/lib/clientIx";
import { Avatar, nameOf } from "./Bits";

const ago = (t: number) => {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(t).toLocaleDateString();
};

export function GunChat({ circle: c, state: s }: { circle: CircleView; state: ChainState }) {
  const { actor } = useActor();
  const me = actor?.publicKey.toBase58();
  const [msgs, setMsgs] = useState<ChatMsg[] | null>(null);
  const [hosts, setHosts] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [announce, setAnnounce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const personaMembers = c.members.filter((w) => s.people[w] && s.kinds?.[w] !== "agent" && w !== me);
  const meMember = !!me && c.members.includes(me);
  const [as, setAs] = useState<string>("");
  const who = as || (meMember ? me! : personaMembers[0] ?? "");
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(
    async (fresh = false) => {
      const r = await fetch(`/api/chat?circle=${c.id}${fresh ? "&fresh=1" : ""}`);
      if (!r.ok) return;
      const j = await r.json();
      setMsgs(j.messages);
      setHosts(j.hosts);
    },
    [c.id]
  );
  useEffect(() => {
    load();
    const t = setInterval(() => load(), 12000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [msgs?.length]);

  async function post() {
    const t = text.trim();
    if (!t || !who) return;
    setBusy(true);
    setErr("");
    try {
      if (who === me && actor) await actor.send(chatIxs(actor.publicKey, c, t, announce && hosts.includes(me!)));
      else {
        const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ as: s.people[who], circle: c.id, text: t, announce }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
      }
      setText("");
      setAnnounce(false);
      await load(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const pinned = [...(msgs ?? [])].reverse().find((m) => m.announce && m.host);
  const canAnnounce = hosts.includes(who);
  return (
    <div className="card pad chat">
      <div className="row between">
        <div>
          <div className="eyebrow">Gün chat</div>
          <b>Members talk here; the host pins announcements</b>
        </div>
        <span className="note">{msgs ? `${msgs.length} message${msgs.length === 1 ? "" : "s"} on devnet` : "…"}</span>
      </div>
      {pinned && (
        <div className="chat-pin">
          <span className="chip gold-chip">📣 Host announcement</span>
          <p>{pinned.text}</p>
          <span className="note">
            {pinned.name} · {ago(pinned.at)}
          </span>
        </div>
      )}
      <div className="chat-list" ref={box}>
        {msgs === null && <span className="note">Reading messages from devnet…</span>}
        {msgs?.length === 0 && <span className="note">No messages yet. Say hi, or agree on where you meet.</span>}
        {msgs?.map((m) => (
          <div key={m.sig + m.text} className={`chat-msg ${m.from === me ? "mine" : ""} ${m.announce && m.host ? "ann" : ""}`}>
            <Avatar name={m.name} size="sm" />
            <div className="col" style={{ gap: 2, minWidth: 0 }}>
              <span className="note">
                <b>{m.name}</b>
                {m.host ? " · host" : ""} · {ago(m.at)}
              </span>
              <span className="chat-text">{m.text}</span>
            </div>
          </div>
        ))}
      </div>
      {meMember || personaMembers.length ? (
        <div className="col" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 8 }}>
            {(personaMembers.length > 0 || !meMember) && (
              <select className="input" style={{ width: 150, flex: "none" }} value={who} onChange={(e) => setAs(e.target.value)} aria-label="Post as">
                {meMember && <option value={me}>You</option>}
                {personaMembers.map((w) => (
                  <option key={w} value={w}>
                    as {nameOf(s, w)}
                  </option>
                ))}
              </select>
            )}
            <input className="input" placeholder={canAnnounce && announce ? "Announcement for the whole gün" : "Write a message"} maxLength={280} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && post()} />
            <button className="btn" disabled={busy || !text.trim()} onClick={post}>
              {busy ? <span className="spinner" /> : null} Send
            </button>
          </div>
          {canAnnounce && (
            <label className="note row" style={{ gap: 6 }}>
              <input type="checkbox" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} /> Pin as host announcement
            </label>
          )}
          {err && <div className="warn-box">{err}</div>}
        </div>
      ) : (
        <p className="note">Only members can post. Join the gün to chat.</p>
      )}
    </div>
  );
}
