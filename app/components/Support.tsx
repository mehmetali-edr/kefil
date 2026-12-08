"use client";
// Floating live-support chat on every page: an AI assistant that knows Kefil
// and reads the asker's own circles on-chain, with a hand-off to a human.
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useActor } from "@/lib/actor";

type Msg = { role: "user" | "bot"; text: string; ticket?: boolean };
const QUICK = ["Why was I marked late?", "What's my status?", "Vouch vs insure?", "How do I get test money?", "How does auto-pay work?"];
const HELLO: Msg = { role: "bot", text: "Hi! I'm Kefil's support assistant. I can read your circles on-chain, so ask me anything: joining, stakes, deadlines, late payments, auto-pay. A human is one tap away." };

export function Support() {
  const path = usePathname();
  const { actor } = useActor();
  const wallet = actor?.publicKey.toBase58();
  const circle = Number(path.match(/^\/(?:circle|join)\/(\d+)/)?.[1]) || undefined;
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([HELLO]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [human, setHuman] = useState(false);
  const [contact, setContact] = useState("");
  const [issue, setIssue] = useState("");
  const [source, setSource] = useState<"ai" | "rules" | "">("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [msgs, busy, human]);

  const ask = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const next: Msg[] = [...msgs, { role: "user", text: question }];
    setMsgs(next);
    setText("");
    setBusy(true);
    try {
      const r = await fetch("/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next.filter((m) => m !== HELLO && !m.ticket), wallet, circle }),
      });
      const j = await r.json();
      setMsgs((m) => [...m, { role: "bot", text: j.reply ?? j.error ?? "Sorry, something went wrong." }]);
      setSource(j.source ?? "");
      if (j.handoff) {
        setHuman(true);
        setIssue((x) => x || question);
      }
    } catch {
      setMsgs((m) => [...m, { role: "bot", text: "I couldn't reach the server. Try again, or talk to a human." }]);
    } finally {
      setBusy(false);
    }
  };

  const sendTicket = async () => {
    if (!issue.trim() || busy) return;
    setBusy(true);
    try {
      const r = await fetch("/api/support", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ticket: { contact, text: issue }, messages: msgs.filter((m) => m !== HELLO && !m.ticket), wallet, circle, page: path }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setMsgs((m) => [
        ...m,
        { role: "bot", ticket: true, text: `Ticket ${j.ticket.id} is open. A person from the Kefil team will get back to you${contact ? ` at ${contact}` : ""}. Your wallet and circle status are attached, so you don't need to explain them again.` },
      ]);
      setHuman(false);
      setIssue("");
    } catch (e) {
      setMsgs((m) => [...m, { role: "bot", text: (e as Error).message || "Couldn't open the ticket." }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {open && (
        <div className="support-panel card" role="dialog" aria-label="Kefil live support">
          <div className="support-head">
            <span className="support-av">K</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>Kefil support</b>
              <div className="note">
                <span className="online" /> AI assistant · humans on call
                {wallet ? ` · reading ${wallet.slice(0, 4)}…` : ""}
              </div>
            </div>
            <button className="icon-btn" aria-label="Close support" onClick={() => setOpen(false)}>
              ✕
            </button>
          </div>
          <div className="support-log" ref={box}>
            {msgs.map((m, i) => (
              <div key={i} className={`bubble b-${m.role} ${m.ticket ? "ticket" : ""}`}>
                {m.text}
              </div>
            ))}
            {busy && (
              <div className="bubble b-bot typing">
                <i />
                <i />
                <i />
              </div>
            )}
            {msgs.length === 1 && (
              <div className="support-quick">
                {QUICK.map((q) => (
                  <button key={q} className="chip" onClick={() => ask(q)}>
                    {q}
                  </button>
                ))}
              </div>
            )}
            {human && (
              <div className="handoff card">
                <b>Talk to a human</b>
                <p className="note">We attach your wallet, your circles&apos; on-chain status and this chat to the ticket.</p>
                <input className="input" placeholder="E-mail or Telegram (optional)" value={contact} onChange={(e) => setContact(e.target.value)} />
                <textarea className="input" rows={3} placeholder="What went wrong?" value={issue} onChange={(e) => setIssue(e.target.value)} />
                <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
                  <button className="btn ghost sm" onClick={() => setHuman(false)}>
                    Cancel
                  </button>
                  <button className="btn sm" disabled={busy || !issue.trim()} onClick={sendTicket}>
                    Open ticket
                  </button>
                </div>
              </div>
            )}
          </div>
          <form
            className="support-input"
            onSubmit={(e) => {
              e.preventDefault();
              ask(text);
            }}
          >
            <input className="input" placeholder="Ask anything… (Türkçe de olur)" value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn sm" disabled={busy || !text.trim()}>
              Send
            </button>
          </form>
          <div className="support-foot">
            <button className="linkish" onClick={() => setHuman(true)}>
              👤 Talk to a human
            </button>
            <span className="note">{source === "ai" ? "Answered by AI from on-chain data" : source === "rules" ? "Answered from on-chain data" : "Devnet · test money only"}</span>
          </div>
        </div>
      )}
      <button className={`support-fab ${open ? "on" : ""}`} onClick={() => setOpen((o) => !o)} aria-label="Live support">
        {open ? "✕" : <>💬 <span>Live support</span></>}
        {!open && <i className="pulse" />}
      </button>
    </>
  );
}
