import { useEffect, useState } from "react";
async function api<T>(url:string,options:RequestInit={}):Promise<T>{const r=await fetch(url,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});const d=await r.json().catch(()=>({error:"Unreadable response."}));if(!r.ok)throw new Error(d.error||"Request failed.");return d as T;}
type Appeal={id:string;user_id:string|null;email:string;username:string;message:string;status:string;identity_verified:number;created_at:string;reviewed_at:string|null;review_reason:string|null;account_status:string|null;display_name:string|null;};
export default function AppealsAdmin(){
 const [rows,setRows]=useState<Appeal[]>([]),[status,setStatus]=useState("open"),[reasons,setReasons]=useState<Record<string,string>>({}),[verified,setVerified]=useState<Record<string,boolean>>({});
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 async function load(){setLoading(true);setError("");try{const d=await api<{appeals:Appeal[]}>("/api/admin/appeals?status="+status);setRows(d.appeals||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load appeals.");}finally{setLoading(false);}}
 useEffect(()=>{void load();},[status]);
 async function decide(item:Appeal,action:"approve"|"reject"){
  const reason=reasons[item.id]||"";if(reason.trim().length<8){setError("Enter a review reason of at least 8 characters.");return;}
  if(action==="approve"&&!verified[item.id]){setError("Confirm that you verified the account owner's identity before restoring this account.");return;}
  if(action==="approve"&&!window.confirm("Restore this account? It will become active and the user must sign in again."))return;
  setBusy(item.id);setError("");setNotice("");
  try{await api("/api/admin/appeals",{method:"PATCH",body:JSON.stringify({id:item.id,action,reason,identityVerified:!!verified[item.id]})});setNotice(action==="approve"?"Appeal approved. Account restored; the user must sign in again.":"Appeal rejected.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Could not review appeal.");}
  finally{setBusy("");}
 }
 return <section className="people-admin">
  <div className="people-admin-head"><div><h2>Account appeals</h2><p>Review requests from suspended or removed users. Verify account ownership before restoring access.</p></div><button onClick={()=>void load()} disabled={loading}>Refresh</button></div>
  {error&&<p className="admin-error" role="alert">{error}</p>}{notice&&<p className="admin-success" role="status">{notice}</p>}
  <div className="people-admin-filters"><select value={status} onChange={e=>setStatus(e.target.value)}><option value="open">Open appeals</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All appeals</option></select></div>
  {loading?<p>Loading appeals…</p>:rows.length===0?<div className="admin-dashboard-panel"><h3>No appeals found</h3><p>New requests will appear here.</p></div>:rows.map(item=><article className="people-admin-row" key={item.id}>
   <div className="people-admin-row-title"><div><strong>{item.display_name||item.username||"Account appeal"}</strong><p>@{item.username} · {item.email}</p></div><span className={"people-status "+item.status}>{item.status}</span></div>
   <p>Account status: {item.account_status||"Account unavailable"} · Submitted: {item.created_at}</p>
   <p style={{whiteSpace:"pre-wrap"}}>{item.message}</p>
   {item.status==="open"?<>
    <label style={{display:"flex",alignItems:"center",gap:9}}><input type="checkbox" checked={!!verified[item.id]} onChange={e=>setVerified(x=>({...x,[item.id]:e.target.checked}))}/> I independently verified this person controls the account email or another trusted account factor.</label>
    <label>Review reason<textarea rows={2} value={reasons[item.id]||""} onChange={e=>setReasons(x=>({...x,[item.id]:e.target.value}))} placeholder="Explain your decision (minimum 8 characters)."/></label>
    <div className="people-admin-actions"><button disabled={busy===item.id} onClick={()=>void decide(item,"approve")}>Verify and restore account</button><button className="danger" disabled={busy===item.id} onClick={()=>void decide(item,"reject")}>Reject appeal</button></div>
   </>:<p>Reviewed: {item.reviewed_at||"—"} · Reason: {item.review_reason||"—"} · Identity verified: {item.identity_verified?"Yes":"No"}</p>}
  </article>)}
 </section>;
}
