import { useEffect, useState } from "react";
async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin", ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({ error: "Unreadable response." }));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}
type Log = { id:string; conversation_id:string; user_id:string|null; user_message:string; assistant_message:string; model_name:string; created_at:string; username:string|null; display_name:string|null; email:string|null };
export default function CircloAIAdmin() {
  const [enabled,setEnabled]=useState(true),[guidance,setGuidance]=useState(""),[knowledge,setKnowledge]=useState(""),[dailyLimit,setDailyLimit]=useState(50);
  const [logs,setLogs]=useState<Log[]>([]),[q,setQ]=useState(""),[reason,setReason]=useState("");
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  async function load(search="") {
    setLoading(true);setError("");
    try { const params=new URLSearchParams();if(search.trim())params.set("q",search.trim());
      const data=await api<{enabled:boolean;guidance:string;knowledge:string;dailyLimit:number;logs:Log[]}>("/api/admin/ai?"+params.toString());
      setEnabled(data.enabled);setGuidance(data.guidance);setKnowledge(data.knowledge);setDailyLimit(data.dailyLimit||50);setLogs(data.logs||[]);
    } catch(e) { setError(e instanceof Error?e.message:"Could not load Circlo AI settings."); }
    finally { setLoading(false); }
  }
  useEffect(()=>{void load();},[]);
  async function save() {
    if(reason.trim().length<8){setError("Enter an audit reason of at least 8 characters.");return;}
    setSaving(true);setError("");setNotice("");
    try { await api("/api/admin/ai",{method:"PATCH",body:JSON.stringify({enabled,guidance,knowledge,dailyLimit,reason})});setNotice("Circlo AI settings saved.");setReason(""); }
    catch(e){setError(e instanceof Error?e.message:"Could not save AI settings.");}
    finally{setSaving(false);}
  }
  return <section className="ops-admin">
    <div className="ops-head"><div><h2>Circlo AI</h2><p>Control the public assistant, give it approved Circlo knowledge and review its questions and answers.</p></div><button onClick={()=>void load(q)} disabled={loading}>Refresh</button></div>
    {error&&<p className="admin-error" role="alert">{error}</p>}{notice&&<p className="admin-success" role="status">{notice}</p>}
    <div className="ops-editor">
      <h3>Assistant controls</h3>
      <label style={{display:"flex",alignItems:"center",gap:10}}><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Enable Circlo AI on the public website</label>
      <label>Daily message limit per account<input type="number" min="1" max="10000" step="1" value={dailyLimit} onChange={e=>setDailyLimit(Math.max(1,Math.min(10000,Number(e.target.value)||1)))}/></label>
      <label>Owner instructions<textarea rows={5} maxLength={6000} value={guidance} onChange={e=>setGuidance(e.target.value)} placeholder="How should Circlo AI behave? Tone, answer format, support steps, escalation rules…"/></label>
      <small>{guidance.length}/6000 characters</small>
      <label>Approved Circlo knowledge<textarea rows={8} maxLength={12000} value={knowledge} onChange={e=>setKnowledge(e.target.value)} placeholder="Add confirmed app features, policies, how-to instructions, business details, pricing and support information. Avoid passwords, API keys and private customer information."/></label>
      <small>{knowledge.length}/12000 characters</small>
      <label>Audit reason<textarea rows={2} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Why are you changing the assistant's instructions? (minimum 8 characters)"/></label>
      <button disabled={saving} onClick={()=>void save()}>{saving?"Saving…":"Save AI settings"}</button>
    </div>
    <div className="ops-editor">
      <div className="ops-head"><div><h3>Questions and answers</h3><p>Recent public conversations. Visitors are told their chats may be reviewed by administrators.</p></div></div>
      <form className="people-admin-filters" onSubmit={e=>{e.preventDefault();void load(q);}}><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search questions, answers or username"/><button>Search</button></form>
      {loading?<p>Loading AI conversations…</p>:logs.length===0?<p>No Circlo AI conversations found.</p>:logs.map(item=><article className="people-admin-row" key={item.id}>
        <div className="people-admin-row-title"><strong>{item.display_name||item.username||"Guest visitor"}</strong><span className="people-status">{item.created_at}</span></div>
        <p>{item.email||item.username||"Not signed in"} · Model: {item.model_name}</p>
        <details><summary>View question and answer</summary><p><strong>Question</strong></p><p style={{whiteSpace:"pre-wrap"}}>{item.user_message}</p><p><strong>Circlo AI answer</strong></p><p style={{whiteSpace:"pre-wrap"}}>{item.assistant_message}</p></details>
      </article>)}
    </div>
  </section>;
}
