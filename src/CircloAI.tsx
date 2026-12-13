import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
type Attachment={key?:string;name:string;contentType?:string;size?:number;url?:string;dataUrl?:string};
type ChatMessage={id:string;role:"user"|"assistant";text:string;status:"pending"|"sent"|"failed"|"incomplete";clientId?:string;createdAt?:string;attachments?:Attachment[]};
type Conversation={id:string;title:string;createdAt:string;updatedAt:string;preview?:string};
const CACHE="circlo-ai-cache-v2:";
function luhn(s:string){const d=s.replace(/\D/g,"");if(d.length<13||d.length>19)return false;let n=0,a=false;for(let i=d.length-1;i>=0;i--){let x=+d[i];if(a){x*=2;if(x>9)x-=9;}n+=x;a=!a;}return n%10===0;}
function redact(s:string){let v=s,changed=false;const c=v.replace(/(?<!\d)\d{6}(?!\d)/g,"[removed sensitive code]");if(c!==v){v=c;changed=true;}const p=v.replace(/(?:\d[ -]?){13,19}/g,m=>luhn(m)?"[removed payment card number]":m);if(p!==v){v=p;changed=true;}return {value:v,changed};}
async function compress(file:File){if(file.size>10*1024*1024)throw Error("Choose an image smaller than 10 MB.");const url=URL.createObjectURL(file);try{const img=await new Promise<HTMLImageElement>((resolve,reject)=>{const x=new Image();x.onload=()=>resolve(x);x.onerror=()=>reject(Error("Could not read this image."));x.src=url;});const scale=Math.min(1,1600/Math.max(img.width,img.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image compression unavailable.");ctx.drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL("image/jpeg",.82);}finally{URL.revokeObjectURL(url);}}
function AIChatIcon({name}:{name:"copy"|"thumbs-up"|"thumbs-down"|"retry"}){const p:Record<string,ReactNode>={copy:<><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>, "thumbs-up":<><path d="M7 10v11H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3ZM7 10l5-7a3 3 0 0 1 2 3v4h5a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 2H7"/></>, "thumbs-down":<><path d="M7 14V3H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3ZM7 14l5 7a3 3 0 0 0 2-3v-4h5a2 2 0 0 0 2-2l-2-7a2 2 0 0 0-2-2H7"/></>,retry:<><path d="M20 7v5h-5"/><path d="M4 17a8 8 0 0 0 13.7 2.3L20 17M4 7a8 8 0 0 1 13.7-2.3L20 7"/></>};return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[name]}</svg>;}
export default function CircloAI({embedded=false,onBack,userId:accountId}:{embedded?:boolean;onBack?:()=>void;userId?:string}){
 const root=useRef<HTMLDivElement|null>(null),history=useRef<HTMLDivElement|null>(null),input=useRef<HTMLTextAreaElement|null>(null),picker=useRef<HTMLInputElement|null>(null),press=useRef<number|undefined>(undefined),longPressed=useRef(false),nearBottom=useRef(true);
 const [userId,setUserId]=useState(accountId||""),[conversation,setConversation]=useState<Conversation|null>(null),[messages,setMessages]=useState<ChatMessage[]>([]),[draft,setDraft]=useState(""),[attachment,setAttachment]=useState<Attachment|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[menu,setMenu]=useState(false),[historyOpen,setHistoryOpen]=useState(false),[conversations,setConversations]=useState<Conversation[]>([]),[confirm,setConfirm]=useState<{kind:"message"|"conversation"|"all";id?:string}|null>(null),[messageAction,setMessageAction]=useState<ChatMessage|null>(null),[saveHistory,setSaveHistory]=useState(true),[notice,setNotice]=useState(""),[hasOlder,setHasOlder]=useState(false),[loadingOlder,setLoadingOlder]=useState(false),[privacySheet,setPrivacySheet]=useState(false),[privacyDismissed,setPrivacyDismissed]=useState(false),[expandedTimeId,setExpandedTimeId]=useState<string|null>(null),[feedback,setFeedback]=useState<Record<string,"up"|"down">>({});
 const cacheKey=CACHE+userId;
 const bottom=useCallback((behavior:ScrollBehavior="smooth")=>requestAnimationFrame(()=>{if(history.current)history.current.scrollTo({top:history.current.scrollHeight,behavior});}),[]);
 const cache=useCallback((items:ChatMessage[],conv:Conversation|null,enabled:boolean)=>{if(!userId||!enabled)return;try{localStorage.setItem(cacheKey,JSON.stringify({conversation:conv,messages:items.slice(-80)}));}catch{}},[userId,cacheKey]);
 const load=useCallback(async(id?:string)=>{
  try{
   const me=await fetch("/api/auth/me",{credentials:"same-origin"});if(!me.ok)throw Error("Sign in to view your saved chats.");const auth=await me.json(),uid=auth.user?.id;if(!uid)throw Error("Sign in to view your saved chats.");setUserId(uid);
   let cached:any=null;try{cached=JSON.parse(localStorage.getItem(CACHE+uid)||"null");}catch{}
   if(cached?.messages){setMessages(cached.messages);setConversation(cached.conversation||null);}
   const r=await fetch("/api/ai/history"+(id?"?conversationId="+encodeURIComponent(id):""),{credentials:"same-origin"}),d=await r.json();if(!r.ok)throw Error(d.error||"Could not load history.");
   setSaveHistory(d.saveHistory!==false);
   if(d.saveHistory===false){setMessages([]);setConversation(null);localStorage.removeItem(CACHE+uid);return;}
   const server=(d.messages||[]) as ChatMessage[],pending=((!d.conversation&&!!cached?.conversation?.id)||cached?.conversation?.id===d.conversation?.id?(cached?.messages||[]):[]).filter((m:ChatMessage)=>m.status==="failed"||m.status==="pending"||m.status==="incomplete");
   const merged=[...server,...pending.filter((p:ChatMessage)=>!server.some((m:ChatMessage)=>m.clientId&&m.clientId===p.clientId||m.id===p.id))].sort((a,b)=>new Date(a.createdAt||0).getTime()-new Date(b.createdAt||0).getTime());
   const conv=d.conversation||cached?.conversation||null;setMessages(merged);setConversation(conv);setHasOlder(!!d.hasOlder);try{localStorage.setItem(CACHE+uid,JSON.stringify({conversation:conv,messages:merged.slice(-80)}));}catch{}
   const lr=await fetch("/api/ai/history?list=1",{credentials:"same-origin"});if(lr.ok){const ld=await lr.json();setConversations(ld.conversations||[]);}
   bottom("auto");
  }catch(e){setError(e instanceof Error?e.message:"Could not load Circlo AI history.");}
 },[cache,bottom]);
 useEffect(()=>{if(accountId){setUserId(accountId);try{const cached=JSON.parse(localStorage.getItem(CACHE+accountId)||"null");if(cached?.messages){setMessages(cached.messages);setConversation(cached.conversation||null);}}catch{}}void load();const vv=window.visualViewport;const update=()=>{root.current?.style.setProperty("--circlo-viewport-height",String(vv?.height||window.innerHeight)+"px");if(nearBottom.current)bottom("auto");};update();vv?.addEventListener("resize",update);vv?.addEventListener("scroll",update);return()=>{vv?.removeEventListener("resize",update);vv?.removeEventListener("scroll",update);};},[accountId]);
 useEffect(()=>{if(nearBottom.current)bottom("auto");},[messages,busy,bottom]);
 const loadOlder=async()=>{if(!conversation||!hasOlder||loadingOlder||!messages.length)return;const before=messages[0].createdAt;if(!before)return;setLoadingOlder(true);const el=history.current,oldHeight=el?.scrollHeight||0,oldTop=el?.scrollTop||0;try{const r=await fetch("/api/ai/history?conversationId="+encodeURIComponent(conversation.id)+"&before="+encodeURIComponent(before),{credentials:"same-origin"}),d=await r.json();if(r.ok){const older=(d.messages||[]) as ChatMessage[];setMessages(items=>[...older,...items.filter(m=>!older.some((x:ChatMessage)=>x.id===m.id))]);setHasOlder(!!d.hasOlder);requestAnimationFrame(()=>{if(el)el.scrollTop=el.scrollHeight-oldHeight+oldTop;});}}finally{setLoadingOlder(false);}};
 const newChat=async()=>{setMenu(false);setHistoryOpen(false);if(!saveHistory){setConversation(null);setMessages([]);return;}try{const r=await fetch("/api/ai/history",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:"New chat"})}),d=await r.json();if(!r.ok)throw Error(d.error);setConversation(d.conversation);setMessages([]);cache([],d.conversation,true);}catch(e){setError(e instanceof Error?e.message:"Could not start a new chat.");}};
 const openChat=async(id:string)=>{setHistoryOpen(false);setMessages([]);setConversation(null);await load(id);};
 const send=async(text:string,image?:string,clientId:string=crypto.randomUUID(),retry=false)=>{
  const safe=redact(text),content=safe.value.trim();if((!content&&!image)||busy)return;
  const convId=conversation?.id||crypto.randomUUID();let conv=conversation;
  if(saveHistory&&!conv){conv={id:convId,title:(content||"Image question").slice(0,72),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};setConversation(conv);}
  const userMsg:ChatMessage={id:clientId,clientId,role:"user",text:content||"Please read the attached image and help me understand it.",status:"pending",createdAt:new Date().toISOString(),attachments:image?[{name:attachment?.name||"Screenshot",dataUrl:image}]:[]};
  let optimistic=messages;if(!retry){optimistic=[...messages,userMsg];setMessages(optimistic);setDraft("");setAttachment(null);}
  setBusy(true);setError("");if(safe.changed)setNotice("Don't share this, I've removed it.");cache(optimistic,conv,saveHistory);bottom();
  try{
   if(!navigator.onLine)throw Error("Not sent. Tap to retry");
   const r=await fetch("/api/ai/chat",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:content,conversationId:convId,clientId,image,imageName:attachment?.name,history:messages.slice(-12).map(m=>({role:m.role,text:m.text}))})}),d=await r.json();
   if(!r.ok){const failed={...userMsg,...(d.userMessage||{}),status:"failed" as const};const next=retry?messages.map(m=>m.clientId===clientId?failed:m):optimistic.map(m=>m.clientId===clientId?failed:m);setMessages(next);cache(next,conv,saveHistory);throw Error(d.error||"Couldn't reply. Tap to retry");}
   const sent={...userMsg,...d.userMessage,status:"sent" as const,attachments:d.userMessage?.attachments||[]},answer=d.assistantMessage as ChatMessage;
   const base=retry?messages.map(m=>m.clientId===clientId?sent:m):optimistic.map(m=>m.clientId===clientId?sent:m);const next=[...base,answer];setMessages(next);setSaveHistory(d.saveHistory!==false);cache(next,conv,d.saveHistory!==false);if(d.redacted)setNotice("Don't share this, I've removed it.");
   const lr=await fetch("/api/ai/history?list=1",{credentials:"same-origin"});if(lr.ok){const ld=await lr.json();setConversations(ld.conversations||[]);}bottom();
  }catch(e){const next=retry?messages.map(m=>m.clientId===clientId?{...m,status:"failed" as const}:m):optimistic.map(m=>m.clientId===clientId?{...m,status:"failed" as const}:m);setMessages(next);cache(next,conv,saveHistory);setError(e instanceof Error?e.message:"Couldn't reply. Tap to retry");}
  finally{setBusy(false);requestAnimationFrame(()=>input.current?.focus());}
 };
 const submit=(e:React.FormEvent)=>{e.preventDefault();void send(draft,attachment?.dataUrl);};
 const retry=(m:ChatMessage)=>void send(m.text,m.attachments?.[0]?.dataUrl,m.clientId||m.id,true);
 const choose=async(file?:File)=>{if(!file)return;try{setAttachment({name:file.name,dataUrl:await compress(file)});setError("");}catch(e){setError(e instanceof Error?e.message:"Could not attach this image.");}};
 const deleteMessage=async(id:string)=>{const next=messages.filter(m=>m.id!==id);setMessages(next);cache(next,conversation,saveHistory);await fetch("/api/ai/history",{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({messageId:id})});};
 const deleteConfirmed=async(now:boolean)=>{if(!confirm)return;const target=confirm;setConfirm(null);if(target.kind==="message"){await deleteMessage(target.id!);return;}if(target.kind==="conversation"){const id=target.id||conversation?.id;if(!id)return;if(id===conversation?.id){setMessages([]);setConversation(null);cache([],null,saveHistory);}await fetch("/api/ai/history",{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({conversationId:id,deleteNow:now})});const lr=await fetch("/api/ai/history?list=1",{credentials:"same-origin"});if(lr.ok){const ld=await lr.json();setConversations(ld.conversations||[]);}return;}setMessages([]);setConversation(null);setConversations([]);if(userId)localStorage.removeItem(cacheKey);await fetch("/api/ai/history",{method:"DELETE",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({all:true,deleteNow:now})});};
 const toggleSave=async(value:boolean)=>{const r=await fetch("/api/ai/preferences",{method:"PUT",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({saveHistory:value})});if(r.ok){setSaveHistory(value);if(!value){localStorage.removeItem(cacheKey);setNotice("Chat saving is off. New chats will not be kept after this session.");}else setNotice("Chat saving is on. New chats will be saved to your account.");}};
 const download=async()=>{const r=await fetch("/api/ai/export",{credentials:"same-origin"});if(!r.ok){setError("Could not download your AI chats.");return;}const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="circlo-ai-chats.json";a.click();URL.revokeObjectURL(url);setMenu(false);};
 const relative=(date?:string)=>{if(!date)return "";const n=Date.now()-new Date(date).getTime();if(!Number.isFinite(n))return "";return n<60000?"now":n<3600000?Math.floor(n/60000)+"m":n<86400000?Math.floor(n/3600000)+"h":Math.floor(n/86400000)+"d";};
 const timestampLabel=(date?:string)=>{if(!date)return "";const d=new Date(date);if(!Number.isFinite(d.getTime()))return "";const now=new Date(),yesterday=new Date(now);yesterday.setDate(now.getDate()-1);const same=(a:Date,b:Date)=>a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();const time=d.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});return same(d,now)?"Today "+time:same(d,yesterday)?"Yesterday":d.toLocaleDateString([],{month:"short",day:"numeric"})+" · "+time;};
 const dismissPrivacy=()=>{setPrivacyDismissed(true);setPrivacySheet(false);try{localStorage.setItem("circlo-ai-privacy-dismissed:"+userId,"1");}catch{}};
 useEffect(()=>{if(!userId)return;try{setPrivacyDismissed(localStorage.getItem("circlo-ai-privacy-dismissed:"+userId)==="1");}catch{}},[userId]);
 const resize=()=>{const el=input.current;if(el){el.style.height="44px";el.style.height=Math.min(el.scrollHeight,120)+"px";}};
 return <div ref={root} className={"circlo-ai-root "+(embedded?"circlo-ai-embedded":"")}><section className="circlo-ai-window" role="dialog" aria-label="Chat with Circlo AI">
  <header className="circlo-ai-head">
   <button type="button" className="circlo-ai-back" onClick={onBack} aria-label="Back to messages"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6M9 12h11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
   <span className="circlo-ai-avatar" aria-hidden="true">✦</span>
   <span className="circlo-ai-title"><strong>Circlo AI</strong><small>AI assistant</small></span>
   <button type="button" className="circlo-ai-menu-button" aria-label="Chat options" onClick={()=>setMenu(v=>!v)}><span aria-hidden="true">•••</span></button>
  </header>
  {messageAction&&messageAction.role==="user"&&<div className="circlo-ai-message-menu"><button onClick={()=>{void navigator.clipboard?.writeText(messageAction.text);setMessageAction(null);}}>Copy</button><button onClick={()=>{setConfirm({kind:"message",id:messageAction.id});setMessageAction(null);}}>Delete for me</button><button onClick={()=>setMessageAction(null)}>Close</button></div>}
  {menu&&<div className="circlo-ai-menu">
   <button onClick={()=>void newChat()}>New chat</button>
   <button onClick={()=>{setMenu(false);setHistoryOpen(true);void fetch("/api/ai/history?list=1",{credentials:"same-origin"}).then(r=>r.json()).then(d=>setConversations(d.conversations||[]));}}>Chat history</button>
   <button onClick={()=>{setMenu(false);setConfirm({kind:"conversation"});}}>Clear this conversation</button>
   <button onClick={()=>void download()}>Download my AI chats</button>
   <button onClick={()=>void toggleSave(!saveHistory)}>{saveHistory?"Turn chat saving off":"Turn chat saving on"}</button>
   <button onClick={()=>{setMenu(false);setConfirm({kind:"all"});}}>Delete all Circlo AI data</button>
   {privacyDismissed&&<button onClick={()=>{setMenu(false);setPrivacySheet(true);}}>Privacy notice</button>}
   <button onClick={()=>{setMenu(false);setNotice("Circlo AI is your assistant for Circlo and everyday questions.");}}>About Circlo AI</button>
   <button onClick={()=>{setMenu(false);window.location.href="/support";}}>Report a problem</button>
  </div>}
  {historyOpen&&<div className="circlo-ai-history-panel"><div className="circlo-ai-panel-head"><strong>Chat history</strong><button onClick={()=>setHistoryOpen(false)}>×</button></div>{conversations.length===0?<p>No saved conversations yet.</p>:conversations.map(c=><div className="circlo-ai-history-item" key={c.id}><button className="circlo-ai-history-open" onClick={()=>void openChat(c.id)}><strong>{c.title||"New chat"}</strong><small>{c.preview||"No messages"} · {relative(c.updatedAt)}</small></button><button aria-label="Rename conversation" onClick={async()=>{const title=window.prompt("Rename conversation",c.title||"New chat");if(!title?.trim())return;const r=await fetch("/api/ai/history",{method:"PATCH",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({conversationId:c.id,title:title.trim()})});if(r.ok)setConversations(items=>items.map(x=>x.id===c.id?{...x,title:title.trim()}:x));}}>✎</button><button aria-label="Delete conversation" onClick={()=>{setHistoryOpen(false);setConfirm({kind:"conversation",id:c.id});}}>×</button></div>)}</div>}
  <div className="circlo-ai-history" ref={history} onScroll={e=>{const el=e.currentTarget;nearBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<100;if(el.scrollTop<35)void loadOlder();}} aria-live="polite">
   {messages.length===0&&<div className="circlo-ai-welcome"><span className="circlo-ai-welcome-avatar">✦</span><strong>Hi, I'm Circlo AI</strong><p>Your AI assistant for Circlo and everyday questions.</p></div>}
   {messages.map((m,index)=>{
    const previous=messages[index-1],nextMessage=messages[index+1];
    const startsGroup=!previous||previous.role!==m.role;
    const endsGroup=!nextMessage||nextMessage.role!==m.role;
    const elapsed=previous?.createdAt&&m.createdAt?new Date(m.createdAt).getTime()-new Date(previous.createdAt).getTime():0;
    const showSeparator=!!previous&&elapsed>15*60*1000;
    const isLatestAssistant=m.role==="assistant"&&!messages.slice(index+1).some(item=>item.role==="assistant");
    const selected=messageAction?.id===m.id;
    return <div key={m.id} className={"circlo-ai-message-block "+(startsGroup?"group-start":"")}>
     {showSeparator&&<div className="circlo-ai-time-separator">{timestampLabel(m.createdAt)}</div>}
     <div className={"circlo-ai-message "+(m.role==="user"?"is-user":"is-ai")}>
      {m.role==="assistant"&&(endsGroup?<span className="circlo-ai-message-avatar" aria-hidden="true">✦</span>:<span className="circlo-ai-message-avatar-spacer" aria-hidden="true"/>)}
      <div className="circlo-ai-message-content">
       <div className="circlo-ai-bubble" onContextMenu={e=>{e.preventDefault();setMessageAction(m);}} onTouchStart={()=>{longPressed.current=false;press.current=window.setTimeout(()=>{longPressed.current=true;setMessageAction(m);},650);}} onTouchEnd={()=>{if(press.current)window.clearTimeout(press.current);press.current=undefined;}} onTouchMove={()=>{if(press.current)window.clearTimeout(press.current);press.current=undefined;}} onClick={()=>{if(longPressed.current){longPressed.current=false;return;}setExpandedTimeId(v=>v===m.id?null:m.id);}}>
        <p>{m.text}</p>{m.attachments?.map((a,i)=><img key={i} className="circlo-ai-message-image" src={a.url||a.dataUrl} alt="Attached screenshot"/>)}
       </div>
       {expandedTimeId===m.id&&m.createdAt&&<small className="circlo-ai-expanded-time">{new Date(m.createdAt).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}</small>}
       {m.status==="failed"||m.status==="incomplete"?<button className="circlo-ai-retry" onClick={()=>retry(m)}>Couldn't reply. Tap to retry</button>:null}
       {m.role==="assistant"&&isLatestAssistant&&selected&&<div className="circlo-ai-actions" aria-label="Message actions">
        <button type="button" aria-label="Copy answer" title="Copy" onClick={()=>{void navigator.clipboard?.writeText(m.text);setMessageAction(null);}}><AIChatIcon name="copy"/></button>
        <button type="button" aria-label="Helpful" title="Helpful" className={feedback[m.id]==="up"?"is-selected":""} aria-pressed={feedback[m.id]==="up"} onClick={()=>setFeedback(v=>{const next={...v};if(next[m.id]==="up")delete next[m.id];else next[m.id]="up";return next;})}><AIChatIcon name="thumbs-up"/></button>
        <button type="button" aria-label="Not helpful" title="Not helpful" className={feedback[m.id]==="down"?"is-selected":""} aria-pressed={feedback[m.id]==="down"} onClick={()=>setFeedback(v=>{const next={...v};if(next[m.id]==="down")delete next[m.id];else next[m.id]="down";return next;})}><AIChatIcon name="thumbs-down"/></button>
        <button type="button" aria-label="Retry answer" title="Retry" onClick={()=>{const prior=[...messages.slice(0,index)].reverse().find(item=>item.role==="user");if(prior)void send(prior.text,prior.attachments?.[0]?.dataUrl,crypto.randomUUID());}}><AIChatIcon name="retry"/></button>
       </div>}
      </div>
      {m.role==="user"&&selected&&<div className="circlo-ai-user-message-menu"><button onClick={()=>{void navigator.clipboard?.writeText(m.text);setMessageAction(null);}}>Copy</button><button onClick={()=>{setConfirm({kind:"message",id:m.id});setMessageAction(null);}}>Delete</button><button onClick={()=>setMessageAction(null)}>Close</button></div>}
     </div>
    </div>;
   })}
   {busy&&<div className="circlo-ai-message-block group-start"><div className="circlo-ai-message is-ai"><span className="circlo-ai-message-avatar" aria-hidden="true">✦</span><div className="circlo-ai-message-content"><div className="circlo-ai-bubble circlo-ai-dots"><i/><i/><i/></div></div></div></div>}
   {error&&<p className="circlo-ai-error" role="alert">{error}</p>}{notice&&<p className="circlo-ai-notice">{notice}</p>}
  </div>
  <form className="circlo-ai-compose" onSubmit={submit}>
   {!privacyDismissed&&<button type="button" className="circlo-ai-privacy" onClick={()=>setPrivacySheet(true)}>Chats are saved to your account. Admins may review them for safety. Never share passwords or codes.</button>}
   {attachment&&<div className="circlo-ai-attachment"><img src={attachment.dataUrl} alt="Attachment preview"/><span>{attachment.name}</span><button type="button" onClick={()=>setAttachment(null)} aria-label="Remove attachment">×</button></div>}
   <input ref={picker} className="circlo-ai-file-input" type="file" accept="image/*" onChange={e=>{void choose(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/>
   <div className="circlo-ai-compose-row"><button type="button" className="circlo-ai-plus" aria-label="Attach screenshot" onClick={()=>picker.current?.click()}>＋</button><textarea ref={input} value={draft} onChange={e=>{setDraft(e.target.value);resize();}} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();void send(draft,attachment?.dataUrl);}}} rows={1} maxLength={4000} placeholder="Ask Circlo AI anything" aria-label="Message Circlo AI"/><button type="submit" className="circlo-ai-send" disabled={(!draft.trim()&&!attachment)||busy} aria-label="Send">➤</button></div>
  </form>
 </section>
 {privacySheet&&<div className="circlo-ai-sheet-backdrop" role="presentation" onClick={()=>setPrivacySheet(false)}><section className="circlo-ai-privacy-sheet" role="dialog" aria-modal="true" aria-labelledby="circlo-ai-privacy-title" onClick={e=>e.stopPropagation()}><div className="circlo-ai-sheet-handle"/><h2 id="circlo-ai-privacy-title">Your Circlo AI privacy</h2><p>Chats are saved to your account when chat saving is on. Administrators may review chats for safety, support and moderation. Never share passwords, one-time passcodes, payment PINs or other private credentials. You can manage chat saving, download your chats or delete them from Chat options and Settings → Privacy.</p><button type="button" onClick={dismissPrivacy}>Got it</button></section></div>}
 {confirm&&<div className="circlo-ai-confirm-backdrop"><div className="circlo-ai-confirm" role="dialog" aria-modal="true"><strong>{confirm.kind==="message"?"Delete this message?":confirm.kind==="all"?"Delete all Circlo AI data?":"Delete this conversation?"}</strong><p>This removes it from your account. It can't be undone.</p><div><button onClick={()=>setConfirm(null)}>Cancel</button><button onClick={()=>void deleteConfirmed(false)}>Delete in 30 days</button><button onClick={()=>void deleteConfirmed(true)}>Delete now</button></div></div></div>}
 </div>;
}
