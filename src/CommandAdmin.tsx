import React, { useState } from "react";

type Command = "revoke_sessions" | "incident_status" | "unblock_ip";
type Preview = { previewId:string; confirmationToken:string; command:Command; summary:Record<string,string|number>; reason:string; expiresAt:string };
async function request<T>(body:unknown):Promise<T>{
 const response=await fetch("/api/admin/commands",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
 if(!response.ok)throw new Error(data.error||"Command request failed.");
 return data as T;
}
const commandLabels:Record<Command,string>={revoke_sessions:"Revoke an account's active sessions",incident_status:"Update a security incident",unblock_ip:"Revoke a temporary IP block"};
export default function CommandAdmin(){
 const [command,setCommand]=useState<Command>("revoke_sessions");
 const [userId,setUserId]=useState(""),[incidentId,setIncidentId]=useState(""),[blockId,setBlockId]=useState("");
 const [status,setStatus]=useState("investigating"),[reason,setReason]=useState("");
 const [preview,setPreview]=useState<Preview|null>(null),[confirmText,setConfirmText]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 function changeCommand(next:Command){setCommand(next);setPreview(null);setConfirmText("");setError("");setSuccess("");}
 async function createPreview(){
  setBusy(true);setError("");setSuccess("");setPreview(null);setConfirmText("");
  try{
   const args=command==="revoke_sessions"?{userId:userId.trim()}:command==="incident_status"?{incidentId:incidentId.trim(),status}:{blockId:blockId.trim()};
   const result=await request<Preview>({phase:"preview",command,args,reason});
   setPreview(result);
  }catch(e){setError(e instanceof Error?e.message:"Could not prepare command preview.");}
  finally{setBusy(false);}
 }
 async function execute(){
  if(!preview)return;
  setBusy(true);setError("");setSuccess("");
  try{
   const result=await request<{ok:boolean;message:string;affectedSessions?:number;status?:string}>({phase:"confirm",confirmationToken:preview.confirmationToken,confirmationText:confirmText});
   setSuccess(result.message+(typeof result.affectedSessions==="number"?" Sessions revoked: "+result.affectedSessions+".":""));
   setPreview(null);setConfirmText("");setReason("");
  }catch(e){setError(e instanceof Error?e.message:"Command was not completed.");}
  finally{setBusy(false);}
 }
 return <section className="owner-commands">
  <header className="owner-commands-head"><div><p className="admin-eyebrow">OWNER ONLY · CONTROLLED ACTIONS</p><h2>Owner Command Centre</h2><p>Run a small set of approved administrative actions. Every action is checked on the server, previewed, confirmed and recorded in the audit log.</p></div></header>
  <div className="owner-commands-notice"><strong>This is not a code or terminal window.</strong><p>Arbitrary JavaScript, shell commands and SQL are never accepted. Only the three listed operations can run. A preview expires after five minutes and can be used once.</p></div>
  <div className="owner-command-form">
   <label>Choose an approved command<select value={command} onChange={e=>changeCommand(e.target.value as Command)}><option value="revoke_sessions">{commandLabels.revoke_sessions}</option><option value="incident_status">{commandLabels.incident_status}</option><option value="unblock_ip">{commandLabels.unblock_ip}</option></select></label>
   {command==="revoke_sessions"&&<label>Target account ID<input value={userId} onChange={e=>{setUserId(e.target.value);setPreview(null);}} placeholder="Paste the account ID from Users" autoComplete="off"/><small>Your currently signed-in owner account is protected and cannot be selected.</small></label>}
   {command==="incident_status"&&<><label>Security incident ID<input value={incidentId} onChange={e=>{setIncidentId(e.target.value);setPreview(null);}} placeholder="Paste incident ID from Security Centre" autoComplete="off"/></label><label>New incident status<select value={status} onChange={e=>{setStatus(e.target.value);setPreview(null);}}><option value="open">Open</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option><option value="false_positive">False positive</option></select></label></>}
   {command==="unblock_ip"&&<label>Temporary IP block ID<input value={blockId} onChange={e=>{setBlockId(e.target.value);setPreview(null);}} placeholder="Paste block ID from Security Centre" autoComplete="off"/><small>This revokes an active temporary block. It does not delete its audit history.</small></label>}
   <label>Reason for this action<textarea value={reason} onChange={e=>{setReason(e.target.value);setPreview(null);}} rows={3} maxLength={500} placeholder="Explain why this action is necessary (at least 8 characters)."/></label>
   <button className="owner-command-primary" disabled={busy||reason.trim().length<8||(command==="revoke_sessions"?!userId.trim():command==="incident_status"?!incidentId.trim():!blockId.trim())} onClick={()=>void createPreview()}>{busy?"Preparing…":"Preview command"}</button>
  </div>
  {error&&<p className="owner-command-error" role="alert">{error}</p>}
  {success&&<p className="owner-command-success" role="status">{success}</p>}
  {preview&&<section className="owner-command-preview">
   <div className="owner-command-preview-head"><span>Review before execution</span><small>Expires {new Date(preview.expiresAt).toLocaleTimeString()}</small></div>
   <h3>{commandLabels[preview.command]}</h3>
   <dl>{Object.entries(preview.summary).map(([key,value])=><div key={key}><dt>{key.replace(/([A-Z])/g," $1")}</dt><dd>{String(value)}</dd></div>)}</dl>
   <p><strong>Audit reason:</strong> {preview.reason}</p>
   <label>Type CONFIRM to execute<input value={confirmText} onChange={e=>setConfirmText(e.target.value.toUpperCase().slice(0,7))} placeholder="CONFIRM" autoComplete="off"/></label>
   <div className="owner-command-actions"><button className="owner-command-cancel" disabled={busy} onClick={()=>{setPreview(null);setConfirmText("");}}>Cancel preview</button><button className="owner-command-danger" disabled={busy||confirmText!=="CONFIRM"} onClick={()=>void execute()}>{busy?"Executing…":"Confirm and execute"}</button></div>
  </section>}
 </section>;
}
