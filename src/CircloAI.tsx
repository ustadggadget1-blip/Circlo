import { useRef, useState } from "react";

type ChatMessage = { role: "user" | "assistant"; content: string };
async function sendMessage(message: string, conversationId: string): Promise<{ answer: string; conversationId: string }> {
  const response = await fetch("/api/ai/chat", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, conversationId })
  });
  const data = await response.json().catch(() => ({ error: "Circlo AI returned an unreadable response." }));
  if (!response.ok) throw new Error(data.error || "Circlo AI could not answer.");
  return data;
}
export default function CircloAI({ embedded = false, onBack }: { embedded?: boolean; onBack?: () => void }) {
  const [open, setOpen] = useState(embedded);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string>(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const history = useRef<HTMLDivElement | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const question = draft.trim();
    if (!question || busy) return;
    setDraft(""); setError(""); setBusy(true);
    setMessages(items => [...items, { role: "user", content: question }]);
    try {
      const result = await sendMessage(question, conversationId);
      setConversationId(result.conversationId || conversationId);
      setMessages(items => [...items, { role: "assistant" as const, content: result.answer }].slice(-40));
      requestAnimationFrame(() => history.current?.scrollTo({ top: history.current.scrollHeight, behavior: "smooth" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Circlo AI is temporarily unavailable.");
    } finally { setBusy(false); }
  }
  return <div className={"circlo-ai-root "+(embedded ? "circlo-ai-embedded" : "")}>
    {(embedded || open) && <section className="circlo-ai-window" role="dialog" aria-label="Chat with Circlo AI">
      <header className="circlo-ai-head">
        {embedded && <button type="button" className="circlo-ai-back" onClick={onBack} aria-label="Back to messages">← <span>Back to messages</span></button>}
        <span className="circlo-ai-avatar">✦</span>
        <span className="circlo-ai-title"><strong>Circlo AI</strong><small>Ask me about Circlo or anything else</small></span>
        {!embedded && <button type="button" aria-label="Close Circlo AI" onClick={() => setOpen(false)}>×</button>}
      </header>
      <div className="circlo-ai-history" ref={history} aria-live="polite">
        {messages.length === 0 && <div className="circlo-ai-welcome"><strong>Hello! I’m Circlo AI.</strong><p>I can help explain Circlo, guide you through its features, and answer general questions. What would you like to know?</p></div>}
        {messages.map((m, i) => <div key={i} className={"circlo-ai-bubble "+(m.role === "user" ? "is-user" : "is-ai")}><small>{m.role === "user" ? "You" : "Circlo AI"}</small><p>{m.content}</p></div>)}
        {busy && <div className="circlo-ai-bubble is-ai"><small>Circlo AI</small><p className="circlo-ai-thinking">Thinking…</p></div>}
        {error && <p className="circlo-ai-error" role="alert">{error}</p>}
      </div>
      <p className="circlo-ai-privacy">Chats may be reviewed by Circlo administrators to improve support and safety. Do not share passwords, OTPs, payment PINs or other secrets.</p>
      <form className="circlo-ai-compose" onSubmit={submit}>
        <textarea aria-label="Message Circlo AI" value={draft} onChange={e => setDraft(e.target.value)} placeholder="Message Circlo AI…" maxLength={4000} rows={1} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(e as any); } }} />
        <button type="submit" disabled={!draft.trim() || busy} aria-label="Send message">{busy ? "…" : "➤"}</button>
      </form>
    </section>}
    {!embedded && <button className={"circlo-ai-launch "+(open ? "is-open" : "")} type="button" onClick={() => setOpen(v => !v)} aria-label={open ? "Close Circlo AI chat" : "Open Circlo AI chat"}>
      {open ? "×" : <><span>✦</span><b>Circlo AI</b></>}
    </button>}
  </div>;
}
