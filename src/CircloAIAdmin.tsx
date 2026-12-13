import { useEffect, useState } from "react";
async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin", ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({ error: "Unreadable response." }));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}
type Log = { id:string; conversation_id:string; user_id:string|null; user_message:string; assistant_message:string; model_name:string; created_at:string; username:string|null; display_name:string|null; email:string|null };
type Settings = {
  enabled:boolean; dailyLimit:number; guidance:string; responseRules:string; knowledge:string; personality:string;
  tone:string; languageMode:string; preferredLanguage:string; responseLength:string; speedMode:string;
  temperature:number; multilingual:boolean; imageUnderstanding:boolean; generalQuestions:boolean; greetingReplies:boolean;
};
const defaults:Settings={enabled:true,dailyLimit:50,guidance:"",responseRules:"",knowledge:"",personality:"",tone:"friendly",languageMode:"same",preferredLanguage:"",responseLength:"short",speedMode:"fast",temperature:0.25,multilingual:true,imageUnderstanding:true,generalQuestions:true,greetingReplies:true};
export default function CircloAIAdmin() {
  const [settings,setSettings]=useState<Settings>(defaults);
  const [logs,setLogs]=useState<Log[]>([]),[q,setQ]=useState(""),[reason,setReason]=useState("");
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  function update<K extends keyof Settings>(key:K,value:Settings[K]){setSettings(current=>({...current,[key]:value}));}
  async function load(search="") {
    setLoading(true);setError("");
    try {
      const params=new URLSearchParams();if(search.trim())params.set("q",search.trim());
      const data=await api<{settings:Settings;logs:Log[]}>("/api/admin/ai?"+params.toString());
      setSettings({...defaults,...data.settings});setLogs(data.logs||[]);
    } catch(e) { setError(e instanceof Error?e.message:"Could not load Circlo AI settings."); }
    finally { setLoading(false); }
  }
  useEffect(()=>{void load();},[]);
  async function save() {
    if(reason.trim().length<8){setError("Enter an audit reason of at least 8 characters.");return;}
    setSaving(true);setError("");setNotice("");
    try { await api("/api/admin/ai",{method:"PATCH",body:JSON.stringify({...settings,reason})});setNotice("All Circlo AI controls have been saved.");setReason(""); }
    catch(e){setError(e instanceof Error?e.message:"Could not save AI settings.");}
    finally{setSaving(false);}
  }
  const fieldStyle={display:"grid",gap:7};
  return <section className="ops-admin">
    <div className="ops-head"><div><h2>Circlo AI Control Centre</h2><p>Manage the assistant's behaviour, response style, language, speed, knowledge and available capabilities. Safety protections remain enforced by the server.</p></div><button onClick={()=>void load(q)} disabled={loading}>Refresh</button></div>
    {error&&<p className="admin-error" role="alert">{error}</p>}{notice&&<p className="admin-success" role="status">{notice}</p>}
    <div className="ops-editor">
      <h3>Availability and usage</h3>
      <label style={{display:"flex",alignItems:"center",gap:10}}><input type="checkbox" checked={settings.enabled} onChange={e=>update("enabled",e.target.checked)}/> Enable Circlo AI for members</label>
      <label style={fieldStyle}>Daily message limit per account<input type="number" min="1" max="10000" step="1" value={settings.dailyLimit} onChange={e=>update("dailyLimit",Math.max(1,Math.min(10000,Number(e.target.value)||1)))}/></label>
    </div>
    <div className="ops-editor">
      <h3>Personality and behaviour</h3>
      <label style={fieldStyle}>Assistant tone<select value={settings.tone} onChange={e=>update("tone",e.target.value)}><option value="friendly">Friendly and helpful</option><option value="professional">Professional</option><option value="casual">Casual and conversational</option><option value="warm">Warm and supportive</option><option value="direct">Direct and straight to the point</option></select></label>
      <label style={fieldStyle}>Response length<select value={settings.responseLength} onChange={e=>update("responseLength",e.target.value)}><option value="short">Short — quick mobile answers</option><option value="balanced">Balanced — normal detail</option><option value="detailed">Detailed — explain more fully</option></select></label>
      <label style={fieldStyle}>Reply speed<select value={settings.speedMode} onChange={e=>update("speedMode",e.target.value)}><option value="fast">Fast — prioritise quick replies</option><option value="balanced">Balanced — speed and detail</option><option value="thorough">Thorough — allow longer answers</option></select></label>
      <label style={fieldStyle}>Creativity / variation <span>{settings.temperature.toFixed(2)}</span><input type="range" min="0" max="1" step="0.05" value={settings.temperature} onChange={e=>update("temperature",Number(e.target.value))}/><small>Lower values are more consistent; higher values allow more varied wording.</small></label>
      <label style={fieldStyle}>Personality description<textarea rows={3} maxLength={2000} value={settings.personality} onChange={e=>update("personality",e.target.value)} placeholder="Describe the assistant's character, greeting style and how it should treat members."/></label>
      <label style={fieldStyle}>Owner instructions<textarea rows={6} maxLength={6000} value={settings.guidance} onChange={e=>update("guidance",e.target.value)} placeholder="Write exact rules for how Circlo AI should behave, answer questions, handle support and escalate uncertain issues."/></label>
      <small>{settings.guidance.length}/6000 characters</small>
      <label style={fieldStyle}>Answer rules and formatting<textarea rows={5} maxLength={6000} value={settings.responseRules} onChange={e=>update("responseRules",e.target.value)} placeholder="Set how answers should be structured, when to use examples or bullet points, how to handle unclear questions and when to refer members to support."/></label>
      <small>{settings.responseRules.length}/6000 characters. These instructions cannot override platform safety rules.</small>
    </div>
    <div className="ops-editor">
      <h3>Languages and knowledge</h3>
      <label style={{display:"flex",alignItems:"center",gap:10}}><input type="checkbox" checked={settings.multilingual} onChange={e=>update("multilingual",e.target.checked)}/> Enable multilingual understanding and replies</label>
      <label style={fieldStyle}>Language behaviour<select value={settings.languageMode} onChange={e=>update("languageMode",e.target.value)}><option value="same">Detect automatically and reply in the member's language</option><option value="english">Always reply in English</option><option value="preferred">Use my selected language</option></select></label>
      <label style={fieldStyle}>Preferred reply language<input maxLength={80} value={settings.preferredLanguage} onChange={e=>update("preferredLanguage",e.target.value)} placeholder="e.g. English, Nigerian Pidgin, Yoruba"/></label>
      <label style={{display:"flex",alignItems:"center",gap:10}}><input type="checkbox" checked={settings.generalQuestions} onChange={e=>update("generalQuestions",e.target.checked)}/> Answer general questions beyond Circlo</label>
      <label style={{display:"flex",alignItems:"center",gap:10}}><input type="checkbox" checked={settings.greetingReplies} onChange={e=>update("greetingReplies",e.target.checked)}/> Respond naturally to greetings and small talk</label>
      <label style={fieldStyle}>Approved Circlo knowledge<textarea rows={9} maxLength={12000} value={settings.knowledge} onChange={e=>update("knowledge",e.target.value)} placeholder="Add confirmed app features, policies, how-to instructions, business details, pricing and support information. Never add passwords, API keys or private customer information."/></label>
      <small>{settings.knowledge.length}/12000 characters</small>
    </div>
    <div className="ops-editor">
      <h3>Capabilities and safeguards</h3>
      <label style={{display:"flex",alignItems:"center",gap:10}}><input type="checkbox" checked={settings.imageUnderstanding} onChange={e=>update("imageUnderstanding",e.target.checked)}/> Allow image and screenshot understanding</label>
      <p>Safety rules are always active and cannot be disabled here. Circlo AI must not request passwords, one-time codes, payment PINs or private credentials, invent transactions or app features, or help with abuse, fraud or privacy violations.</p>
      <label style={fieldStyle}>Audit reason<textarea rows={2} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Why are you changing the assistant? (minimum 8 characters)"/></label>
      <button disabled={saving||loading} onClick={()=>void save()}>{saving?"Saving…":"Save all AI controls"}</button>
    </div>
    <div className="ops-editor">
      <div className="ops-head"><div><h3>Member questions and answers</h3><p>Recent public conversations. Members are told their chats may be reviewed by administrators.</p></div></div>
      <form className="people-admin-filters" onSubmit={e=>{e.preventDefault();void load(q);}}><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search questions, answers or username"/><button>Search</button></form>
      {loading?<p>Loading AI conversations…</p>:logs.length===0?<p>No Circlo AI conversations found.</p>:logs.map(item=><article className="people-admin-row" key={item.id}>
        <div className="people-admin-row-title"><strong>{item.display_name||item.username||"Guest visitor"}</strong><span className="people-status">{item.created_at}</span></div>
        <p>{item.email||item.username||"Not signed in"} · {item.model_name}</p>
        <details><summary>View question and answer</summary><p><strong>Question</strong></p><p style={{whiteSpace:"pre-wrap"}}>{item.user_message}</p><p><strong>Circlo AI answer</strong></p><p style={{whiteSpace:"pre-wrap"}}>{item.assistant_message}</p></details>
      </article>)}
    </div>
  </section>;
}
