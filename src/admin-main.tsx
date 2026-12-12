import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import LegalAdmin from "./LegalAdmin";
import "./styles.css";
import "./legal.css";
import "./auth-checkbox.css";
import "./admin.css";

type AdminUser = { id:string; email:string; username:string; display_name:string };
const sections = [
  ["/admin/support","Support tickets"],
  ["/admin/legal","Legal policies"],
  ["/admin/settings/support-email","Support email"],
  ["/admin/revenue","Revenue"],
  ["/admin/ads-settings","Ads & reach"],
  ["/admin/ads-campaigns","Campaign review"],
  ["/admin/house-ads","House ads"]
] as const;
async function api<T>(url:string, options:RequestInit={}):Promise<T>{
  const response=await fetch(url,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
  const data=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
  if(!response.ok)throw new Error(data.error||"Request failed.");
  return data as T;
}
function AdminApp(){
 const [user,setUser]=useState<AdminUser|null>(null),[email,setEmail]=useState("adminsecurebank73@gmail.com"),[password,setPassword]=useState(""),[busy,setBusy]=useState(true),[error,setError]=useState(""),[path,setPath]=useState(location.pathname.startsWith("/admin/")?location.pathname:"/admin/support");
 async function confirmOwner(){
  const result=await api<{user:AdminUser|null}>("/api/auth/me");
  if(!result.user)throw new Error("Sign in to the owner account.");
  await api("/api/admin/monetization/revenue");
  setUser(result.user);
  setError("");
 }
 useEffect(()=>{void confirmOwner().catch(e=>{if(e instanceof Error&&e.message!=="Sign in to the owner account.")setError(e.message);}).finally(()=>setBusy(false));},[]);
 function navigate(next:string){history.pushState({}, "", next);setPath(next);window.scrollTo(0,0);}
 useEffect(()=>{const onPop=()=>setPath(location.pathname.startsWith("/admin/")?location.pathname:"/admin/support");addEventListener("popstate",onPop);return()=>removeEventListener("popstate",onPop);},[]);
 async function signIn(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{await api("/api/auth/login",{method:"POST",body:JSON.stringify({email,password,keepSignedIn:true})});await confirmOwner();setPassword("");}catch(e){setUser(null);setError(e instanceof Error?e.message:"Could not sign in.");}finally{setBusy(false);}}
 async function signOut(){setBusy(true);try{await api("/api/auth/logout",{method:"POST"});}catch{}setUser(null);setBusy(false);navigate("/");}
 if(busy)return <main className="admin-login-wrap"><section className="admin-login-card"><div className="admin-brand"><span className="brand-mark">c</span> Circlo Admin</div><p>Checking secure owner access…</p></section></main>;
 if(!user)return <main className="admin-login-wrap"><form className="admin-login-card" onSubmit={signIn}><div className="admin-brand"><span className="brand-mark">c</span> Circlo Admin</div><p className="admin-eyebrow">PRIVATE OWNER PORTAL</p><h1>Administrator sign in</h1><p className="admin-muted">This dashboard is separate from the public Circlo app. Only accounts with owner-level access can enter.</p>{error&&<p className="admin-error" role="alert">{error}</p>}<label>Email address<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="admin-submit" disabled={busy||!password}>{busy?"Checking…":"Sign in securely"}</button></form></main>;
 return <div className="admin-app"><header className="admin-topbar"><div className="admin-brand"><span className="brand-mark">c</span> Circlo Admin</div><div className="admin-account"><span>{user.email}</span><button onClick={()=>void signOut()}>Sign out</button></div></header><div className="admin-layout"><aside className="admin-nav"><p className="admin-eyebrow">OWNER CONSOLE</p>{sections.map(([href,label])=><button key={href} className={path===href?"active":""} onClick={()=>navigate(href)}>{label}</button>)}<p className="admin-nav-note">Protected by server-side owner permissions. Public users cannot access these tools.</p></aside><section className="admin-content"><div className="admin-page-heading"><div><p className="admin-eyebrow">CIRCLO CONTROL CENTER</p><h1>Administration</h1><p className="admin-muted">Manage platform operations, monetization, advertising and support.</p></div><span className="admin-owner-pill">Owner access</span></div><LegalAdmin path={path} navigate={navigate} close={()=>void signOut()}/></section></div></div>;
}
ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><AdminApp/></React.StrictMode>);
