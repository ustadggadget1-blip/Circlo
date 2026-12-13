import { useEffect, useState } from "react";

type Incident = {
 id:string;source:string;severity:string;status:string;user_id:string|null;route:string;method:string;
 response_status:number|null;message:string;ip_hash:string|null;user_agent_hash:string|null;metadata_json:string;
 created_at:string;updated_at:string;resolved_at:string|null;username:string|null;display_name:string|null;
};
type SecurityEvent = {id:string;user_id:string|null;event_type:string;ip_hash:string|null;user_agent_hash:string|null;metadata_json:string;created_at:string;username:string|null;display_name:string|null};
type Metrics = {activeIncidents:number;highPriority:number;errorsLast24Hours:number;deniedAdminAccessLast24Hours:number;incidentsLast24Hours:number};
async function api<T>(url:string,options:RequestInit={}):Promise<T>{
 const response=await fetch(url,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const data=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
 if(!response.ok)throw new Error(data.error||"Request failed.");
 return data as T;
}
function safeJson(value:string){try{return JSON.parse(value||"{}");}catch{return {unparsed:value};}}
function short(value:string|null){return value?value.slice(0,14)+"…":"Not recorded";}
export default function SecurityAdmin(){
 const [incidents,setIncidents]=useState<Incident[]>([]),[events,setEvents]=useState<SecurityEvent[]>([]);
 const [metrics,setMetrics]=useState<Metrics>({activeIncidents:0,highPriority:0,errorsLast24Hours:0,deniedAdminAccessLast24Hours:0,incidentsLast24Hours:0});
 const [status,setStatus]=useState("all"),[source,setSource]=useState("all"),[q,setQ]=useState(""),[reason,setReason]=useState("");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[tab,setTab]=useState<"incidents"|"events">("incidents");
 async function load(){
  setLoading(true);setError("");
  try{const p=new URLSearchParams({status,source,q:q.trim()});const data=await api<{metrics:Metrics;incidents:Incident[];securityEvents:SecurityEvent[]}>("/api/admin/security?"+p.toString());setMetrics(data.metrics);setIncidents(data.incidents||[]);setEvents(data.securityEvents||[]);}
  catch(e){setError(e instanceof Error?e.message:"Could not load security records.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[status,source]);
 async function updateIncident(item:Incident,next:string){
  if(reason.trim().length<8){setError("Enter an investigation reason of at least 8 characters first.");return;}
  setBusy(item.id);setError("");setNotice("");
  try{await api("/api/admin/security",{method:"PATCH",body:JSON.stringify({action:"incident_status",id:item.id,status:next,reason})});setReason("");setNotice("Incident "+next.replace("_"," ")+".");await load();}
  catch(e){setError(e instanceof Error?e.message:"Could not update incident.");}
  finally{setBusy("");}
 }
 async function revokeSessions(item:Incident){
  if(!item.user_id)return;
  if(reason.trim().length<8){setError("Enter a reason of at least 8 characters before revoking sessions.");return;}
  if(!window.confirm("Revoke every active session for this account? The account owner will need to sign in again."))return;
  setBusy(item.id+"-sessions");setError("");setNotice("");
  try{const result=await api<{revokedSessions:number}>("/api/admin/security",{method:"PATCH",body:JSON.stringify({action:"revoke_sessions",userId:item.user_id,reason})});setReason("");setNotice(result.revokedSessions+" active session(s) revoked.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Could not revoke sessions.");}
  finally{setBusy("");}
 }
 return <section className="security-admin">
  <div className="security-head"><div><p className="admin-eyebrow">OWNER ONLY · SECURITY OPERATIONS</p><h2>Security centre</h2><p>Review denied admin access, server errors, login security events and incident history. Sensitive network identifiers are stored as hashes, not raw IP addresses.</p></div><button className="admin-refresh" disabled={loading} onClick={()=>void load()}>↻ Refresh</button></div>
  {error&&<p className="admin-error" role="alert">{error}</p>}{notice&&<p className="admin-success" role="status">{notice}</p>}
  <div className="security-metrics">
   <article><span>Open / investigating</span><strong>{metrics.activeIncidents}</strong></article>
   <article><span>High / critical active</span><strong>{metrics.highPriority}</strong></article>
   <article><span>Server errors · 24h</span><strong>{metrics.errorsLast24Hours}</strong></article>
   <article><span>Denied admin access · 24h</span><strong>{metrics.deniedAdminAccessLast24Hours}</strong></article>
  </div>
  <div className="security-note"><strong>Protection boundaries</strong><p>Security records are not editable or deletable from this screen. You can change an incident's investigation status and revoke sessions for an affected account. Fixing application code still requires a reviewed software update; this console never executes arbitrary commands or SQL.</p></div>
  <div className="security-filter">
   <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search route, message or account ID"/>
   <select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option><option value="open">Open</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option><option value="false_positive">False positive</option></select>
   <select value={source} onChange={e=>setSource(e.target.value)}><option value="all">All incident types</option><option value="http_error">Server errors</option><option value="admin_access_denied">Admin access denied</option><option value="middleware_error">Request pipeline errors</option><option value="security_alert">Security alerts</option></select>
   <button onClick={()=>void load()} disabled={loading}>Search</button>
  </div>
  <div className="security-tabs"><button className={tab==="incidents"?"active":""} onClick={()=>setTab("incidents")}>Incidents ({incidents.length})</button><button className={tab==="events"?"active":""} onClick={()=>setTab("events")}>Security events ({events.length})</button></div>
  {tab==="incidents"?(loading?<p>Loading incidents…</p>:incidents.length===0?<div className="admin-dashboard-panel"><h3>No matching incidents</h3><p>Recorded server errors and denied admin requests will appear here.</p></div>:<div className="security-list">{incidents.map(item=><article className="security-card" key={item.id}>
   <div className="security-card-top"><span className={"security-severity "+item.severity}>{item.severity}</span><span className={"people-status "+item.status}>{item.status.replace("_"," ")}</span></div>
   <h3>{item.source.replaceAll("_"," ")}</h3><p>{item.message}</p>
   <dl><div><dt>Route</dt><dd>{item.method} {item.route||"/"}</dd></div><div><dt>HTTP status</dt><dd>{item.response_status??"—"}</dd></div><div><dt>Time</dt><dd>{item.created_at}</dd></div><div><dt>Account</dt><dd>{item.display_name||item.username||item.user_id||"Unknown / unauthenticated"}</dd></div><div><dt>IP hash</dt><dd>{short(item.ip_hash)}</dd></div><div><dt>Device hash</dt><dd>{short(item.user_agent_hash)}</dd></div></dl>
   <details><summary>Technical metadata</summary><pre>{JSON.stringify(safeJson(item.metadata_json),null,2)}</pre></details>
   <label className="security-reason">Investigation / action reason<textarea value={reason} onChange={e=>setReason(e.target.value)} rows={2} placeholder="Describe what you checked or why you are changing the incident status (8+ characters)."/></label>
   <div className="security-actions">
    {item.status!=="investigating"&&<button disabled={busy===item.id} onClick={()=>void updateIncident(item,"investigating")}>Investigate</button>}
    {item.status!=="resolved"&&<button disabled={busy===item.id} onClick={()=>void updateIncident(item,"resolved")}>Resolve</button>}
    {item.status!=="false_positive"&&<button className="secondary" disabled={busy===item.id} onClick={()=>void updateIncident(item,"false_positive")}>False positive</button>}
    {item.status!=="open"&&<button className="secondary" disabled={busy===item.id} onClick={()=>void updateIncident(item,"open")}>Reopen</button>}
    {item.user_id&&<button className="danger" disabled={busy===item.id+"-sessions"} onClick={()=>void revokeSessions(item)}>Revoke account sessions</button>}
   </div>
  </article>)}</div>):(loading?<p>Loading security events…</p>:events.length===0?<div className="admin-dashboard-panel"><h3>No security events yet</h3><p>Login successes, failed logins and admin response actions will appear here.</p></div>:<div className="security-list">{events.map(item=><article className="security-event" key={item.id}><div><strong>{item.event_type.replaceAll("_"," ")}</strong><span>{item.created_at}</span></div><p>{item.display_name||item.username||item.user_id||"Unknown account"} · IP hash {short(item.ip_hash)} · device hash {short(item.user_agent_hash)}</p><details><summary>Event metadata</summary><pre>{JSON.stringify(safeJson(item.metadata_json),null,2)}</pre></details></article>)}</div>)}
 </section>;
}
