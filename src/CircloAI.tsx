import { useEffect, useRef, useState } from "react";

type ChatMessage = { role: "user" | "assistant"; content: string };
type ImageAttachment = { dataUrl: string; name: string };
async function sendMessage(message: string, conversationId: string, image?: string): Promise<{ answer: string; conversationId: string }> {
  const response = await fetch("/api/ai/chat", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, conversationId, image })
  });
  const data = await response.json().catch(() => ({ error: "Circlo AI returned an unreadable response." }));
  if (!response.ok) throw new Error(data.error || "Circlo AI could not answer.");
  return data;
}
export default function CircloAI({ embedded = false, onBack }: { embedded?: boolean; onBack?: () => void }) {
  const root = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const updateHeight = () => root.current?.style.setProperty("--circlo-viewport-height", `${viewport.height}px`);
    updateHeight();
    viewport.addEventListener("resize", updateHeight);
    viewport.addEventListener("scroll", updateHeight);
    return () => { viewport.removeEventListener("resize", updateHeight); viewport.removeEventListener("scroll", updateHeight); };
  }, []);
  const [open, setOpen] = useState(embedded);
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<ImageAttachment | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string>(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const history = useRef<HTMLDivElement | null>(null);
  const imagePicker = useRef<HTMLInputElement | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const question = draft.trim();
    if ((!question && !attachment) || busy) return;
    const submittedAttachment = attachment;
    const userText = question || "Please read this image and help me understand it.";
    setDraft(""); setAttachment(null); setError(""); setBusy(true);
    setMessages(items => [...items, { role: "user", content: (submittedAttachment ? "📷 Image attached: " + submittedAttachment.name + "\n" : "") + userText }]);
    try {
      const result = await sendMessage(userText, conversationId, submittedAttachment?.dataUrl);
      setConversationId(result.conversationId || conversationId);
      setMessages(items => [...items, { role: "assistant" as const, content: result.answer }].slice(-40));
      requestAnimationFrame(() => history.current?.scrollTo({ top: history.current.scrollHeight, behavior: "smooth" }));
    } catch (e) {
      if (submittedAttachment) setAttachment(submittedAttachment);
      setError(e instanceof Error ? e.message : "Circlo AI is temporarily unavailable.");
    } finally { setBusy(false); }
  }
  return <div ref={root} className={"circlo-ai-root "+(embedded ? "circlo-ai-embedded" : "")}>
    {(embedded || open) && <section className="circlo-ai-window" role="dialog" aria-label="Chat with Circlo AI">
      <header className="circlo-ai-head">
        {embedded && <button type="button" className="circlo-ai-back circlo-ai-back-visible" onClick={onBack} aria-label="Back to messages">←</button>}
        <span className="circlo-ai-avatar">✦</span>
        <span className="circlo-ai-title"><strong>Circlo AI</strong><small>Ask me about Circlo or anything else</small></span>
        {!embedded && <button type="button" aria-label="Close Circlo AI" onClick={() => setOpen(false)}>×</button>}
      </header>
      <div className="circlo-ai-history" ref={history} aria-live="polite">
        {messages.length === 0 && <div className="circlo-ai-welcome"><strong>Hello! I’m Circlo AI.</strong><p>Your Circlo guide and everyday assistant. Ask about the platform, account appeals, safety, or anything else. Paste a message or attach a screenshot and I’ll help you write a clear, thoughtful reply.</p></div>}
        {messages.map((m, i) => <div key={i} className={"circlo-ai-bubble "+(m.role === "user" ? "is-user" : "is-ai")}><small>{m.role === "user" ? "You" : "Circlo AI"}</small><p>{m.content}</p></div>)}
        {busy && <div className="circlo-ai-bubble is-ai"><small>Circlo AI</small><p className="circlo-ai-thinking">Thinking…</p></div>}
        {error && <p className="circlo-ai-error" role="alert">{error}</p>}
        <p className="circlo-ai-privacy">Chats may be reviewed by Circlo administrators to improve support and safety. Do not share passwords, OTPs, payment PINs or other secrets.</p>
      </div>
      <form className="circlo-ai-compose" onSubmit={submit}>
        {attachment && <div className="circlo-ai-attachment"><img src={attachment.dataUrl} alt="Selected message screenshot"/><span>{attachment.name}</span><button type="button" onClick={() => setAttachment(null)} aria-label="Remove image">×</button></div>}
        <div className="circlo-ai-compose-row"><input ref={imagePicker} className="circlo-ai-file-input" type="file" accept="image/png,image/jpeg,image/webp" aria-label="Choose screenshot" onChange={e => { const input=e.currentTarget; const file=input.files?.[0]; if(!file)return; if(file.size>3*1024*1024){setError("Please choose an image smaller than 3 MB.");input.value="";return;} const reader=new FileReader(); reader.onload=()=>{if(typeof reader.result==="string"){setAttachment({dataUrl:reader.result,name:file.name});setError("");}}; reader.onerror=()=>setError("Could not read that image. Please try another one.");reader.readAsDataURL(file);input.value="";}}/><button type="button" className="circlo-ai-attach-button" onClick={() => imagePicker.current?.click()} aria-label="Attach screenshot or image">＋ <span>Attach screenshot</span></button>
        <textarea aria-label="Message Circlo AI" value={draft} onChange={e => setDraft(e.target.value)} placeholder="Ask anything, or paste a message to get a reply…" maxLength={4000} rows={1} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(e as any); } }} />
        <button type="submit" disabled={(!draft.trim() && !attachment) || busy} aria-label="Send message">{busy ? "…" : "➤"}</button>
      </div>
      </form>
    </section>}
    {!embedded && <button className={"circlo-ai-launch "+(open ? "is-open" : "")} type="button" onClick={() => setOpen(v => !v)} aria-label={open ? "Close Circlo AI chat" : "Open Circlo AI chat"}>
      {open ? "×" : <><span>✦</span><b>Circlo AI</b></>}
    </button>}
  </div>;
}
