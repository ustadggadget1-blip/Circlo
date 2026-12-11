import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type Section = "Home" | "Friends" | "Groups" | "Pages" | "Marketplace" | "Messages" | "Notifications";
type User = { id:string; username:string; display_name:string; avatar_key?:string|null; bio?:string|null; verified?:number|boolean };
type Post = { id:string; author_id:string; body:string; visibility:string; created_at:string; username:string; display_name:string; avatar_key?:string|null; reaction_count:number; comment_count:number; my_reaction:string|null };
type FriendRow = { id:string; user_id:string; username:string; display_name:string; avatar_key?:string|null; created_at?:string };
type Notice = { id:string; type:string; created_at:string; read_at:string|null; actor_username?:string|null; actor_display_name?:string|null; payload_json?:string };
type Group = {id:string;name:string;slug:string;description:string;privacy:string;membership_status:string|null;membership_role:string|null;member_count:number};
type Page = {id:string;name:string;slug:string;category:string|null;description:string;viewer_status:string|null;follower_count:number};
const navItems:{label:Section;icon:string}[]=[{label:"Home",icon:"⌂"},{label:"Friends",icon:"♧"},{label:"Groups",icon:"◎"},{label:"Pages",icon:"▤"},{label:"Marketplace",icon:"▱"},{label:"Messages",icon:"✉"},{label:"Notifications",icon:"♢"}];

