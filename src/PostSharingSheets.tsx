import { useCallback,useEffect,useRef,useState } from "react";
import { createPortal } from "react-dom";
import Avatar from "./Avatar";
import VerifiedBadge from "./VerifiedBadge";

export type SharePostSummary={id:string;body:string;display_name:string;username:string;avatar_key?:string|null;verified?:number|boolean;visibility:string;share_count?:number;};
export type ShareFriend={user_id:string;username:string;display_name:string;avatar_key?:string|null;verified?:number|boolean;};
export type ShareConversation={id:string;other_username:string|null;other_display_name:string|null;other_avatar_key?:string|null;other_verified?:number|boolean;};
export type ShareGroup={id:string;name:string;cover_key?:string|null;};
type ShareRow={id:string;user_id:string;type:string;caption:string;audience:string;created_at:string;username:string;display_name:string;avatar_key:string|null;verified:number;verifiedUntil:string|null;};
const iconFor=(name:string)=>{const common={fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round" as const,strokeLinejoin:"round" as const};const paths:Record<string,React.ReactNode>={feed:<><path d="M7 17 17 7"/><path d="M8 7h9v9"/></>,caption:<><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></>,message:<><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></>,story:<><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></>,group:<><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,copy:<><path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2a5 5 0 0 0 7.1 7.1l1.1-1.1"/></>,more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>};return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" {...common}>{paths[name]||paths.more}</svg>;};
function ShareAction({name,title,detail,onClick,disabled=false}:{name:string;title:string;detail?:string;onClick:()=>void;disabled?:boolean}){
 return <button type="button" className="post-share-action" onClick={onClick} disabled={disabled}><span className="post-share-icon">{iconFor(name)}</span><span><strong>{title}</strong>{detail&&<small>{detail}</small>}</span><span className="post-share-chevron">›</span></button>;
}
export function PostShareSheet({post,friends,conversations,groups,error,busy,onClose,onShareNow,onCaption,onStory,onSendConversation,onSendFriend,onGroup,onCopyLink,onMore}:{post:SharePostSummary;friends:ShareFriend[];conversations:ShareConversation[];groups:ShareGroup[];error:string;busy:boolean;onClose:()=>void;onShareNow:()=>void;onCaption:()=>void;onStory:()=>void;onSendConversation:(id:string)=>void;onSendFriend:(id:string)=>void;onGroup:(id:string)=>void;onCopyLink:()=>void;onMore:()=>void;}){
 const [mode,setMode]=useState<"main"|"message"|"group">("main"),touchStart=useRef<number|null>(null),closeRef=useRef(onClose),historyAdded=useRef(false);
 useEffect(()=>{closeRef.current=onClose;},[onClose]);
 useEffect(()=>{window.history.pushState({...window.history.state,circloShareSheet:true},"",window.location.href);historyAdded.current=true;const pop=()=>{historyAdded.current=false;closeRef.current();};const key=(event:KeyboardEvent)=>{if(event.key==="Escape"||event.key==="Backspace"){event.preventDefault();closeRef.current();}};window.addEventListener("popstate",pop);document.addEventListener("keydown",key);return()=>{window.removeEventListener("popstate",pop);document.removeEventListener("keydown",key);if(historyAdded.current&&window.history.state?.circloShareSheet)window.history.back();};},[]);
 return createPortal(<div className="post-share-backdrop" role="presentation" onClick={onClose} onTouchStart={e=>{touchStart.current=e.touches[0]?.clientY??null;}} onTouchEnd={e=>{const end=e.changedTouches[0]?.clientY??0;if(touchStart.current!==null&&end-touchStart.current>90)onClose();touchStart.current=null;}}>
  <section className="post-share-sheet" role="dialog" aria-modal="true" aria-label="Share post" onClick={e=>e.stopPropagation()}><div className="post-share-drag-handle" aria-hidden="true"/>
   <header><span><strong>{mode==="main"?"Share post":mode==="message"?"Send in message":"Share to group"}</strong>{mode==="main"&&<small className="post-share-source">Sharing {post.display_name||post.username}’s post</small>}</span><button type="button" aria-label="Close share sheet" onClick={onClose}>×</button></header>
   {error&&<p className="post-share-error" role="alert">{error}</p>}
   {mode==="main"?<div className="post-share-options">
    <ShareAction name="feed" title="Share now" detail="To your feed · Friends" onClick={onShareNow} disabled={busy}/>
    <ShareAction name="caption" title="Share with caption" detail="Add your thoughts before posting" onClick={onCaption}/>
    <ShareAction name="message" title="Send in message" detail="Choose a friend or chat" onClick={()=>setMode("message")}/>
    <ShareAction name="story" title="Share to story" detail="Show it for 24 hours" onClick={onStory} disabled={busy}/>
    <ShareAction name="group" title="Share to group" detail="Choose one of your groups" onClick={()=>setMode("group")}/>
    <ShareAction name="copy" title="Copy link" detail="Copy the link to this post" onClick={onCopyLink}/>
    <ShareAction name="more" title="More" detail="Open your phone's share menu" onClick={onMore}/>
   </div>:mode==="message"?<div className="post-share-destinations">
    {conversations.map(chat=><button type="button" key={chat.id} onClick={()=>onSendConversation(chat.id)}><Avatar name={chat.other_display_name||chat.other_username||"Chat"} avatarKey={chat.other_avatar_key} size={40}/><span><strong>{chat.other_display_name||chat.other_username||"Chat"}</strong><small>Conversation</small></span><b>›</b></button>)}
    {friends.filter(friend=>!conversations.some(chat=>chat.other_username===friend.username)).map(friend=><button type="button" key={friend.user_id} onClick={()=>onSendFriend(friend.user_id)}><Avatar name={friend.display_name||friend.username} avatarKey={friend.avatar_key} size={40}/><span><strong>{friend.display_name||friend.username} <VerifiedBadge verified={friend.verified}/></strong><small>Friend</small></span><b>›</b></button>)}
    {!conversations.length&&!friends.length&&<p className="post-share-empty">No friends or chats available yet.</p>}
    <button type="button" className="post-share-back" onClick={()=>setMode("main")}>Back</button>
   </div>:<div className="post-share-destinations">
    {groups.map(group=><button type="button" key={group.id} onClick={()=>onGroup(group.id)}><Avatar name={group.name} avatarKey={group.cover_key} size={40}/><span><strong>{group.name}</strong><small>Group</small></span><b>›</b></button>)}
    {!groups.length&&<p className="post-share-empty">You are not an active member of any groups.</p>}
    <button type="button" className="post-share-back" onClick={()=>setMode("main")}>Back</button>
   </div>}
  </section>
 </div>,document.body);
}

export function PostSharesSheet({postId,onClose,onOpenProfile}:{postId:string;onClose:()=>void;onOpenProfile:(username:string)=>void;}){
 const [rows,setRows]=useState<ShareRow[]>([]),[count,setCount]=useState(0),[cursor,setCursor]=useState<string|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const busy=useRef(false),closeRef=useRef(onClose),historyAdded=useRef(false);
 useEffect(()=>{closeRef.current=onClose;},[onClose]);
 useEffect(()=>{window.history.pushState({...window.history.state,circloSharesSheet:true},"",window.location.href);historyAdded.current=true;const pop=()=>{historyAdded.current=false;closeRef.current();};window.addEventListener("popstate",pop);return()=>{window.removeEventListener("popstate",pop);if(historyAdded.current&&window.history.state?.circloSharesSheet)window.history.back();};},[]);
 const load=useCallback(async(next?:string)=>{if(busy.current)return;busy.current=true;setLoading(true);try{const response=await fetch("/api/posts/"+encodeURIComponent(postId)+"/shares"+(next?"?before="+encodeURIComponent(next):""),{credentials:"same-origin"});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not load shares.");setRows(current=>next?[...current,...(data.shares||[])]:data.shares||[]);setCount(data.count||0);setCursor(data.nextCursor||null);}catch(e){setError(e instanceof Error?e.message:"Could not load shares.");}finally{busy.current=false;setLoading(false);}},[postId]);
 useEffect(()=>{void load();},[load]);
 return createPortal(<div className="post-share-backdrop" role="presentation" onClick={onClose}><section className="post-shares-sheet" role="dialog" aria-modal="true" aria-label="Shares" onClick={e=>e.stopPropagation()} onScroll={e=>{const el=e.currentTarget;if(cursor&&!loading&&el.scrollHeight-el.scrollTop-el.clientHeight<120)void load(cursor);}}>
  <header><strong>Shares <span>{count}</span></strong><button type="button" aria-label="Close shares" onClick={onClose}>×</button></header>
  {rows.map(row=><div className="post-share-person" key={row.id}><button type="button" onClick={()=>onOpenProfile(row.username)}><Avatar name={row.display_name||row.username} avatarKey={row.avatar_key} size={44}/><span><strong>{row.display_name||row.username} <VerifiedBadge verified={row.verified}/></strong><small>{new Date(row.created_at.replace(" ","T")+"Z").toLocaleString()} · {row.audience==="public"?"🌐 Public":"👥 Friends"}</small></span></button></div>)}
  {loading&&<p className="post-share-empty">Loading shares…</p>}{error&&<p className="post-share-error">{error}</p>}{!loading&&!rows.length&&!error&&<p className="post-share-empty">No shares yet.</p>}
 </section></div>,document.body);
}
