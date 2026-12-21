import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

export type PostMenuPost = {
 id:string; author_id:string; body:string; username:string; display_name:string;
 visibility:string; sharing_enabled?:number; shared_post_id?:string|null;
 shared_post?:{id:string}|null; share_id?:string|null; edited_at?:string|null; comments_enabled?:number; reaction_count?:number;
};
type Props={
 post:PostMenuPost; currentUserId:string; anchor:HTMLElement|null; isFollowing?:boolean;
 onClose:()=>void; onAction:(action:string,extra?:Record<string,unknown>)=>Promise<boolean>;
 onEdit:()=>void; onNotice:(message:string)=>void;
};
type Prefs={isSaved:boolean;notificationsEnabled:boolean;isFollowing:boolean;isPinned:boolean;commentsEnabled:boolean};
function MenuIcon({name}:{name:string}){
 const paths:Record<string,ReactNode>={
  bookmark:<path d="M6 4h12v17l-6-4-6 4z"/>,bell:<><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
  eyeOff:<><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.2 9.5 7-.4 1.2-1.3 2.4-2.5 3.5M6.2 6.2C4.2 7.5 3 9.5 2.5 12c.6 1.7 2.1 3.5 4.1 4.7A10 10 0 0 0 12 19c1.1 0 2.1-.2 3-.5"/></>,
  clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  userMinus:<><circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M17 11h6"/></>,
  flag:<><path d="M5 21V4"/><path d="M5 4c6-4 8 4 14 0v11c-6 4-8-4-14 0"/></>,
  ban:<><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></>,
  copy:<><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
  edit:<><path d="m4 16-.8 4.8L8 20l11-11-4-4z"/><path d="m13.5 6.5 4 4"/></>,
  users:<><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 8v6M17 11h6"/></>,
  message:<><path d="M21 11.5a8.5 8.5 0 0 1-9 8.5 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7A8.4 8.4 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8z"/></>,
  share:<><path d="M12 16V3m-5 5 5-5 5 5"/><path d="M5 13v7h14v-7"/></>,
  pin:<><path d="m16 3 5 5-4 1-4 4 1 4-2 2-3-6-5-5 2-2 4 1 4-4z"/><path d="m4 20 5-5"/></>,
  trash:<><path d="M3 6h18M8 6V4h8v2m3 0-1 15H6L5 6"/><path d="M10 11v6M14 11v6"/></>,
  link:<><path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1"/></>,
  chart:<><path d="M4 20V4M4 20h17"/><path d="m7 15 4-4 3 2 6-7"/></>,
  eye:<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
 };
 return <svg viewBox="0 0 24 24" aria-hidden="true" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]||paths.eye}</svg>;
}
export default function PostActionMenu({post,currentUserId,anchor,isFollowing=false,onClose,onAction,onEdit,onNotice}:Props){
 const root=useRef<HTMLDivElement|null>(null),closeRef=useRef(onClose),[position,setPosition]=useState<{top:number;left:number;maxHeight:number}>({top:8,left:8,maxHeight:400});
 const [prefs,setPrefs]=useState<Prefs>({isSaved:false,notificationsEnabled:false,isFollowing,isPinned:false,commentsEnabled:true});
 const [sheet,setSheet]=useState<"report"|"block"|"delete"|"audience"|null>(null);
 const [reason,setReason]=useState(""),[details,setDetails]=useState(""),[audience,setAudience]=useState(post.visibility),[busy,setBusy]=useState(false);
 closeRef.current=onClose;
 const owner=post.author_id===currentUserId&&!post.shared_post_id;
 const myShare=post.author_id===currentUserId&&!!post.share_id&&!!post.shared_post_id;
 const name=post.display_name||post.username;
 const run=async(action:string,extra?:Record<string,unknown>,message?:string)=>{
  if(busy)return false;setBusy(true);
  try{const ok=await onAction(action,extra);if(ok){if(message)onNotice(message);onClose();}return ok;}
  finally{setBusy(false);}
 };
 useEffect(()=>{let live=true;fetch("/api/posts/"+encodeURIComponent(post.id)+"/actions",{credentials:"same-origin"}).then(r=>r.ok?r.json():null).then(data=>{if(live&&data)setPrefs({isSaved:!!data.isSaved,notificationsEnabled:!!data.notificationsEnabled,isFollowing:!!data.isFollowing,isPinned:!!data.isPinned,commentsEnabled:data.commentsEnabled!==false});}).catch(()=>{});return()=>{live=false;};},[post.id]);
 useLayoutEffect(()=>{if(!anchor)return;const rect=anchor.getBoundingClientRect(),width=Math.min(300,window.innerWidth-32),estimated=owner?520:500,below=window.innerHeight-rect.bottom-16,above=rect.top-16,flip=below<Math.min(estimated,360)&&above>below;const maxHeight=Math.max(96,(flip?above:below));const height=Math.min(estimated,maxHeight);setPosition({top:Math.max(8,Math.min(flip?rect.top-height-6:rect.bottom+6,window.innerHeight-height-8)),left:Math.max(16,Math.min(rect.right-width,window.innerWidth-width-16)),maxHeight});},[anchor,owner,sheet]);
 useEffect(()=>{
  const closeFromOutside=(event:PointerEvent)=>{const target=event.target;if(target instanceof Node&&(root.current?.contains(target)||anchor?.contains(target)||(target instanceof Element&&!!target.closest(".post-menu-sheet-backdrop"))))return;event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();closeRef.current();};
  const closeOnScroll=()=>closeRef.current();const closeOnBack=()=>closeRef.current();const closeOnKey=(event:KeyboardEvent)=>{if(event.key==="Escape"||event.key==="Backspace"){event.preventDefault();closeRef.current();}};
  const marker={...window.history.state,circloPostMenu:post.id};window.history.pushState(marker,"",window.location.href);document.addEventListener("pointerdown",closeFromOutside,true);window.addEventListener("scroll",closeOnScroll,true);window.addEventListener("popstate",closeOnBack);document.addEventListener("keydown",closeOnKey);
  return()=>{document.removeEventListener("pointerdown",closeFromOutside,true);window.removeEventListener("scroll",closeOnScroll,true);window.removeEventListener("popstate",closeOnBack);document.removeEventListener("keydown",closeOnKey);if(window.history.state?.circloPostMenu===post.id)window.history.back();};
 },[post.id]);
 const row=(label:string,icon:string,action:()=>void,description?:string,danger=false)=><button type="button" className={"post-action-menu-row"+(danger?" danger":"")} onClick={action} disabled={busy}><MenuIcon name={icon}/><span><strong>{label}</strong>{description&&<small>{description}</small>}</span></button>;
 const submitReport=async()=>{if(!reason||details.trim().length<5)return;const ok=await run("report",{reason,details:details.trim()},"Thanks, we'll review this");if(ok)setSheet(null);};
 const submitAudience=async()=>{const ok=await run("audience",{visibility:audience},"Audience updated");if(ok)setSheet(null);};
 return <><div ref={root} className="post-action-menu post-action-menu-anchored" style={{position:"fixed",top:position.top,left:position.left,width:"min(300px, calc(100vw - 32px))",maxHeight:position.maxHeight,overflowY:"auto",zIndex:1200}} role="menu" aria-label="Post options">
  {post.shared_post_id&&row("View original post","eye",()=>{onClose();window.dispatchEvent(new CustomEvent("circlo:view-original-post",{detail:{postId:post.shared_post?.id||post.shared_post_id}}));})}
  {post.share_id&&post.author_id===currentUserId&&!owner&&row("Delete my share","trash",()=>setSheet("delete"),undefined,true)}
  {owner?<>
   {row("Edit post","edit",()=>{onClose();onEdit();})}
   {row("Change audience","users",()=>setSheet("audience"))}
   {row(prefs.commentsEnabled?"Turn off comments":"Turn on comments","message",()=>void run(prefs.commentsEnabled?"comments_off":"comments_on",undefined,prefs.commentsEnabled?"Comments turned off":"Comments turned on"))}
   {row(post.sharing_enabled===0?"Turn on sharing":"Turn off sharing","share",()=>void run(post.sharing_enabled===0?"sharing_on":"sharing_off",undefined,post.sharing_enabled===0?"Sharing turned on":"Sharing turned off"))}
   {row(prefs.isPinned?"Unpin from profile":"Pin to profile","pin",()=>void run(prefs.isPinned?"unpin":"pin",undefined,prefs.isPinned?"Post unpinned":"Post pinned"))}
   {row(prefs.isSaved?"Unsave post":"Save post","bookmark",()=>void run(prefs.isSaved?"unsave":"save",undefined,prefs.isSaved?"Post removed from Saved":"Post saved"),"Add this to your saved items")}
   {row("Copy link","copy",()=>void run("copy",undefined,"Link copied"))}   {row("Delete post","trash",()=>setSheet("delete"),undefined,true)}
  </>:myShare?<> 
   {row(prefs.isSaved?"Unsave post":"Save post","bookmark",()=>void run(prefs.isSaved?"unsave":"save",undefined,prefs.isSaved?"Post removed from Saved":"Post saved"))}
   {row("Copy link","copy",()=>void run("copy",undefined,"Link copied"))}
  </>:<>
   {row(prefs.isSaved?"Unsave post":"Save post","bookmark",()=>void run(prefs.isSaved?"unsave":"save",undefined,prefs.isSaved?"Post removed from Saved":"Post saved"),"Add this to your saved items")}
   {row(prefs.notificationsEnabled?"Turn off notifications for this post":"Turn on notifications for this post","bell",()=>void run(prefs.notificationsEnabled?"notifications_off":"notifications_on",undefined,prefs.notificationsEnabled?"Post notifications off":"Post notifications on"))}
   {row("Hide post","eyeOff",()=>void run("hide",undefined,"Post hidden"),"See fewer posts like this")}
   {row("Snooze "+name+" for 30 days","clock",()=>void run("snooze",undefined,"You'll see fewer posts from "+name),"Temporarily stop seeing their posts")}
   {row(prefs.isFollowing?"Unfollow "+name:"Follow "+name,prefs.isFollowing?"userMinus":"users",()=>void run(prefs.isFollowing?"unfollow":"follow",undefined,prefs.isFollowing?"You unfollowed "+name:"You are now following "+name),prefs.isFollowing?"Stop seeing their posts but stay friends":undefined)}
   {row("Report post","flag",()=>setSheet("report"))}
   {row("Block "+name,"ban",()=>setSheet("block"))}
   {row("Copy link","copy",()=>void run("copy",undefined,"Link copied"))}
  </>}
  </div>
  {sheet&&<div className="post-menu-sheet-backdrop" role="dialog" aria-modal="true" onClick={()=>sheet!=="delete"&&setSheet(null)}><section className="post-menu-sheet" onClick={e=>e.stopPropagation()}>
   <header><strong>{sheet==="report"?"Report post":sheet==="block"?"Block "+name+"?":sheet==="delete"?(post.share_id&&post.author_id===currentUserId?"Delete your share?":"Delete this post?"):"Change audience"}</strong><button type="button" onClick={()=>setSheet(null)} aria-label="Close">×</button></header>
   {sheet==="report"&&<><p>Why are you reporting this post?</p>{["Spam","Harassment or bullying","Hate speech","Nudity or sexual content","Violence","Scam or fraud","False information","Something else"].map(item=><label className="post-report-reason" key={item}><input type="radio" name="post-report-reason" checked={reason===item} onChange={()=>setReason(item)}/>{item}</label>)}{reason&&<><p>Tell us a little more so our team can review it.</p><textarea value={details} onChange={e=>setDetails(e.target.value)} maxLength={1000} placeholder="Add details (at least 5 characters)…"/><button type="button" disabled={busy||details.trim().length<5} onClick={()=>void submitReport()}>Submit</button></>}</>}
   {sheet==="block"&&<><p>They won't be able to see your profile or message you.</p><button type="button" className="post-menu-danger-button" disabled={busy} onClick={()=>void run("block",undefined,"Account blocked")}>Block</button><button type="button" onClick={()=>setSheet(null)}>Cancel</button></>}
   {sheet==="delete"&&<><p>This can't be undone.</p><button type="button" className="post-menu-danger-button" disabled={busy} onClick={()=>void run("delete",undefined,"Post deleted")}>Delete</button><button type="button" onClick={()=>setSheet(null)}>Cancel</button></>}
   {sheet==="audience"&&<><p>Who can see this post?</p>{[["public","Public"],["friends","Friends"],["private","Only me"]].map(([value,label])=><label className="post-report-reason" key={value}><input type="radio" name="post-audience" checked={audience===value} onChange={()=>setAudience(value)}/>{label}</label>)}<button type="button" disabled={busy} onClick={()=>void submitAudience()}>Save audience</button></>}
  </section></div>}
 </>;
}
