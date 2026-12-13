import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { helpFaq, legalDocuments } from "./legalContent";
import type { LegalSection } from "./legalContent";
import "./legal.css";
import LegalAdmin from "./LegalAdmin";
import AdsManager from "./AdsManager";
import { formatCircloDate } from "./date";

type LegalUser = { id:string; email?:string; username:string; display_name:string };
type Props = { path:string; user:LegalUser|null; navigate:(path:string)=>void; close:()=>void };
const pageLinks = [
 ["/terms","Terms of Service"],["/privacy","Privacy Policy"],["/community-standards","Community Standards"],
 ["/cookies","Cookie Policy"],["/ads-policy","Advertising Policy"],["/monetization-terms","Monetization Terms"],
 ["/refund-policy","Refund Policy"],["/support","Help and Support"]
] as const;
async function request<T>(url:string, options:RequestInit={}):Promise<T>{
 const response=await fetch(url,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const body=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
 if(!response.ok)throw new Error(body.error||"Request failed.");
 return body as T;
}
export default function LegalCenter({path,user,navigate,close}:Props){
 const doc=useMemo(()=>legalDocuments.find(item=>item.path===path),[path]);
 const isSupport=path==="/support";
 const isSettings=path==="/settings"||path==="/settings/privacy"||path==="/settings/ad-preferences";
 const [supportEmail,setSupportEmail]=useState("");
 const [expanded,setExpanded]=useState<number|null>(0);
 const [expandAll,setExpandAll]=useState(false);
 const [showTop,setShowTop]=useState(false);
 const [name,setName]=useState(user?.display_name||"");
 const [email,setEmail]=useState(user?.email||"");
 const [topic,setTopic]=useState("Account");
 const [message,setMessage]=useState("");
 const [screenshot,setScreenshot]=useState<File|null>(null);
 const [sending,setSending]=useState(false);
 const [ticketNotice,setTicketNotice]=useState("");
 const [formError,setFormError]=useState("");
 const [actionNotice,setActionNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [deletePassword,setDeletePassword]=useState("");
 const [confirmDelete,setConfirmDelete]=useState(false);
 const [personalisedAds,setPersonalisedAds]=useState(true);
 const [aiSaveHistory,setAiSaveHistory]=useState(true);
 const [faqOpen,setFaqOpen]=useState<number|null>(null);
 const [remoteDoc,setRemoteDoc]=useState<any>(null);
 useEffect(()=>{request<{email:string}>("/api/settings/public").then(v=>setSupportEmail(v.email||"")).catch(()=>{});},[path]);
 useEffect(()=>{setRemoteDoc(null);if(!doc)return;request<{policy:any}>("/api/legal/policies?document="+encodeURIComponent(doc.key)).then(v=>setRemoteDoc(v.policy)).catch(()=>setRemoteDoc(null));},[doc?.key]);
 useEffect(()=>{setExpanded(0);setExpandAll(false);setTicketNotice("");setFormError("");},[path]);
 useEffect(()=>{if(user){setName(v=>v||user.display_name||"");setEmail(v=>v||user.email||"");}},[user?.id]);
 useEffect(()=>{if(path==="/settings/ad-preferences"&&user)request<{personalisedAds:boolean}>("/api/privacy/preferences").then(v=>setPersonalisedAds(v.personalisedAds)).catch(()=>{});if(path==="/settings/privacy"&&user)request<{saveHistory:boolean}>("/api/ai/preferences").then(v=>setAiSaveHistory(v.saveHistory)).catch(()=>{});},[path,user?.id]);
 useEffect(()=>{const onScroll=()=>setShowTop(window.scrollY>500);window.addEventListener("scroll",onScroll,{passive:true});return()=>window.removeEventListener("scroll",onScroll);},[]);
 function back(){if(window.history.state?.circloLegal){window.history.back();return;}close();}
 function jump(id:string){document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"});}
 async function sendTicket(event:FormEvent){
  event.preventDefault();if(sending)return;setSending(true);setFormError("");setTicketNotice("");
  try{
   let attachment:undefined|{name:string;type:string;data:string};
   if(screenshot){if(screenshot.size>5*1024*1024)throw new Error("Screenshot must be 5 MB or smaller.");if(!["image/png","image/jpeg","image/webp"].includes(screenshot.type))throw new Error("Use a JPG, PNG or WebP screenshot.");const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=()=>reject(new Error("Could not read the screenshot."));reader.readAsDataURL(screenshot);});attachment={name:screenshot.name,type:screenshot.type,data};}
   const result=await request<{referenceNumber:number;emailDelivery?:{support:boolean;confirmation:boolean}}>("/api/support/tickets",{method:"POST",body:JSON.stringify({name,email,topic,message,attachment})});
   setTicketNotice(result.emailDelivery?.support&&result.emailDelivery?.confirmation?"We received it. Your reference is #"+result.referenceNumber+". A copy and confirmation were emailed.":"We received it. Your reference is #"+result.referenceNumber+". Email delivery is not configured yet, but your ticket is saved in Circlo.");setMessage("");setScreenshot(null);
  }catch(e){setFormError(e instanceof Error?e.message:"Your message could not be sent.");}
  finally{setSending(false);}
 }
 async function downloadData(){setBusy(true);setActionNotice("");try{const result=await request<{message:string;downloadUrl:string}>("/api/privacy/export",{method:"POST",body:"{}"});const response=await fetch(result.downloadUrl,{credentials:"same-origin"});if(!response.ok)throw new Error("Your export is ready, but the download could not start. Please try again.");const blob=await response.blob();const url=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=url;anchor.download="circlo-my-information.json";document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);setActionNotice(result.message);}catch(e){setActionNotice(e instanceof Error?e.message:"Could not request your information.");}finally{setBusy(false);}}
 async function deactivate(){setBusy(true);setActionNotice("");try{const result=await request<{message:string}>("/api/auth/deactivate",{method:"POST",body:"{}"});setActionNotice(result.message||"Your account is deactivated.");}catch(e){setActionNotice(e instanceof Error?e.message:"Could not deactivate your account.");}finally{setBusy(false);}}
 async function deleteAccount(){setBusy(true);setActionNotice("");try{const result=await request<{message:string}>("/api/auth/delete",{method:"POST",body:JSON.stringify({password:deletePassword,confirm:true})});setActionNotice(result.message||"Your account deletion request has been received.");setDeletePassword("");setConfirmDelete(false);}catch(e){setActionNotice(e instanceof Error?e.message:"Could not delete your account.");}finally{setBusy(false);}}
 async function saveAIHistoryPreference(value:boolean){setAiSaveHistory(value);try{await request("/api/ai/preferences",{method:"PUT",body:JSON.stringify({saveHistory:value})});setActionNotice("Your Circlo AI history preference was saved.");}catch(e){setAiSaveHistory(!value);setActionNotice(e instanceof Error?e.message:"Could not save your preference.");}}
 async function downloadAIChats(){setBusy(true);setActionNotice("");try{const response=await fetch("/api/ai/export",{credentials:"same-origin"});if(!response.ok)throw new Error("Could not download your AI chats.");const blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="circlo-ai-chats.json";a.click();URL.revokeObjectURL(url);setActionNotice("Your Circlo AI chat export has been downloaded.");}catch(e){setActionNotice(e instanceof Error?e.message:"Could not download your AI chats.");}finally{setBusy(false);}}
 async function deleteAIChats(){if(!window.confirm("Delete all AI chats? This removes them from your account. It can't be undone."))return;setBusy(true);setActionNotice("");try{await request("/api/ai/history",{method:"DELETE",body:JSON.stringify({all:true})});setActionNotice("Your Circlo AI chats have been deleted from your account.");}catch(e){setActionNotice(e instanceof Error?e.message:"Could not delete your AI chats.");}finally{setBusy(false);}}
 async function saveAdPreference(value:boolean){setPersonalisedAds(value);try{await request("/api/privacy/preferences",{method:"PUT",body:JSON.stringify({personalisedAds:value})});setActionNotice("Your advertising preference was saved.");}catch(e){setPersonalisedAds(!value);setActionNotice(e instanceof Error?e.message:"Could not save your preference.");}}
 const isAdmin=path.startsWith("/admin/");
 if(path==="/ads-manager")return <AdsManager close={close}/>;
 const title=remoteDoc?.title||doc?.title||(isSupport?"Help and Support":isSettings?"Settings":isAdmin?"Admin tools":"Legal");
 const sections:LegalSection[]=remoteDoc?.content?.sections||doc?.sections||[];
 const summary:string[]=remoteDoc?.content?.summary||doc?.summary||[];
 const version=remoteDoc?.version||doc?.version||1;
 const effectiveDate=remoteDoc?.effective_date||doc?.effectiveDate||"2026-12-11";
 if(isAdmin)return <LegalAdmin path={path} navigate={navigate} close={close}/>;
 return <div className="legal-shell">
  <header className="legal-header"><button className="legal-back" onClick={back} aria-label="Go back">←</button><div><strong>{title}</strong><small>{isSettings?"Your account and privacy controls":"Circlo Legal Center"}</small></div><button className="legal-home" onClick={()=>navigate("/legal")}>Legal</button></header>
  <main className="legal-main">
   {path==="/legal"?<><p className="legal-kicker">CIRCLO POLICIES</p><h1>Legal Center</h1><p className="legal-lead">The rules, privacy information and support options for using Circlo.</p><div className="legal-link-card">{pageLinks.map(([url,label])=><button key={url} onClick={()=>navigate(url)}><span>{label}</span><b>›</b></button>)}</div></>
   :isSettings?<><p className="legal-kicker">YOUR ACCOUNT</p><h1>{path==="/settings/ad-preferences"?"Ad preferences":"Settings"}</h1>{!user?<div className="legal-card"><p>Sign in to manage your account and privacy settings.</p><a href="/" className="legal-action">Go to sign in</a></div>:path==="/settings/privacy"?<section className="legal-card"><h2>Circlo AI history</h2><p>Saved chats stay in your account until you delete them. If saving is off, new chats are not kept after the session ends.</p><label className="legal-toggle"><span>Save my Circlo AI chats</span><input type="checkbox" checked={aiSaveHistory} onChange={e=>void saveAIHistoryPreference(e.target.checked)}/></label><button className="legal-action" disabled={busy} onClick={()=>void downloadAIChats()}>Download my AI chats</button><button className="legal-danger" disabled={busy} onClick={()=>void deleteAIChats()}>Delete all AI chats</button><p className="legal-status">Admins may review chats to improve support and safety. Do not share passwords, one-time codes or payment PINs.</p>{actionNotice&&<p className="legal-status">{actionNotice}</p>}</section>:path==="/settings/ad-preferences"?<section className="legal-card"><h2>Ad preferences</h2><p>Choose whether Circlo uses activity on the service to personalise the ads you see. You may still see ads when personalisation is off.</p><label className="legal-toggle"><span>Personalised ads</span><input type="checkbox" checked={personalisedAds} onChange={e=>void saveAdPreference(e.target.checked)}/></label>{actionNotice&&<p className="legal-status">{actionNotice}</p>}</section>:<><section className="legal-card"><h2>Data and privacy</h2><p>Get a copy of your Circlo information or manage what happens to your account.</p><button className="legal-action" disabled={busy} onClick={()=>void downloadData()}>Download my information</button><button className="legal-secondary" onClick={()=>navigate("/settings/privacy")}>Circlo AI history and privacy</button><button className="legal-secondary" onClick={()=>navigate("/settings/ad-preferences")}>Manage ad preferences</button><button className="legal-secondary" disabled={busy} onClick={()=>void deactivate()}>Deactivate account</button><button className="legal-danger" onClick={()=>setConfirmDelete(v=>!v)}>Delete account</button>{confirmDelete&&<div className="legal-delete-confirm"><p>Enter your password to confirm that you want to request permanent account deletion. A short grace period applies.</p><input type="password" autoComplete="current-password" placeholder="Your password" value={deletePassword} onChange={e=>setDeletePassword(e.target.value)}/><button className="legal-danger" disabled={busy||!deletePassword} onClick={()=>void deleteAccount()}>Confirm deletion</button></div>}{actionNotice&&<p className="legal-status" role="status">{actionNotice}</p>}</section><section className="legal-card"><h2>Legal and support</h2><p>Read Circlo's policies or contact our support team.</p><button className="legal-secondary" onClick={()=>navigate("/legal")}>Open Legal Center</button><button className="legal-secondary" onClick={()=>navigate("/support")}>Help and Support</button><p className="legal-muted">Admin tools (requires owner or support access)</p><button className="legal-secondary" onClick={()=>navigate("/admin/support")}>Support tickets</button><button className="legal-secondary" onClick={()=>navigate("/admin/legal")}>Publish policies</button><button className="legal-secondary" onClick={()=>navigate("/admin/settings/support-email")}>Support email setting</button><button className="legal-secondary" onClick={()=>navigate("/ads-manager")}>Ads Manager</button><button className="legal-secondary" onClick={()=>navigate("/admin/ads-campaigns")}>Campaign review queue</button><button className="legal-secondary" onClick={()=>navigate("/admin/house-ads")}>Admin-run house ads</button></section></>}</>
   :isSupport?<><p className="legal-kicker">WE'RE HERE TO HELP</p><h1>Help and Support</h1><p className="legal-date">Last updated: {formatCircloDate("2026-12-11")}</p><p className="legal-lead">Send our team a message. We’ll reply to the email address you provide.</p><section className="legal-summary"><h2>Summary</h2><ul><li>Send account, payment, safety, advertising or legal questions to our team.</li><li>Include enough detail for us to understand the problem.</li><li>We’ll give you a reference number when your ticket is saved.</li><li>Do not include passwords or one-time security codes.</li></ul></section><section className="legal-card"><h2>Contact Circlo</h2><p>Email us directly at {supportEmail?<a href={"mailto:"+supportEmail}>{supportEmail}</a>:"Loading support email…"} .</p><form className="legal-form" onSubmit={sendTicket}><label>Your name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></label><label>Email address<input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label><label>Topic<select value={topic} onChange={e=>setTopic(e.target.value)}><option>Account</option><option>Payments and coins</option><option>Report a problem</option><option>Ads</option><option>Creator programme</option><option>Legal request</option><option>Other</option></select></label><label>Message<textarea required minLength={10} maxLength={5000} rows={5} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Tell us how we can help…"/></label><label>Screenshot (optional, up to 5 MB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setScreenshot(e.target.files?.[0]||null)}/></label>{screenshot&&<small className="legal-muted">{screenshot.name} · {(screenshot.size/1024/1024).toFixed(2)} MB</small>}{formError&&<p className="legal-error" role="alert">{formError}</p>}{ticketNotice&&<p className="legal-status" role="status">{ticketNotice}</p>}<button className="legal-action" disabled={sending}>{sending?"Sending…":"Send a message"}</button></form></section><section className="legal-card"><h2>Frequently asked questions</h2>{helpFaq.map(([q,a],i)=><div className="legal-faq" key={q}><button onClick={()=>setFaqOpen(faqOpen===i?null:i)} aria-expanded={faqOpen===i}>{q}<b>{faqOpen===i?"−":"+"}</b></button>{faqOpen===i&&<p>{a}</p>}</div>)}</section></>
   :doc?<><p className="legal-date">Last updated: {formatCircloDate(effectiveDate)} · Version {version}</p><section className="legal-summary"><h2>Summary</h2><ul>{summary.map((item,i)=><li key={i}>{item}</li>)}</ul></section><section className="legal-toc"><div className="legal-toc-head"><h2>On this page</h2><button onClick={()=>setExpandAll(v=>!v)}>{expandAll?"Collapse all":"Expand all"}</button></div>{sections.map((section,i)=><button key={section.heading} onClick={()=>{setExpandAll(false);setExpanded(i);jump("legal-section-"+i)}}><span>{i+1}. {section.heading}</span><b>›</b></button>)}</section><div className="legal-sections">{sections.map((section,i)=><section className="legal-section" id={"legal-section-"+i} key={section.heading}><button className="legal-section-toggle" aria-expanded={expandAll||expanded===i} onClick={()=>{setExpandAll(false);setExpanded(expanded===i?null:i);}}><span>{i+1}. {section.heading}</span><b>{expandAll||expanded===i?"−":"+"}</b></button>{(expandAll||expanded===i)&&<div className="legal-section-body">{section.body.map((paragraph,j)=><p key={j}>{paragraph}</p>)}{doc.key==="privacy"&&section.heading==="How we use information"&&<p>Read the <a href="/cookies" onClick={e=>{e.preventDefault();navigate("/cookies");}}>Cookie Policy</a> for more information.</p>}{doc.key==="terms"&&section.heading==="Privacy"&&<p><a href="/privacy" onClick={e=>{e.preventDefault();navigate("/privacy");}}>Read the Privacy Policy</a>.</p>}</div>}</section>)}</div></>
   :<><p className="legal-kicker">CIRCLO</p><h1>Page not found</h1><p>That page is not available.</p><button className="legal-action" onClick={()=>navigate("/legal")}>Open Legal Center</button></>}
   <section className="legal-footer-card"><h2>Questions?</h2><p>Contact us at {supportEmail?<a href={"mailto:"+supportEmail}>{supportEmail}</a>:"Loading support email…"} .</p><button className="legal-action" onClick={()=>navigate("/support")}>Contact support</button></section>
   <footer className="legal-footer"><button onClick={()=>navigate("/legal")}>Legal Center</button><span>© Circlo</span></footer>
  </main>
  {showTop&&<button className="legal-top" onClick={()=>window.scrollTo({top:0,behavior:"smooth"})}>↑ Back to top</button>}
 </div>;
}
