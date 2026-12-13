import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import ReactDOM from "react-dom/client";
const LegalAdmin=lazy(()=>import("./LegalAdmin"));
const PeopleAdmin=lazy(()=>import("./PeopleAdmin"));
const OperationsAdmin=lazy(()=>import("./OperationsAdmin"));
const AnnouncementAdmin=lazy(()=>import("./AnnouncementAdmin"));
const AdsAdmin=lazy(()=>import("./AdsAdmin"));
const FinanceAdmin=lazy(()=>import("./FinanceAdmin"));
const SecurityAdmin=lazy(()=>import("./SecurityAdmin"));
const ModerationAdmin=lazy(()=>import("./ModerationAdmin"));
const CommandAdmin=lazy(()=>import("./CommandAdmin"));
const CircloAIAdmin=lazy(()=>import("./CircloAIAdmin"));
const AppealsAdmin=lazy(()=>import("./AppealsAdmin"));
const MonetizationAdmin=lazy(()=>import("./MonetizationAdmin"));
import "./styles.css";
import "./legal.css";
import "./auth-checkbox.css";
import "./admin.css";

type AdminUser = { id:string; email:string; username:string; display_name:string };
type NavItem = { label:string; path:string; icon:string; implemented?:boolean };
const groups:{title:string;items:NavItem[]}[] = [
 {title:"Overview",items:[{label:"Dashboard",path:"/admin",icon:"⌂",implemented:true}]},
 {title:"People",items:[{label:"Users",path:"/admin/users",icon:"♙",implemented:true},{label:"Account appeals",path:"/admin/appeals",icon:"↗",implemented:true},{label:"Verification badges",path:"/admin/verification",icon:"✓",implemented:true},{label:"Creator applications",path:"/admin/creators",icon:"✦",implemented:true},{label:"Support tickets",path:"/admin/support",icon:"▤",implemented:true}]},
 {title:"Content",items:[{label:"Reports queue",path:"/admin/reports",icon:"⚑",implemented:true},{label:"AI moderation",path:"/admin/moderation",icon:"✧",implemented:true},{label:"Posts and reels",path:"/admin/content/posts",icon:"▧",implemented:true},{label:"Groups",path:"/admin/content/groups",icon:"♧",implemented:true},{label:"Marketplace listings",path:"/admin/content/marketplace",icon:"▣",implemented:true}]},
 {title:"Money",items:[{label:"Revenue",path:"/admin/revenue",icon:"＄",implemented:true},{label:"Wallets and ledger",path:"/admin/wallets",icon:"◫",implemented:true},{label:"Coin packs and gifts",path:"/admin/store",icon:"◇",implemented:true},{label:"Payout requests",path:"/admin/payouts",icon:"⇧",implemented:true},{label:"Platform withdrawals",path:"/admin/withdrawals",icon:"⇧",implemented:true},{label:"Finance pricing & currencies",path:"/admin/finance-pricing",icon:"¤",implemented:true},{label:"Refunds",path:"/admin/refunds",icon:"↶",implemented:true}]},
 {title:"Ads",items:[{label:"Campaign review",path:"/admin/ads-campaigns",icon:"◉",implemented:true},{label:"All ads",path:"/admin/ads",icon:"▤",implemented:true},{label:"House ads",path:"/admin/house-ads",icon:"▣",implemented:true},{label:"Pricing and reach",path:"/admin/ads-settings",icon:"⌁",implemented:true}]},
 {title:"Communication",items:[{label:"Circlo AI",path:"/admin/ai",icon:"✧",implemented:true},{label:"Announcements",path:"/admin/announcements",icon:"◌",implemented:true},{label:"Legal policies",path:"/admin/legal",icon:"§",implemented:true},{label:"Support email",path:"/admin/settings/support-email",icon:"✉",implemented:true}]},
 {title:"System",items:[{label:"Settings",path:"/admin/settings",icon:"⚙",implemented:true},{label:"Staff and roles",path:"/admin/staff",icon:"♧",implemented:true},{label:"Audit log",path:"/admin/audit",icon:"≡",implemented:true},{label:"Security centre",path:"/admin/security",icon:"⬡",implemented:true}]}
];
const allItems=groups.flatMap(g=>g.items);
async function api<T>(url:string, options:RequestInit={}):Promise<T>{
 const response=await fetch(url,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const data=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
 if(!response.ok)throw new Error(data.error||"Request failed.");
 return data as T;
}
function Dashboard({navigate}:{navigate:(path:string)=>void}){
 const [stats,setStats]=useState<{revenue:number;campaigns:number;tickets:number;ads:number}|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState("");
 async function refresh(){
  setError("");
  const results=await Promise.allSettled([
   api<{settings:any[]}>("/api/admin/monetization/revenue"),
   api<{campaigns:any[]}>("/api/admin/ads/campaigns"),
   api<{tickets:any[]}>("/api/admin/support/tickets"),
   api<{ads:any[]}>("/api/admin/ads/house")
  ]);
  const failed=results.filter(x=>x.status==="rejected").length;
  if(results.some(x=>x.status==="fulfilled")){
   const value=(i:number)=>results[i].status==="fulfilled"?(results[i] as PromiseFulfilledResult<any>).value:null;
   const rev=value(0),campaigns=value(1),tickets=value(2),ads=value(3);
   setStats({revenue:rev?.settings?.length??0,campaigns:campaigns?.campaigns?.length??0,tickets:tickets?.tickets?.filter((t:any)=>!["closed","resolved"].includes(String(t.status||"").toLowerCase())).length??0,ads:ads?.ads?.length??0});
  }
  if(failed)setError(failed+" dashboard data source"+(failed===1?" could not":"s could not")+" be loaded. Values shown are from successful sources only.");
  setLoading(false);
 }
 useEffect(()=>{void refresh();},[]);
 const cards=[{label:"Revenue rules",value:stats?.revenue,detail:"Configured earning categories",path:"/admin/revenue"},{label:"Campaign review",value:stats?.campaigns,detail:"Campaigns returned by review queue",path:"/admin/ads-campaigns"},{label:"Open support tickets",value:stats?.tickets,detail:"Tickets not marked closed or resolved",path:"/admin/support"},{label:"House ads",value:stats?.ads,detail:"Admin-run ads returned by the service",path:"/admin/house-ads"}];
 return <section className="admin-dashboard">
  <div className="admin-dashboard-heading"><div><p className="admin-eyebrow">PLATFORM OVERVIEW</p><h2>Good to see you</h2><p>Live operational counts from the admin services.</p></div><button className="admin-refresh" disabled={loading} onClick={()=>{setLoading(true);void refresh();}}>↻ Refresh</button></div>
  {error&&<p className="admin-dashboard-warning" role="status">{error}</p>}
  <div className="admin-dashboard-stats">{cards.map(card=><button className="admin-dashboard-stat" key={card.path} onClick={()=>navigate(card.path)}><span>{card.label}</span><strong>{loading&&stats===null?"—":card.value??"—"}</strong><small>{card.detail}</small><b>Open section →</b></button>)}</div>
  <div className="admin-dashboard-lower"><section className="admin-dashboard-panel"><h3>Needs attention</h3><p>Review pending campaigns, answer customer support, and check your monetization configuration.</p><div className="admin-quick-links">{[{label:"Campaign review",path:"/admin/ads-campaigns"},{label:"Support tickets",path:"/admin/support"},{label:"Revenue settings",path:"/admin/revenue"},{label:"Pricing and reach",path:"/admin/ads-settings"},{label:"Security centre",path:"/admin/security"}].map(x=><button key={x.path} onClick={()=>navigate(x.path)}>{x.label}<span>→</span></button>)}</div></section><section className="admin-dashboard-panel"><h3>System status</h3><p>Security Centre records failed admin access, server errors, privileged login events and incident responses. Review alerts and enable owner authenticator MFA.</p><span className="admin-live-indicator"><i/> Admin session active</span></section></div>
 </section>;
}
function AdminApp(){
 const [user,setUser]=useState<AdminUser|null>(null),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[busy,setBusy]=useState(true),[error,setError]=useState("");
 const [path,setPath]=useState(location.pathname.startsWith("/admin")?location.pathname:"/admin"),[drawer,setDrawer]=useState(false),[profile,setProfile]=useState(false),[searchOpen,setSearchOpen]=useState(false),[search,setSearch]=useState("");
 const [showPassword,setShowPassword]=useState(false),[mfaRequired,setMfaRequired]=useState(false),[mfaCode,setMfaCode]=useState("");
 async function confirmOwner(){const result=await api<{user:AdminUser|null}>("/api/auth/me");if(!result.user)throw new Error("Sign in to the owner account.");await api("/api/admin/monetization/revenue");setUser(result.user);setError("");}
 useEffect(()=>{void confirmOwner().catch(e=>{if(e instanceof Error&&e.message!=="Sign in to the owner account.")setError(e.message);}).finally(()=>setBusy(false));},[]);
 function navigate(next:string){history.pushState({}, "", next);setPath(next);setDrawer(false);setProfile(false);setSearchOpen(false);window.scrollTo(0,0);}
 useEffect(()=>{const onPop=()=>{setPath(location.pathname.startsWith("/admin")?location.pathname:"/admin");setDrawer(false);};addEventListener("popstate",onPop);return()=>removeEventListener("popstate",onPop);},[]);
 async function signIn(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const result=await api<{mfaRequired?:boolean}>("/api/auth/login",{method:"POST",body:JSON.stringify({email,password,keepSignedIn:true,...(mfaRequired?{totpCode:mfaCode}:{})})});if(result.mfaRequired){setMfaRequired(true);setError("Enter the current six-digit code from your authenticator app.");return;}await confirmOwner();setPassword("");setMfaCode("");setMfaRequired(false);}catch(e){setUser(null);setError(e instanceof Error?e.message:"Could not sign in.");}finally{setBusy(false);}}
 async function signOut(){setBusy(true);try{await api("/api/auth/logout",{method:"POST"});}catch{}setUser(null);setPassword("");setBusy(false);setProfile(false);navigate("/");}
 useEffect(()=>{if(!user)return;let idleTimer:number;const expire=()=>{void api("/api/auth/logout",{method:"POST"}).catch(()=>{}).finally(()=>{setUser(null);setPassword("");setError("Your admin session expired after 30 minutes of inactivity. Please sign in again.");setProfile(false);history.replaceState({},"","/");setPath("/");});};const reset=()=>{window.clearTimeout(idleTimer);idleTimer=window.setTimeout(expire,30*60*1000);};const events=["pointerdown","keydown","touchstart","mousemove","scroll"];events.forEach(name=>window.addEventListener(name,reset,{passive:true}));reset();const heartbeat=window.setInterval(()=>{void api<{user:AdminUser|null}>("/api/auth/me").then(v=>{if(!v.user)expire();}).catch(()=>expire());},10*60*1000);return()=>{window.clearTimeout(idleTimer);window.clearInterval(heartbeat);events.forEach(name=>window.removeEventListener(name,reset));};},[user]);
 const current=allItems.find(x=>x.path===path), title=path==="/admin"?"Dashboard":path==="/admin/profile"?"Owner profile":current?.label||"Admin";
 const filtered=useMemo(()=>allItems.filter(x=>x.label.toLowerCase().includes(search.toLowerCase())),[search]);
 if(busy)return <main className="admin-login-wrap"><section className="admin-login-card"><div className="admin-brand"><span className="brand-mark">c</span> Circlo Admin</div><div className="admin-skeleton-line"/><div className="admin-skeleton-line short"/></section></main>;
 if(!user)return <main className="admin-login-wrap"><form className="admin-login-card" onSubmit={signIn}><div className="admin-brand"><span className="brand-mark">c</span> Circlo Admin</div><h1>Administrator sign in</h1><p className="admin-muted">Private owner portal. Access is checked by the server.</p>{error&&<p className="admin-error" role="alert">{error}</p>}<label>Email address<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<div className="admin-password-wrap"><input type={showPassword?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" aria-label={showPassword?"Hide password":"Show password"} onClick={()=>setShowPassword(v=>!v)}>{showPassword?"Hide":"Show"}</button></div></label>{mfaRequired&&<><label>Authenticator code or one-time recovery code<input type="text" autoComplete="one-time-code" maxLength={24} required value={mfaCode} onChange={e=>setMfaCode(e.target.value.replace(/[^a-zA-Z0-9]/g,"").slice(0,24).toUpperCase())} placeholder="Authenticator or recovery code"/></label><button type="button" className="admin-secondary" onClick={()=>{setMfaRequired(false);setMfaCode("");setError("");}}>Back to password sign-in</button></>}<button className="admin-submit" disabled={busy||!password||(mfaRequired&&mfaCode.length<6)}>{busy?"Checking…":mfaRequired?"Verify authenticator code":"Sign in securely"}</button></form></main>;
 return <div className="admin-app">
  <header className="admin-topbar">
   <button className="admin-icon-button admin-menu-trigger" aria-label="Open navigation" onClick={()=>setDrawer(true)}>☰</button>
   <button className="admin-brand admin-brand-button" onClick={()=>navigate("/admin")}><span className="brand-mark">c</span><span>Circlo <b>Admin</b></span></button>
   <div className="admin-header-actions">
    <button className="admin-icon-button" aria-label="Search admin pages" onClick={()=>setSearchOpen(v=>!v)}>⌕</button>
    <button className="admin-avatar" aria-label="Account menu" onClick={()=>setProfile(v=>!v)}>{(user.display_name||user.email).slice(0,1).toUpperCase()}</button>
   </div>
   {profile&&<div className="admin-profile-menu"><strong>{user.display_name||user.email}</strong><small>{user.email}</small><span className="admin-owner-pill">Owner</span><button onClick={()=>{setProfile(false);navigate("/admin/profile");}}>Profile</button><button className="danger-text" onClick={()=>void signOut()}>Sign out</button></div>}
  </header>
  {searchOpen&&<div className="admin-global-search"><span>⌕</span><input autoFocus placeholder="Search admin pages…" value={search} onChange={e=>setSearch(e.target.value)}/><button onClick={()=>{setSearch("");setSearchOpen(false);}}>Close</button><div className="admin-search-results">{filtered.slice(0,8).map(x=><button key={x.path} onClick={()=>navigate(x.path)}>{x.label}<span>›</span></button>)}</div></div>}
  <div className="admin-workspace">
   <aside className="admin-sidebar">{groups.map(group=><section className="admin-nav-group" key={group.title}><h2>{group.title}</h2>{group.items.map(item=><button key={item.path} className={"admin-nav-item "+(path===item.path?"active":"")} onClick={()=>navigate(item.path)}><span className="admin-nav-icon">{item.icon}</span><span>{item.label}</span></button>)}</section>)}</aside>
   {drawer&&<div className="admin-drawer-layer" onClick={()=>setDrawer(false)}><aside className="admin-drawer" onClick={e=>e.stopPropagation()}><div className="admin-drawer-head"><strong>Circlo Admin</strong><button onClick={()=>setDrawer(false)}>×</button></div>{groups.map(group=><section className="admin-nav-group" key={group.title}><h2>{group.title}</h2>{group.items.map(item=><button key={item.path} className={"admin-nav-item "+(path===item.path?"active":"")} onClick={()=>navigate(item.path)}><span className="admin-nav-icon">{item.icon}</span><span>{item.label}</span></button>)}</section>)}</aside></div>}
   <main className="admin-main">
    <div className="admin-mobile-title"><button onClick={()=>history.length>1?history.back():navigate("/admin")}>←</button><div><h1>{title}</h1>{path!=="/admin"&&<p><button onClick={()=>navigate("/admin")}>Dashboard</button> / {title}</p>}</div></div>
    <Suspense fallback={<section className="admin-coming-soon" role="status"><h2>Loading admin section…</h2><p>Preparing this section.</p></section>}>
    {path==="/admin"?<Dashboard navigate={navigate}/>:path==="/admin/ai"?<CircloAIAdmin/>:path==="/admin/revenue"||path==="/admin/ads-campaigns"||path==="/admin/house-ads"||path==="/admin/ads-settings"?<MonetizationAdmin path={path}/>:path==="/admin/appeals"?<AppealsAdmin/>:path==="/admin/commands"?<CommandAdmin/>:path==="/admin/security"?<SecurityAdmin/>:path==="/admin/moderation"?<ModerationAdmin/>:path==="/admin/users"||path==="/admin/reports"||path==="/admin/audit"||path==="/admin/verification"?<PeopleAdmin path={path}/>:path==="/admin/announcements"?<AnnouncementAdmin/>:path==="/admin/ads"?<AdsAdmin/>:path==="/admin/payouts"||path==="/admin/withdrawals"||path==="/admin/finance-pricing"||path==="/admin/refunds"?<FinanceAdmin path={path}/>:(path==="/admin/creators"||path==="/admin/content/posts"||path==="/admin/content/groups"||path==="/admin/content/marketplace"||path==="/admin/wallets"||path==="/admin/store"||path==="/admin/staff"||path==="/admin/settings")?<OperationsAdmin path={path}/>:path==="/admin/profile"?<section className="admin-dashboard-panel"><h2>Owner profile</h2><p>This is the signed-in owner account for the private Circlo administration portal.</p><p><strong>Name:</strong> {user.display_name||"Not set"}</p><p><strong>Email:</strong> {user.email}</p><p><strong>Account ID:</strong> {user.id}</p><p><strong>Access:</strong> Owner</p><div className="admin-quick-links"><button onClick={()=>navigate("/admin")}>Back to dashboard <span>→</span></button><button onClick={()=>void signOut()}>Sign out <span>→</span></button></div></section>:current?.implemented?<LegalAdmin path={path} navigate={navigate} close={()=>void signOut()}/>:<section className="admin-coming-soon"><h2>{title}</h2><p>This section is listed in the new navigation, but its data and server-authorized actions are not implemented in the current admin API yet. It is intentionally not displaying sample or invented records.</p><button onClick={()=>navigate("/admin")}>Back to dashboard</button></section>}
    </Suspense>
   </main>
  </div>
 </div>;
}
ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><AdminApp/></React.StrictMode>);
