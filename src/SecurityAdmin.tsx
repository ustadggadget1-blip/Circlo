import { useEffect, useState } from "react";

type Incident = {
 id:string;source:string;severity:string;status:string;user_id:string|null;route:string;method:string;
 response_status:number|null;message:string;ip_hash:string|null;ip_address:string|null;user_agent_hash:string|null;metadata_json:string;
 created_at:string;updated_at:string;resolved_at:string|null;username:string|null;display_name:string|null;
};
type SecurityEvent = {id:string;user_id:string|null;event_type:string;ip_hash:string|null;ip_address:string|null;user_agent_hash:string|null;metadata_json:string;created_at:string;username:string|null;display_name:string|null};
type SuspendedAccount={id:string;email:string;status:string;created_at:string;username:string|null;display_name:string|null;last_ip_event:string|null;last_ip_at:string|null;ip_hash:string|null;ip_address:string|null};
type Metrics = {activeIncidents:number;highPriority:number;errorsLast24Hours:number;deniedAdminAccessLast24Hours:number;incidentsLast24Hours:number};
type IpBlock={id:string;ip_address:string|null;ip_hash:string;reason:string;expires_at:string;created_at:string;created_by:string};
async function api<T>(url:string,options:RequestInit={}):Promise<T>{
 const response=await fetch(url,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const data=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
 if(!response.ok)throw new Error(data.error||"Request failed.");
 return data as T;
}
function safeJson(value:string){try{return JSON.parse(value||"{}");}catch{return {unparsed:value};}}
function short(value:string|null){return value?value.slice(0,14)+"…":"Not recorded";}
export default function SecurityAdmin(){
 const [incidents,setIncidents]=useState<Incident[]>([]),[events,setEvents]=useState<SecurityEvent[]>([]),[ipBlocks,setIpBlocks]=useState<IpBlock[]>([]),[suspendedAccounts,setSuspendedAccounts]=useState<SuspendedAccount[]>([]);
 const [metrics,setMetrics]=useState<Metrics>({activeIncidents:0,highPriority:0,errorsLast24Hours:0,deniedAdminAccessLast24Hours:0,incidentsLast24Hours:0});
 const [status,setStatus]=useState("all"),[source,setSource]=useState("all"),[q,setQ]=useState(""),[reason,setReason]=useState("");
 const [ipAddress,setIpAddress]=useState(""),[blockHours,setBlockHours]=useState("1"),[ipReason,setIpReason]=useState(""),[ipEncryptionAvailable,setIpEncryptionAvailable]=useState(false);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[tab,setTab]=useState<"incidents"|"events">("incidents");
 const [mfa,setMfa]=useState({enabled:false,pending:false,encryptionConfigured:false}),[mfaSecret,setMfaSecret]=useState(""),[mfaCode,setMfaCode]=useState(""),[mfaReason,setMfaReason]=useState(""),[recoveryCodes,setRecoveryCodes]=useState<string[]>([]),[offset,setOffset]=useState(0),[hasMoreIncidents,setHasMoreIncidents]=useState(false),[hasMoreEvents,setHasMoreEvents]=useState(false);
 async function load(){
  setLoading(true);setError("");
  try{const p=new URLSearchParams({status,source,q:q.trim(),offset:String(offset)});const data=await api<{metrics:Metrics;incidents:Incident[];securityEvents:SecurityEvent[];suspendedAccounts:SuspendedAccount[];ipBlocks:IpBlock[];ipEncryptionAvailable:boolean;hasMoreIncidents:boolean;hasMoreSecurityEvents:boolean}>("/api/admin/security?"+p.toString());setMetrics(data.metrics);setIncidents(data.incidents||[]);setEvents(data.securityEvents||[]);setSuspendedAccounts(data.suspendedAccounts||[]);setIpBlocks(data.ipBlocks||[]);setIpEncryptionAvailable(!!data.ipEncryptionAvailable);setHasMoreIncidents(!!data.hasMoreIncidents);setHasMoreEvents(!!data.hasMoreSecurityEvents);}
  catch(e){setError(e instanceof Error?e.message:"Could not load security records.");}
  finally{setLoading(false);}
 }
 async function loadMfa(){try{const data=await api<{enabled:boolean;pending:boolean;encryptionConfigured:boolean}>("/api/admin/security/mfa");setMfa(data);}catch(e){setError(e instanceof Error?e.message:"Could not load owner MFA status.");}}
 useEffect(()=>{void load();},[status,source,offset]);
 useEffect(()=>{void loadMfa();},[]);
 useEffect(()=>{const timer=window.setInterval(()=>{void load();},30000);return()=>window.clearInterval(timer);},[status,source,offset]);
 async function startMfa(){
  setBusy("mfa-setup");setError("");setNotice("");
  try{const result=await api<{secret:string}>("/api/admin/security/mfa",{method:"POST",body:JSON.stringify({action:"setup"})});setMfaSecret(result.secret);setMfaCode("");setNotice("Add this one-time setup key to your authenticator app, then enter its six-digit code.");}
  catch(e){setError(e instanceof Error?e.message:"Could not start MFA setup.");}
  finally{setBusy("");}
 }
 async function confirmMfa(){
  if(!/^\d{6}$/.test(mfaCode)){setError("Enter the six-digit authenticator code.");return;}
  setBusy("mfa-confirm");setError("");setNotice("");
  try{const result=await api<{recoveryCodes:string[]}>("/api/admin/security/mfa",{method:"POST",body:JSON.stringify({action:"confirm",code:mfaCode})});setMfaSecret("");setMfaCode("");setRecoveryCodes(result.recoveryCodes||[]);setNotice("Authenticator MFA is enabled. Save your one-time recovery codes now.");await load();await loadMfa();}
  catch(e){setError(e instanceof Error?e.message:"Could not verify authenticator code.");}
  finally{setBusy("");}
 }
 async function disableMfa(){
  if(!/^[a-zA-Z0-9]{6,24}$/.test(mfaCode)||mfaReason.trim().length<8){setError("Enter a current authenticator or unused recovery code and a reason of at least 8 characters.");return;}
  if(!window.confirm("Disable authenticator MFA for the owner account? This reduces admin sign-in protection."))return;
  setBusy("mfa-disable");setError("");setNotice("");
  try{await api("/api/admin/security/mfa",{method:"POST",body:JSON.stringify({action:"disable",code:mfaCode,reason:mfaReason})});setMfaCode("");setMfaReason("");setNotice("Authenticator MFA disabled.");await load();await loadMfa();}
  catch(e){setError(e instanceof Error?e.message:"Could not disable MFA.");}
  finally{setBusy("");}
 }
 async function createIpBlock(){
  if(!ipAddress.trim()||ipReason.trim().length<8){setError("Enter an IP address and an audit reason of at least 8 characters.");return;}
  if(!window.confirm("Temporarily block "+ipAddress.trim()+" for "+blockHours+" hour(s)? This may affect other people sharing the same network."))return;
  setBusy("ip-block");setError("");setNotice("");
  try{await api("/api/admin/security",{method:"PATCH",body:JSON.stringify({action:"block_ip",ip:ipAddress.trim(),hours:Number(blockHours),reason:ipReason})});setIpAddress("");setIpReason("");setNotice("Temporary IP block created.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Could not create IP block.");}
  finally{setBusy("");}
 }
 async function revokeIpBlock(item:IpBlock){
  if(ipReason.trim().length<8){setError("Enter an audit reason of at least 8 characters.");return;}
  if(!window.confirm("Remove this temporary IP block now?"))return;
  setBusy(item.id);setError("");setNotice("");
  try{await api("/api/admin/security",{method:"PATCH",body:JSON.stringify({action:"unblock_ip",id:item.id,reason:ipReason})});setIpReason("");setNotice("IP block revoked.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Could not revoke IP block.");}
  finally{setBusy("");}
 }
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
  <div className="security-head"><div><p className="admin-eyebrow">OWNER ONLY · SECURITY OPERATIONS</p><h2>Security centre</h2><p>Review denied admin access, server errors, login security events and incident history. Records refresh automatically every 30 seconds. IP addresses are encrypted at rest and shown only to the owner; access and block actions are audited.</p></div><button className="admin-refresh" disabled={loading} onClick={()=>void load()}>↻ Refresh</button></div>
  {error&&<p className="admin-error" role="alert">{error}</p>}{notice&&<p className="admin-success" role="status">{notice}</p>}
  {recoveryCodes.length>0&&<section className="security-recovery"><strong>Save your one-time recovery codes</strong><p>Each code can be used once if you lose your authenticator. They are shown only now. Store them offline in a secure place. Anyone with these codes can sign in as the owner if they also know your password.</p><pre>{recoveryCodes.join("\\n")}</pre><div><button onClick={()=>void navigator.clipboard?.writeText(recoveryCodes.join("\\n"))}>Copy recovery codes</button><button className="secondary" onClick={()=>setRecoveryCodes([])}>I have saved them</button></div></section>}
  <section className="security-mfa">
   <div className="security-mfa-head"><div><h3>Owner multi-factor authentication</h3><p>Require a six-digit authenticator code in addition to your password at every new admin sign-in.</p></div><span className={mfa.enabled?"security-mfa-enabled":"security-mfa-disabled"}>{mfa.enabled?"Enabled":"Not enabled"}</span></div>
   {!mfa.encryptionConfigured?<p className="security-mfa-warning">Add <strong>ADMIN_MFA_ENCRYPTION_KEY</strong> (a random secret of at least 32 characters) to production secrets for both the Circlo and Circlo Admin Pages projects before enrolling.</p>:mfa.enabled?<><p className="security-mfa-help">Your authenticator is active. Keep your authenticator app and recovery access secure. If you lose access, use your hosting/account recovery process; do not share your codes.</p><label className="security-reason">Current authenticator or recovery code<input autoComplete="one-time-code" maxLength={24} value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/[^a-zA-Z0-9]/g,"").slice(0,24).toUpperCase())} placeholder="Authenticator or recovery code"/></label><label className="security-reason">Reason for disabling MFA<textarea rows={2} value={mfaReason} onChange={e=>setMfaReason(e.target.value)} placeholder="Explain why you need to disable MFA."/></label><button className="security-mfa-danger" disabled={busy==="mfa-disable"} onClick={()=>void disableMfa()}>Disable MFA</button></>:mfaSecret?<><p className="security-mfa-warning">This setup key is shown once. Add it to Google Authenticator, Microsoft Authenticator, 1Password or another TOTP app. Do not share it or save it in a public place.</p><code className="security-mfa-secret">{mfaSecret}</code><button className="security-mfa-copy" onClick={()=>void navigator.clipboard?.writeText(mfaSecret)}>Copy setup key</button><label className="security-reason">Six-digit authenticator code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="6-digit code"/></label><button className="security-mfa-enable" disabled={busy==="mfa-confirm"||mfaCode.length!==6} onClick={()=>void confirmMfa()}>Verify and enable MFA</button></>:<><p className="security-mfa-warning">MFA is not enabled yet. Set it up now to protect your owner account with a second factor.</p><button className="security-mfa-enable" disabled={busy==="mfa-setup"} onClick={()=>void startMfa()}>Set up authenticator MFA</button></>}
  </section>
  <div className="security-metrics">
   <article><span>Open / investigating</span><strong>{metrics.activeIncidents}</strong></article>
   <article><span>High / critical active</span><strong>{metrics.highPriority}</strong></article>
   <article><span>Server errors · 24h</span><strong>{metrics.errorsLast24Hours}</strong></article>
   <article><span>Denied admin access · 24h</span><strong>{metrics.deniedAdminAccessLast24Hours}</strong></article>
   <article><span>Total incidents · 24h</span><strong>{metrics.incidentsLast24Hours}</strong></article>
  </div>
  <div className="security-note"><strong>Protection boundaries</strong><p>Security events and administrator audit entries are append-only. Incident evidence cannot be rewritten or deleted; only investigation status can change, and account deletion may anonymize account references. You can revoke sessions for an affected account. Fixing application code still requires a reviewed software update; this console never executes arbitrary commands or SQL.</p></div>
  <section className="security-ip-controls">
   <div><h3>Suspended accounts · last known IP</h3><p>Shows the most recent recorded sign-in or registration IP for suspended accounts. Older activity from before IP evidence was enabled may show as not recorded.</p></div>
   {suspendedAccounts.length===0?<p>No suspended accounts found.</p>:<div className="security-ip-list">{suspendedAccounts.map(item=><article className="security-ip-item" key={item.id}><div><strong>{item.display_name||item.username||item.email}</strong><p>{item.email} · Account suspended</p><p><strong>Last known IP:</strong> {item.ip_address||("Not recorded · hash "+short(item.ip_hash))}</p><small>{item.last_ip_event?item.last_ip_event.replaceAll("_"," ")+" · "+(item.last_ip_at||""):"No recorded sign-in IP"}</small></div><button className="secondary" disabled={!item.ip_address} onClick={()=>{setIpAddress(item.ip_address||"");setIpReason("Review of suspended account "+(item.username||item.id)+"; verify suspicious activity before blocking.");setNotice("IP copied into the temporary block form. Review it before creating a block.");}}>Use IP below</button></article>)}</div>}
  </section>
  <section className="security-ip-controls">
   <div><h3>IP threat controls</h3><p>View encrypted IP evidence and apply temporary exact-address blocks. Blocks expire automatically; shared mobile or carrier networks may contain many unrelated users.</p></div>
   {!ipEncryptionAvailable&&<p className="security-mfa-warning">IP encryption key is unavailable. Configure the owner MFA encryption secret before creating IP blocks or viewing encrypted addresses.</p>}
   <label className="security-reason">IP address<input inputMode="text" autoCapitalize="off" autoCorrect="off" value={ipAddress} onChange={e=>setIpAddress(e.target.value.trim())} placeholder="IPv4 or IPv6 address"/></label>
   <label className="security-reason">Temporary duration<select value={blockHours} onChange={e=>setBlockHours(e.target.value)}><option value="1">1 hour</option><option value="6">6 hours</option><option value="24">24 hours</option></select></label>
   <label className="security-reason">Reason for temporary block or unblock<textarea rows={2} value={ipReason} onChange={e=>setIpReason(e.target.value)} placeholder="Describe the suspicious activity and why this block is necessary (at least 8 characters)."/></label><p className="security-mfa-help">Current owner connection IP cannot be blocked from the same session. CIDR ranges and permanent blocks are not supported.</p>
   <button className="security-mfa-danger" disabled={busy==="ip-block"||!ipEncryptionAvailable||!ipAddress.trim()||ipReason.trim().length<8} onClick={()=>void createIpBlock()}>Create temporary IP block</button>
   <h4>Active temporary blocks ({ipBlocks.length})</h4>
   {ipBlocks.length===0?<p>No active temporary IP blocks.</p>:<div className="security-ip-list">{ipBlocks.map(item=><article className="security-ip-item" key={item.id}><div><strong>{item.ip_address||"Encrypted address unavailable"}</strong><p>{item.reason}</p><small>Expires: {item.expires_at} · Created: {item.created_at}</small></div><button className="secondary" disabled={!!busy} onClick={()=>void revokeIpBlock(item)}>Unblock</button></article>)}</div>}
  </section>
  <div className="security-filter">
   <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search route, message or account ID"/>
   <select value={status} onChange={e=>{setOffset(0);setStatus(e.target.value);}}><option value="all">All statuses</option><option value="open">Open</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option><option value="false_positive">False positive</option></select>
   <select value={source} onChange={e=>{setOffset(0);setSource(e.target.value);}}><option value="all">All incident types</option><option value="http_error">Server errors</option><option value="admin_access_denied">Admin access denied</option><option value="middleware_error">Request pipeline errors</option><option value="security_alert">Security alerts</option></select>
   <button onClick={()=>{if(offset!==0)setOffset(0);else void load();}} disabled={loading}>Search</button>
  </div>
  <div className="security-tabs"><button className={tab==="incidents"?"active":""} onClick={()=>setTab("incidents")}>Incidents ({incidents.length})</button><button className={tab==="events"?"active":""} onClick={()=>setTab("events")}>Security events ({events.length})</button></div>
  {tab==="incidents"?(loading?<p>Loading incidents…</p>:incidents.length===0?<div className="admin-dashboard-panel"><h3>No matching incidents</h3><p>Recorded server errors and denied admin requests will appear here.</p></div>:<div className="security-list">{incidents.map(item=><article className="security-card" key={item.id}>
   <div className="security-card-top"><span className={"security-severity "+item.severity}>{item.severity}</span><span className={"people-status "+item.status}>{item.status.replace("_"," ")}</span></div>
   <h3>{item.source.replaceAll("_"," ")}</h3><p>{item.message}</p>
   <dl><div><dt>Route</dt><dd>{item.method} {item.route||"/"}</dd></div><div><dt>HTTP status</dt><dd>{item.response_status??"—"}</dd></div><div><dt>Time</dt><dd>{item.created_at}</dd></div><div><dt>Account</dt><dd>{item.display_name||item.username||item.user_id||"Unknown / unauthenticated"}</dd></div><div><dt>IP address</dt><dd>{item.ip_address||("Encrypted IP unavailable · hash "+short(item.ip_hash))}</dd></div><div><dt>Device hash</dt><dd>{short(item.user_agent_hash)}</dd></div></dl>
   <details><summary>Technical metadata</summary><pre>{JSON.stringify(safeJson(item.metadata_json),null,2)}</pre></details>
   <label className="security-reason">Investigation / action reason<textarea value={reason} onChange={e=>setReason(e.target.value)} rows={2} placeholder="Describe what you checked or why you are changing the incident status (8+ characters)."/></label>
   <div className="security-actions">
    {item.status!=="investigating"&&<button disabled={busy===item.id} onClick={()=>void updateIncident(item,"investigating")}>Investigate</button>}
    {item.status!=="resolved"&&<button disabled={busy===item.id} onClick={()=>void updateIncident(item,"resolved")}>Resolve</button>}
    {item.status!=="false_positive"&&<button className="secondary" disabled={busy===item.id} onClick={()=>void updateIncident(item,"false_positive")}>False positive</button>}
    {item.status!=="open"&&<button className="secondary" disabled={busy===item.id} onClick={()=>void updateIncident(item,"open")}>Reopen</button>}
    {item.user_id&&<button className="danger" disabled={busy===item.id+"-sessions"} onClick={()=>void revokeSessions(item)}>Revoke account sessions</button>}
   </div>
  </article>)}</div>):(loading?<p>Loading security events…</p>:events.length===0?<div className="admin-dashboard-panel"><h3>No security events yet</h3><p>Login successes, failed logins and admin response actions will appear here.</p></div>:<div className="security-list">{events.map(item=><article className="security-event" key={item.id}><div><strong>{item.event_type.replaceAll("_"," ")}</strong><span>{item.created_at}</span></div><p>{item.display_name||item.username||item.user_id||"Unknown account"} · IP {item.ip_address||("not recorded · hash "+short(item.ip_hash))} · device hash {short(item.user_agent_hash)}</p><details><summary>Event metadata</summary><pre>{JSON.stringify(safeJson(item.metadata_json),null,2)}</pre></details></article>)}</div>)}
  <div className="security-pagination"><button disabled={loading||offset===0} onClick={()=>setOffset(Math.max(0,offset-200))}>Previous</button><span>Page {Math.floor(offset/200)+1} · {tab==="incidents"?incidents.length:events.length} records</span><button disabled={loading||!(tab==="incidents"?hasMoreIncidents:hasMoreEvents)} onClick={()=>setOffset(offset+200)}>Next</button></div>
 </section>;
}