async function api<T>(url:string, options:RequestInit={}):Promise<T>{
 const response=await fetch(url,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const data=await response.json().catch(()=>({error:"The server returned an unreadable response."}));
 if(!response.ok) throw new Error(data.error||"Request failed. Please try again.");
 return data as T;
}
function initials(name:string){return (name||"U").trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();}
function App(){
 const [active,setActive]=useState<Section>("Home");
 const [user,setUser]=useState<User|null>(null);
 const [authChecked,setAuthChecked]=useState(false);
 const [posts,setPosts]=useState<Post[]>([]);
 const [draft,setDraft]=useState("");
 const [visibility,setVisibility]=useState("public");
 const [loading,setLoading]=useState(false);
 const [posting,setPosting]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [search,setSearch]=useState("");
 const [searchResults,setSearchResults]=useState<User[]>([]);
 const [incoming,setIncoming]=useState<FriendRow[]>([]);
 const [outgoing,setOutgoing]=useState<FriendRow[]>([]);
 const [friends,setFriends]=useState<FriendRow[]>([]);
 const [groups,setGroups]=useState<Group[]>([]); const [pages,setPages]=useState<Page[]>([]);
 const [groupName,setGroupName]=useState(""); const [groupDescription,setGroupDescription]=useState(""); const [groupPrivacy,setGroupPrivacy]=useState("public");
 const [pageName,setPageName]=useState(""); const [pageCategory,setPageCategory]=useState(""); const [pageDescription,setPageDescription]=useState(""); const [creatingSpace,setCreatingSpace]=useState(false);
 const [notifications,setNotifications]=useState<Notice[]>([]);
 const [unread,setUnread]=useState(0);
 const [comments,setComments]=useState<Record<string,any[]>>({});
 const [commentDrafts,setCommentDrafts]=useState<Record<string,string>>({});
 const [openComments,setOpenComments]=useState<string|null>(null);
 const [busyIds,setBusyIds]=useState<string[]>([]);

 const loadMe=useCallback(async()=>{
  try{const data=await api<{user:User}>("/api/auth/me");setUser(data.user);}
  catch{setUser(null);}
  finally{setAuthChecked(true);}
 },[]);
 const loadFeed=useCallback(async()=>{
  setLoading(true);setError("");
  try{const data=await api<{posts:Post[]}>("/api/feed?limit=25");setPosts(data.posts||[]);}
  catch(e){setError(e instanceof Error?e.message:"Could not load your feed.");}
  finally{setLoading(false);}
 },[]);
 const loadFriends=useCallback(async()=>{
  try{const data=await api<{incoming:FriendRow[];outgoing:FriendRow[];friends:FriendRow[]}>("/api/friends/requests");setIncoming(data.incoming||[]);setOutgoing(data.outgoing||[]);setFriends(data.friends||[]);}
  catch(e){setError(e instanceof Error?e.message:"Could not load friends.");}
 },[]);
 const loadGroups=useCallback(async()=>{try{const data=await api<{groups:Group[]}>("/api/groups");setGroups(data.groups||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load groups.");}},[]);
 const loadPages=useCallback(async()=>{try{const data=await api<{pages:Page[]}>("/api/pages");setPages(data.pages||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load pages.");}},[]);
 const loadNotifications=useCallback(async()=>{
  try{const data=await api<{notifications:Notice[];unreadCount:number}>("/api/notifications");setNotifications(data.notifications||[]);setUnread(data.unreadCount||0);}
  catch(e){setError(e instanceof Error?e.message:"Could not load notifications.");}
 },[]);
 useEffect(()=>{void loadMe();},[loadMe]);
 useEffect(()=>{if(user){void loadFeed();}},[user,loadFeed]);
 useEffect(()=>{if(!user)return;if(active==="Friends")void loadFriends();if(active==="Groups")void loadGroups();if(active==="Pages")void loadPages();if(active==="Notifications")void loadNotifications();},[active,user,loadFriends,loadGroups,loadPages,loadNotifications]);
 useEffect(()=>{
  if(search.trim().length<2){setSearchResults([]);return;}
  const timer=window.setTimeout(async()=>{try{const data=await api<{users:User[]}>("/api/search?q="+encodeURIComponent(search.trim()));setSearchResults(data.users||[]);}catch(e){setError(e instanceof Error?e.message:"Search failed.");}},300);
  return()=>window.clearTimeout(timer);
 },[search]);

 async function publish(event:FormEvent){
  event.preventDefault();if(!draft.trim()||posting)return;
  setPosting(true);setError("");setNotice("");
  try{const data=await api<{post:Post}>("/api/posts",{method:"POST",body:JSON.stringify({text:draft.trim(),visibility})});setPosts(current=>[data.post,...current]);setDraft("");setNotice("Your post is live.");}
  catch(e){setError(e instanceof Error?e.message:"Post could not be published.");}
  finally{setPosting(false);}
 }
 async function reactTo(post:Post){
  const next=post.my_reaction==="like"?null:"like";
  setPosts(current=>current.map(p=>p.id===post.id?{...p,my_reaction:next,reaction_count:Math.max(0,p.reaction_count+(next?1:-1))}:p));
  try{const data=await api<{reaction:string|null;reactionCount:number}>("/api/posts/"+encodeURIComponent(post.id)+"/reaction",{method:"PUT",body:JSON.stringify({reaction:next})});setPosts(current=>current.map(p=>p.id===post.id?{...p,my_reaction:data.reaction,reaction_count:data.reactionCount}:p));}
  catch(e){setPosts(current=>current.map(p=>p.id===post.id?{...p,my_reaction:post.my_reaction,reaction_count:post.reaction_count}:p));setError(e instanceof Error?e.message:"Reaction failed. Try again.");}
 }
 async function toggleComments(postId:string){
  if(openComments===postId){setOpenComments(null);return;}
  setOpenComments(postId);
  if(comments[postId])return;
  try{const data=await api<{comments:any[]}>("/api/posts/"+encodeURIComponent(postId)+"/comments");setComments(current=>({...current,[postId]:data.comments||[]}));}
  catch(e){setError(e instanceof Error?e.message:"Could not load comments.");}
 }
 async function addComment(postId:string){
  const text=(commentDrafts[postId]||"").trim();if(!text)return;
  try{const data=await api<{comment:any}>("/api/posts/"+encodeURIComponent(postId)+"/comments",{method:"POST",body:JSON.stringify({text})});setComments(current=>({...current,[postId]:[...(current[postId]||[]),data.comment]}));setCommentDrafts(current=>({...current,[postId]:""}));setPosts(current=>current.map(p=>p.id===postId?{...p,comment_count:p.comment_count+1}:p));}
  catch(e){setError(e instanceof Error?e.message:"Comment could not be added.");}
 }
 async function sendRequest(userId:string){
  setBusyIds(current=>[...current,userId]);setError("");setNotice("");
  try{await api("/api/friends/requests",{method:"POST",body:JSON.stringify({userId})});setNotice("Friend request sent.");}
  catch(e){setError(e instanceof Error?e.message:"Friend request failed.");}
  finally{setBusyIds(current=>current.filter(x=>x!==userId));}
 }
 async function updateRequest(row:FriendRow,action:"accept"|"decline"|"cancel"){
  setBusyIds(current=>[...current,row.id]);
  try{await api("/api/friends/requests/"+encodeURIComponent(row.id),{method:"PATCH",body:JSON.stringify({action})});await loadFriends();setNotice(action==="accept"?"Friend request accepted.":"Request updated.");}
  catch(e){setError(e instanceof Error?e.message:"Could not update request.");}
  finally{setBusyIds(current=>current.filter(x=>x!==row.id));}
 }
 async function createGroup(event:FormEvent){event.preventDefault();if(!groupName.trim()||creatingSpace)return;setCreatingSpace(true);try{const data=await api<{group:Group}>("/api/groups",{method:"POST",body:JSON.stringify({name:groupName,description:groupDescription,privacy:groupPrivacy})});setGroups(current=>[data.group,...current]);setGroupName("");setGroupDescription("");setNotice("Your group has been created.");}catch(e){setError(e instanceof Error?e.message:"Group could not be created.");}finally{setCreatingSpace(false);}}
 async function joinGroup(group:Group){setBusyIds(current=>[...current,group.id]);try{const data=await api<{status:string}>("/api/groups/"+encodeURIComponent(group.id)+"/join",{method:"POST"});setGroups(current=>current.map(g=>g.id===group.id?{...g,membership_status:data.status}:g));setNotice(data.status==="pending"?"Request sent to the group admins.":"You joined the group.");}catch(e){setError(e instanceof Error?e.message:"Could not join group.");}finally{setBusyIds(current=>current.filter(x=>x!==group.id));}}
 async function createPage(event:FormEvent){event.preventDefault();if(!pageName.trim()||creatingSpace)return;setCreatingSpace(true);try{const data=await api<{page:Page}>("/api/pages",{method:"POST",body:JSON.stringify({name:pageName,category:pageCategory,description:pageDescription})});setPages(current=>[data.page,...current]);setPageName("");setPageCategory("");setPageDescription("");setNotice("Your page has been created.");}catch(e){setError(e instanceof Error?e.message:"Page could not be created.");}finally{setCreatingSpace(false);}}
 async function togglePageFollow(page:Page){setBusyIds(current=>[...current,page.id]);const following=page.viewer_status==="following";setPages(current=>current.map(p=>p.id===page.id?{...p,viewer_status:following?null:"following",follower_count:Math.max(0,p.follower_count+(following?-1:1))}:p));try{await api("/api/pages/"+encodeURIComponent(page.id)+"/follow",{method:following?"DELETE":"POST"});}catch(e){setPages(current=>current.map(p=>p.id===page.id?{...p,viewer_status:page.viewer_status,follower_count:page.follower_count}:p));setError(e instanceof Error?e.message:"Could not update page follow.");}finally{setBusyIds(current=>current.filter(x=>x!==page.id));}}
 async function markRead(){
  try{await api("/api/notifications",{method:"PATCH"});setNotifications(current=>current.map(n=>({...n,read_at:n.read_at||new Date().toISOString()})));setUnread(0);}
  catch(e){setError(e instanceof Error?e.message:"Could not update notifications.");}
 }
 function go(section:Section){setActive(section);setError("");setNotice("");}
 if(!authChecked)return <div className="boot-screen"><div className="brand-mark">c</div><strong>Opening Circlo…</strong></div>;
 if(!user)return <div className="auth-needed"><div className="brand-lockup"><span className="brand-mark">c</span><strong>circlo</strong></div><h1>Sign in to your circle</h1><p>Your Circlo session is not active. Sign in using the account sign-in screen to continue. Your existing login and account security have not been changed.</p><button onClick={()=>window.location.reload()}>I’ve signed in — refresh</button></div>;
 return <div className="app-shell">
  <header className="topbar">
   <button className="brand" onClick={()=>go("Home")} aria-label="Circlo home"><span className="brand-mark">c</span><span>circlo</span></button>
   <div className="search-wrap"><span aria-hidden="true">⌕</span><input aria-label="Search Circlo" placeholder="Search people by name or username" value={search} onChange={e=>setSearch(e.target.value)}/></div>
   <button className="avatar-button" aria-label="Account">{initials(user.display_name||user.username)}</button>
   {search.trim().length>=2&&<div className="search-results">{searchResults.length?searchResults.map(person=><div className="search-result" key={person.id}><span className="mini-avatar">{initials(person.display_name)}</span><div><strong>{person.display_name}</strong><small>@{person.username}</small></div><button disabled={busyIds.includes(person.id)} onClick={()=>void sendRequest(person.id)}>Add</button></div>):<p>No matching people yet.</p>}</div>}
  </header>
  <div className="layout">
   <aside className="sidebar"><div className="sidebar-heading">YOUR SPACE</div>{navItems.map(item=><button key={item.label} className={"nav-item "+(active===item.label?"selected":"")} onClick={()=>go(item.label)}><span className="nav-icon">{item.icon}</span><span>{item.label}</span>{item.label==="Notifications"&&unread>0&&<b className="nav-count">{unread}</b>}</button>)}<div className="sidebar-note">Your people. Your interests. Your Circlo.</div></aside>
   <main className="main-content">
    <div className="welcome-row"><div><p className="eyebrow">YOUR COMMUNITY, CONNECTED</p><h1>{active==="Home"?"Your world, in one circle.":active}</h1><p className="intro">Good to see you, {user.display_name||user.username}.</p></div><span className="status-pill"><i/> Connected</span></div>
    {error&&<div className="feedback error" role="alert">{error}<button onClick={()=>setError("")}>×</button></div>}{notice&&<div className="feedback success">{notice}<button onClick={()=>setNotice("")}>×</button></div>}
    {active==="Home"&&<section className="feed-column">
     <form className="composer-card" onSubmit={publish}><div className="composer-top"><div className="user-avatar">{initials(user.display_name||user.username)}</div><div><strong>What’s on your mind, {user.display_name||user.username}?</strong><p>Share something with your community.</p></div></div><textarea aria-label="Write a post" placeholder="Write something worth sharing…" maxLength={5000} value={draft} onChange={e=>setDraft(e.target.value)}/><div className="composer-actions"><label className="visibility-control">Audience <select value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="public">Public</option><option value="friends">Friends</option><option value="private">Only me</option></select></label><small>{draft.length}/5000</small><button disabled={!draft.trim()||posting}>{posting?"Publishing…":"Publish post"}</button></div></form>
     {loading&&posts.length===0&&<div className="loading-card">Loading your feed…</div>}
     {!loading&&posts.length===0&&<div className="empty-feed"><div className="empty-art"><span>c</span><i/><b/></div><h2>Your feed starts here</h2><p>Follow people, make friends and share your first post. Public posts from the Circlo community will appear here.</p></div>}
     {posts.map(post=><article className="post-card" key={post.id}><div className="post-head"><div className="user-avatar">{initials(post.display_name||post.username)}</div><div className="post-author"><strong>{post.display_name||post.username}</strong><small>@{post.username} · {new Date(post.created_at).toLocaleString()}</small></div><span className="audience-tag">{post.visibility}</span></div><p className="post-body">{post.body}</p><div className="post-stats"><span>{post.reaction_count} reactions</span><span>{post.comment_count} comments</span></div><div className="post-actions"><button className={post.my_reaction?"reacted":""} onClick={()=>void reactTo(post)}>{post.my_reaction?"♥ Liked":"♡ Like"}</button><button onClick={()=>void toggleComments(post.id)}>Comment</button></div>
      {openComments===post.id&&<div className="comments-area">{(comments[post.id]||[]).map(comment=><div className="comment-row" key={comment.id}><div className="comment-bubble"><strong>{comment.display_name||comment.username||"Member"}</strong><p>{comment.body}</p></div></div>)}<form className="comment-form" onSubmit={e=>{e.preventDefault();void addComment(post.id);}}><input aria-label="Write a comment" placeholder="Write a comment…" value={commentDrafts[post.id]||""} onChange={e=>setCommentDrafts(current=>({...current,[post.id]:e.target.value}))}/><button disabled={!(commentDrafts[post.id]||"").trim()}>Send</button></form></div>}
     </article>)}
    </section>}
    {active==="Friends"&&<section className="section-stack"><div className="section-card"><h2>Friend requests</h2>{incoming.length===0&&<p className="muted">No incoming requests right now.</p>}{incoming.map(row=><div className="person-row" key={row.id}><span className="mini-avatar">{initials(row.display_name)}</span><div><strong>{row.display_name}</strong><small>@{row.username}</small></div><button disabled={busyIds.includes(row.id)} onClick={()=>void updateRequest(row,"accept")}>Accept</button><button className="quiet-button" disabled={busyIds.includes(row.id)} onClick={()=>void updateRequest(row,"decline")}>Decline</button></div>)}</div><div className="section-card"><h2>Sent requests</h2>{outgoing.length===0&&<p className="muted">You have no pending sent requests.</p>}{outgoing.map(row=><div className="person-row" key={row.id}><span className="mini-avatar">{initials(row.display_name)}</span><div><strong>{row.display_name}</strong><small>@{row.username}</small></div><button className="quiet-button" disabled={busyIds.includes(row.id)} onClick={()=>void updateRequest(row,"cancel")}>Cancel</button></div>)}</div><div className="section-card"><h2>Your friends · {friends.length}</h2>{friends.length===0&&<p className="muted">Friends you connect with will appear here. Search for people above to send a request.</p>}{friends.map(row=><div className="person-row" key={row.user_id}><span className="mini-avatar">{initials(row.display_name)}</span><div><strong>{row.display_name}</strong><small>@{row.username}</small></div></div>)}</div></section>}
    {active==="Notifications"&&<section className="section-card"><div className="section-heading"><h2>Your notifications</h2><button className="quiet-button" onClick={()=>void markRead()} disabled={unread===0}>Mark all read</button></div>{notifications.length===0&&<p className="muted">You’re all caught up. New activity will appear here.</p>}{notifications.map(item=><div className={"notification-row "+(!item.read_at?"unread":"")} key={item.id}><span className="notification-dot"/><div><strong>{item.actor_display_name||"Circlo"} </strong><span>{item.type.replaceAll("_"," ")}</span><small>{new Date(item.created_at).toLocaleString()}</small></div></div>)}</section>}
    {active==="Groups"&&<section className="section-stack">
<form className="section-card create-space-form" onSubmit={createGroup}><h2>Create a group</h2><p className="muted">Bring people together around a shared interest.</p><input required minLength={3} maxLength={80} placeholder="Group name" value={groupName} onChange={e=>setGroupName(e.target.value)}/><textarea maxLength={1000} placeholder="What is this group about?" value={groupDescription} onChange={e=>setGroupDescription(e.target.value)}/><div className="form-actions"><label>Privacy <select value={groupPrivacy} onChange={e=>setGroupPrivacy(e.target.value)}><option value="public">Public</option><option value="private">Private · request to join</option></select></label><button disabled={!groupName.trim()||creatingSpace}>{creatingSpace?"Creating…":"Create group"}</button></div></form>
<div className="section-card"><div className="section-heading"><h2>Discover groups</h2><span className="muted">{groups.length} groups</span></div>{groups.length===0&&<p className="muted">No groups yet. Create one to start a community.</p>}{groups.map(group=><div className="space-row" key={group.id}><div className="space-avatar">◎</div><div className="space-info"><strong>{group.name}</strong><small>{group.privacy} · {group.member_count} members</small>{group.description&&<p>{group.description}</p>}</div>{group.membership_status==="active"?<span className="joined-label">Joined</span>:group.membership_status==="pending"?<span className="joined-label">Pending</span>:<button disabled={busyIds.includes(group.id)} onClick={()=>void joinGroup(group)}>{busyIds.includes(group.id)?"…":group.privacy==="private"?"Request":"Join"}</button>}</div>)}</div></section>}
{active==="Pages"&&<section className="section-stack">
<form className="section-card create-space-form" onSubmit={createPage}><h2>Create a page</h2><p className="muted">Build a public presence for a business, creator or community.</p><input required minLength={2} maxLength={80} placeholder="Page name" value={pageName} onChange={e=>setPageName(e.target.value)}/><input maxLength={60} placeholder="Category (optional)" value={pageCategory} onChange={e=>setPageCategory(e.target.value)}/><textarea maxLength={1000} placeholder="Describe this page…" value={pageDescription} onChange={e=>setPageDescription(e.target.value)}/><div className="form-actions"><span className="muted">You will be the page administrator.</span><button disabled={!pageName.trim()||creatingSpace}>{creatingSpace?"Creating…":"Create page"}</button></div></form>
<div className="section-card"><div className="section-heading"><h2>Discover pages</h2><span className="muted">{pages.length} pages</span></div>{pages.length===0&&<p className="muted">No pages yet. Create a page to establish your presence.</p>}{pages.map(page=><div className="space-row" key={page.id}><div className="space-avatar page-avatar">▤</div><div className="space-info"><strong>{page.name}</strong><small>{page.category||"Community page"} · {page.follower_count} followers</small>{page.description&&<p>{page.description}</p>}</div>{page.viewer_status==="owner"?<span className="joined-label">Owner</span>:<button className={page.viewer_status==="following"?"quiet-button":""} disabled={busyIds.includes(page.id)} onClick={()=>void togglePageFollow(page)}>{busyIds.includes(page.id)?"…":page.viewer_status==="following"?"Following":"Follow"}</button>}</div>)}</div></section>}
{!["Home","Friends","Groups","Pages","Notifications"].includes(active)&&<section className="empty-section"><div className="section-symbol">{navItems.find(item=>item.label===active)?.icon}</div><h2>{active} is next</h2><p>This section will be connected to its server-backed features in the next build stage. Your account and existing data remain unchanged.</p><button className="back-home" onClick={()=>go("Home")}>Back to home</button></section>}
   </main>
   <aside className="right-rail"><div className="rail-card"><div className="rail-title">THE CIRCLO PLAN</div><h3>Built around community.</h3><p>Connect with friends, join groups, follow pages and discover what matters to you.</p><div className="rail-divider"/><div className="rail-foot">Your feed and connections are loaded from Circlo’s server.</div></div></aside>
  </div>
  <nav className="mobile-nav" aria-label="Mobile navigation">{navItems.slice(0,5).map(item=><button key={item.label} className={active===item.label?"mobile-active":""} onClick={()=>go(item.label)}><span>{item.icon}</span><small>{item.label}</small></button>)}</nav>
 </div>;
}
export default App;
