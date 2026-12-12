import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import LegalCenter from "./LegalCenter";

type Section = "Home" | "Friends" | "Groups" | "Messages" | "Reels" | "Marketplace" | "Notifications" | "Settings" | "Legal";
type User = { id:string; email?:string; username:string; display_name:string; avatar_key?:string|null; bio?:string|null; verified?:number|boolean };
type Post = { id:string; author_id:string; body:string; visibility:string; created_at:string; username:string; display_name:string; avatar_key?:string|null; reaction_count:number; comment_count:number; my_reaction:string|null };
type FriendRow = { id:string; user_id:string; username:string; display_name:string; avatar_key?:string|null; created_at?:string };
type Notice = { id:string; type:string; created_at:string; read_at:string|null; actor_username?:string|null; actor_display_name?:string|null; payload_json?:string };
type Group = {id:string;name:string;slug:string;description:string;privacy:string;membership_status:string|null;membership_role:string|null;member_count:number};
type GroupMember = {user_id:string;username:string;display_name:string;avatar_key:string|null;role:string;joined_at:string};
type Conversation = {id:string;last_message:string|null;last_message_at:string|null;unread_count:number;other_username:string|null;other_display_name:string|null;other_user_id:string|null};
type Message = {id:string;conversation_id:string;sender_id:string;body:string;created_at:string;username:string;display_name:string;read_at:string|null};
type Listing = {id:string;seller_id:string;title:string;description:string;price_minor:number;currency:string;category:string|null;condition:string|null;location_label:string|null;seller_username:string;seller_name:string;image_key?:string|null};
type MarketOrder = {id:string;listing_id:string;buyer_id:string;seller_id:string;amount_minor:number;currency:string;status:string;title:string;buyer_name:string;seller_name:string;image_key:string|null};
const navItems:{label:Section;icon:string}[]=[{label:"Home",icon:"home"},{label:"Friends",icon:"users"},{label:"Messages",icon:"message-circle"},{label:"Reels",icon:"clapperboard"},{label:"Marketplace",icon:"store"},{label:"Notifications",icon:"bell"}];
function AppIcon({name}:{name:string}){const common={fill:"none",stroke:"currentColor",strokeWidth:2,strokeLinecap:"round" as const,strokeLinejoin:"round" as const};const paths:Record<string,React.ReactNode>={search:<><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,home:<><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9"/><path d="M9 20v-6h6v6"/></>,users:<><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>, "message-circle":<><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/></>,clapperboard:<><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m10 9 5 3-5 3z"/><path d="m3 9 5-5M10 9l5-5M17 9l4-5"/></>,bookmark:<><path d="M6 4h12v17l-6-4-6 4z"/></>, "shopping-bag":<><path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 8a3 3 0 0 1 6 0"/></>,compass:<><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/></>,smile:<><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/></>,camera:<><path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="14" r="3"/></>,video:<><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></>,store:<><path d="M3 10h18l-1.2-6H4.2L3 10Z"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/><path d="M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/></>,bell:<><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,menu:<><path d="M4 6h16M4 12h16M4 18h16"/></>};return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...common}>{paths[name]||paths.menu}</svg>;}


async function api<T>(url:string, options:RequestInit={}):Promise<T>{
 const response=await fetch(url,{credentials:"same-origin",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const raw=await response.text();
 let data:any={};
 try{data=raw?JSON.parse(raw):{};}catch{
  const reference=response.headers.get("cf-ray");
  data={error:response.ok?"The server returned an invalid response. Please try again.":`Server error (${response.status}). Please try again.${reference?" Reference: "+reference:""}`};
 }
 if(!response.ok){const message=data.error||`Request failed (${response.status}). Please try again.`;const reference=typeof data.reference==="string"?data.reference:"";throw new Error(reference?`${message} (Reference: ${reference})`:message);}
 if(!raw||typeof data!=="object"||data===null) throw new Error("The server returned an invalid response. Please try again.");
 return data as T;
}
function initials(name:string){return (name||"U").trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();}
function App(){
 const [active,setActive]=useState<Section>("Home");
 const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
 const [searchOpen,setSearchOpen]=useState(false);
 const [createSheetOpen,setCreateSheetOpen]=useState(false); const [composerOpen,setComposerOpen]=useState(false);
 const [legalPath,setLegalPath]=useState<string>(["/legal","/terms","/privacy","/community-standards","/cookies","/ads-policy","/monetization-terms","/refund-policy","/support","/settings","/settings/privacy","/settings/ad-preferences","/admin/support","/admin/legal","/admin/settings/support-email"].includes(window.location.pathname)?window.location.pathname:"");
 function navigateLegal(path:string){setMobileMenuOpen(false);window.history.pushState({circloLegal:true},"",path);setLegalPath(path);setActive(path.startsWith("/settings")?"Settings":"Legal");window.scrollTo(0,0);}
 function closeLegal(){if(window.history.state?.circloLegal){window.history.back();return;}window.history.pushState({},"","/");setLegalPath("");setActive("Home");}
 useEffect(()=>{const onPop=()=>{const p=window.location.pathname;setLegalPath(["/legal","/terms","/privacy","/community-standards","/cookies","/ads-policy","/monetization-terms","/refund-policy","/support","/settings","/settings/privacy","/settings/ad-preferences","/admin/support","/admin/legal","/admin/settings/support-email"].includes(p)?p:"");};window.addEventListener("popstate",onPop);return()=>window.removeEventListener("popstate",onPop);},[]);
 const [user,setUser]=useState<User|null>(null);
 const [authChecked,setAuthChecked]=useState(false);
 const [loginEmail,setLoginEmail]=useState("");
 const [loginPassword,setLoginPassword]=useState("");
 const [loginBusy,setLoginBusy]=useState(false);
 const [loginError,setLoginError]=useState("");
 const [authView,setAuthView]=useState<"signin"|"signup"|"verify"|"forgot"|"reset"|"change-email">(new URLSearchParams(window.location.search).has("token")?"reset":"signin");
 const [loginShowPassword,setLoginShowPassword]=useState(false);
 const [registerShowPassword,setRegisterShowPassword]=useState(false);
 const [keepSignedIn,setKeepSignedIn]=useState(true);
 const [birthdayDay,setBirthdayDay]=useState("");
 const [birthdayMonth,setBirthdayMonth]=useState("");
 const [birthdayYear,setBirthdayYear]=useState("");
 const registerBirthday=birthdayDay&&birthdayMonth&&birthdayYear?`${birthdayYear}-${birthdayMonth.padStart(2,"0")}-${birthdayDay.padStart(2,"0")}`:"";
 const [termsAccepted,setTermsAccepted]=useState(false);
 const [usernameStatus,setUsernameStatus]=useState<"idle"|"checking"|"available"|"taken"|"invalid">("idle");
 const [verifyCode,setVerifyCode]=useState("");
 const [resendCooldown,setResendCooldown]=useState(0);
 const [forgotEmail,setForgotEmail]=useState("");
 const [changeEmailValue,setChangeEmailValue]=useState("");
 const [resetToken]=useState(new URLSearchParams(window.location.search).get("token")||"");
 const [resetNewPassword,setResetNewPassword]=useState("");
 const [resetConfirmPassword,setResetConfirmPassword]=useState("");
 const [resetShowPassword,setResetShowPassword]=useState(false);
 const [registerEmail,setRegisterEmail]=useState("");
 const [registerUsername,setRegisterUsername]=useState("");
 const [registerName,setRegisterName]=useState("");
 const [registerPassword,setRegisterPassword]=useState("");
 const [registerBusy,setRegisterBusy]=useState(false);
 const [posts,setPosts]=useState<Post[]>([]);
 const [draft,setDraft]=useState("");
 const [visibility,setVisibility]=useState("public");
 const [loading,setLoading]=useState(false);
 const [posting,setPosting]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [termsUpdateNotice,setTermsUpdateNotice]=useState<{document:string;version:number;title:string}|null>(null);
 const [search,setSearch]=useState("");
 const [searchResults,setSearchResults]=useState<User[]>([]);
 const [incoming,setIncoming]=useState<FriendRow[]>([]);
 const [outgoing,setOutgoing]=useState<FriendRow[]>([]);
 const [friends,setFriends]=useState<FriendRow[]>([]);
 const [groups,setGroups]=useState<Group[]>([]); const [groupFilter,setGroupFilter]=useState("For you"); const [groupSearch,setGroupSearch]=useState(""); const [selectedGroup,setSelectedGroup]=useState<Group|null>(null); const [groupMembers,setGroupMembers]=useState<GroupMember[]>([]); const [groupDetailLoading,setGroupDetailLoading]=useState(false);
 const [groupName,setGroupName]=useState(""); const [groupDescription,setGroupDescription]=useState(""); const [groupPrivacy,setGroupPrivacy]=useState("public");
 const [creatingSpace,setCreatingSpace]=useState(false);
 const [notifications,setNotifications]=useState<Notice[]>([]);
 const [unread,setUnread]=useState(0);
 const [comments,setComments]=useState<Record<string,any[]>>({});
 const [commentDrafts,setCommentDrafts]=useState<Record<string,string>>({});
 const [openComments,setOpenComments]=useState<string|null>(null);
 const [busyIds,setBusyIds]=useState<string[]>([]);
 const [conversations,setConversations]=useState<Conversation[]>([]);
 const [selectedConversation,setSelectedConversation]=useState<string|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);
 const [messageDraft,setMessageDraft]=useState("");
 const [loadingMessages,setLoadingMessages]=useState(false);
 const [sendingMessage,setSendingMessage]=useState(false);
 const [listings,setListings]=useState<Listing[]>([]);
 const [listingTitle,setListingTitle]=useState("");
 const [listingDescription,setListingDescription]=useState("");
 const [listingPrice,setListingPrice]=useState("");
 const [listingCategory,setListingCategory]=useState("");
 const [listingLocation,setListingLocation]=useState("");
 const [creatingListing,setCreatingListing]=useState(false);
 const [listingPhoto,setListingPhoto]=useState<File|null>(null);
 const [orders,setOrders]=useState<MarketOrder[]>([]);
 const [loadingOrders,setLoadingOrders]=useState(false);
 const [orderBusy,setOrderBusy]=useState<string[]>([]);

 const loadMe=useCallback(async()=>{
  try{const data=await api<{user:User}>("/api/auth/me");setUser(data.user);}
  catch{setUser(null);}
  finally{setAuthChecked(true);}
 },[]);
 async function signOut(){
  try{await api("/api/auth/logout",{method:"POST",body:"{}"});}
  catch{setError("Could not sign out because the server could not be reached. Please try again.");return;}
  setUser(null);setPosts([]);setDraft("");setSearch("");setSearchResults([]);setIncoming([]);setOutgoing([]);setFriends([]);setGroups([]);setNotifications([]);setUnread(0);setComments({});setCommentDrafts({});setOpenComments(null);setConversations([]);setSelectedConversation(null);setMessages([]);setMessageDraft("");setListings([]);setOrders([]);setLoginPassword("");setLoginError("");setNotice("");setAuthView("signin");
 }
 async function signIn(event:FormEvent){
  event.preventDefault();if(loginBusy)return;setLoginBusy(true);setLoginError("");
  try{const data=await api<{user:User}>("/api/auth/login",{method:"POST",body:JSON.stringify({email:loginEmail.trim(),password:loginPassword,keepSignedIn})});setUser(data.user);setLoginPassword("");setAuthView(data.user.verified?"signin":"verify");setNotice(data.user.verified?"You are signed in.":"Please verify your email. You can continue browsing while unverified.");}
  catch(e){setLoginError(e instanceof Error?e.message:"Email or password is incorrect");}
  finally{setLoginBusy(false);}
 }
 async function registerAccount(event:FormEvent){
  event.preventDefault();if(registerBusy)return;setRegisterBusy(true);setLoginError("");
  try{const data=await api<{user:User;message:string}>("/api/auth/register",{method:"POST",body:JSON.stringify({email:registerEmail.trim(),username:registerUsername.trim().toLowerCase(),displayName:registerName.trim(),password:registerPassword,birthday:registerBirthday,termsAccepted})});setUser(data.user);setRegisterPassword("");setVerifyCode("");setAuthView("verify");setResendCooldown(60);setNotice(data.message);}
  catch(e){setLoginError(e instanceof Error?e.message:"Account creation failed. Please check your details and try again.");}
  finally{setRegisterBusy(false);}
 }
 async function checkUsername(value:string){const username=value.trim().toLowerCase();if(!/^[a-z0-9_]{3,30}$/.test(username)){setUsernameStatus(username.length?"invalid":"idle");return;}setUsernameStatus("checking");try{const data=await api<{available:boolean}>("/api/auth/username?username="+encodeURIComponent(username));setUsernameStatus(data.available?"available":"taken");}catch{setUsernameStatus("idle");}}
 async function verifyEmail(event:FormEvent){event.preventDefault();try{await api("/api/auth/verify-email",{method:"POST",body:JSON.stringify({code:verifyCode})});setUser(v=>v?{...v,verified:true}:v);setAuthView("signin");setVerifyCode("");setNotice("Your email is verified. Welcome to Circlo.");}catch(e){setLoginError(e instanceof Error?e.message:"Verification failed. Request a new code.");}}
 async function resendVerification(){if(resendCooldown>0)return;try{const data=await api<{message:string}>("/api/auth/resend-verification",{method:"POST",body:"{}"});setNotice(data.message);setResendCooldown(60);}catch(e){setLoginError(e instanceof Error?e.message:"Could not resend the code.");}}
 async function changeAccountEmail(event:FormEvent){
  event.preventDefault();
  try{const data=await api<{email:string;message:string}>("/api/auth/change-email",{method:"POST",body:JSON.stringify({email:changeEmailValue.trim()})});setUser(current=>current?{...current,email:data.email,verified:false}:current);setVerifyCode("");setResendCooldown(60);setAuthView("verify");setNotice(data.message);setLoginError("");}
  catch(e){setLoginError(e instanceof Error?e.message:"Email address could not be changed. Try again.");}
 }
 async function requestPasswordReset(event:FormEvent){event.preventDefault();try{const data=await api<{message:string}>("/api/auth/forgot-password",{method:"POST",body:JSON.stringify({email:forgotEmail.trim()})});setNotice(data.message);setLoginError("");}catch{setNotice("If an account matches that email, password reset instructions will be sent.");}}
 async function saveNewPassword(event:FormEvent){event.preventDefault();if(resetNewPassword!==resetConfirmPassword){setLoginError("Passwords do not match.");return;}try{const data=await api<{message:string}>("/api/auth/reset-password",{method:"POST",body:JSON.stringify({token:resetToken,password:resetNewPassword})});setNotice(data.message);setLoginError("");setUser(null);setAuthView("signin");window.history.replaceState({},"",window.location.pathname);}catch(e){setLoginError(e instanceof Error?e.message:"Password reset failed. Request a new link.");}}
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
 const loadConversations=useCallback(async()=>{try{const data=await api<{conversations:Conversation[]}>("/api/conversations");setConversations(data.conversations||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load conversations.");}},[]);
 const loadListings=useCallback(async()=>{try{const data=await api<{listings:Listing[]}>("/api/marketplace");setListings(data.listings||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load Marketplace listings.");}},[]);
 const loadOrders=useCallback(async()=>{setLoadingOrders(true);try{const data=await api<{orders:MarketOrder[]}>("/api/marketplace/orders");setOrders(data.orders||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load your orders.");}finally{setLoadingOrders(false);}},[]);
 const loadNotifications=useCallback(async()=>{
  try{const data=await api<{notifications:Notice[];unreadCount:number}>("/api/notifications");setNotifications(data.notifications||[]);setUnread(data.unreadCount||0);}
  catch(e){setError(e instanceof Error?e.message:"Could not load notifications.");}
 },[]);
 useEffect(()=>{void loadMe();},[loadMe]);
 useEffect(()=>{if(!user)return;api<{notice:{document:string;version:number;title:string}|null}>("/api/legal/notice").then(result=>setTermsUpdateNotice(result.notice)).catch(()=>setTermsUpdateNotice(null));},[user?.id]);
 async function acceptTermsUpdate(){if(!termsUpdateNotice)return;try{await api("/api/legal/accept",{method:"POST",body:JSON.stringify({document:termsUpdateNotice.document,version:termsUpdateNotice.version})});setTermsUpdateNotice(null);}catch(e){setError(e instanceof Error?e.message:"Could not save your policy acceptance.");}}
 useEffect(()=>{const v=registerUsername.trim().toLowerCase();if(!v){setUsernameStatus("idle");return;}setUsernameStatus("checking");const t=window.setTimeout(()=>void checkUsername(v),400);return()=>window.clearTimeout(t);},[registerUsername]);
 useEffect(()=>{if(resendCooldown<=0)return;const t=window.setTimeout(()=>setResendCooldown(v=>Math.max(0,v-1)),1000);return()=>window.clearTimeout(t);},[resendCooldown]);
 useEffect(()=>{if(user){void loadFeed();}},[user,loadFeed]);
 useEffect(()=>{if(!user)return;if(active==="Friends")void loadFriends();if(active==="Groups")void loadGroups();if(active==="Messages")void loadConversations();if(active==="Marketplace"){void loadListings();void loadOrders();}if(active==="Notifications")void loadNotifications();},[active,user,loadFriends,loadGroups,loadConversations,loadListings,loadOrders,loadNotifications]);
 useEffect(()=>{
  if(search.trim().length<2){setSearchResults([]);return;}
  const timer=window.setTimeout(async()=>{try{const data=await api<{users:User[]}>("/api/search?q="+encodeURIComponent(search.trim()));setSearchResults(data.users||[]);}catch(e){setError(e instanceof Error?e.message:"Search failed.");}},300);
  return()=>window.clearTimeout(timer);
 },[search]);

 async function publish(event:FormEvent){
  event.preventDefault();if(!draft.trim()||posting)return;
  setPosting(true);setError("");setNotice("");
  try{const data=await api<{post:Post}>("/api/posts",{method:"POST",body:JSON.stringify({text:draft.trim(),visibility})});setPosts(current=>[data.post,...current]);setDraft("");setNotice("Your post is live.");setComposerOpen(false);}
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
 async function openGroup(group:Group){setSelectedGroup(group);setGroupDetailLoading(true);setGroupMembers([]);try{const data=await api<{group:Group;members:GroupMember[]}>("/api/groups/"+encodeURIComponent(group.id));setSelectedGroup(data.group);setGroups(current=>current.map(g=>g.id===group.id?data.group:g));setGroupMembers(data.members||[]);}catch(e){setSelectedGroup(null);setError(e instanceof Error?e.message:"Could not open this group.");}finally{setGroupDetailLoading(false);}}
 async function startConversation(userId:string){
  try{const data=await api<{conversationId:string}>("/api/conversations",{method:"POST",body:JSON.stringify({userId})});await loadConversations();setActive("Messages");await openConversation(data.conversationId);}
  catch(e){setError(e instanceof Error?e.message:"Could not start conversation.");}
 }
 async function openConversation(id:string){
  setSelectedConversation(id);setLoadingMessages(true);setMessages([]);
  try{const data=await api<{messages:Message[]}>("/api/conversations/"+encodeURIComponent(id)+"/messages?limit=40");setMessages(data.messages||[]);await api("/api/conversations/"+encodeURIComponent(id)+"/read",{method:"POST"});setConversations(current=>current.map(c=>c.id===id?{...c,unread_count:0}:c));}
  catch(e){setError(e instanceof Error?e.message:"Could not load messages.");}
  finally{setLoadingMessages(false);}
 }
 async function sendMessage(event:FormEvent){
  event.preventDefault();const text=messageDraft.trim();if(!text||!selectedConversation||sendingMessage)return;
  setSendingMessage(true);const optimistic:Message={id:crypto.randomUUID(),conversation_id:selectedConversation,sender_id:user!.id,body:text,created_at:new Date().toISOString(),username:user!.username,display_name:user!.display_name,read_at:null};
  setMessages(current=>[...current,optimistic]);setMessageDraft("");
  try{const data=await api<{message:Message}>("/api/conversations/"+encodeURIComponent(selectedConversation)+"/messages",{method:"POST",body:JSON.stringify({text,clientMessageId:optimistic.id})});setMessages(current=>current.map(m=>m.id===optimistic.id?data.message:m));void loadConversations();}
  catch(e){setMessages(current=>current.filter(m=>m.id!==optimistic.id));setMessageDraft(text);setError(e instanceof Error?e.message:"Message could not be sent. Try again.");}
  finally{setSendingMessage(false);}
 }
 async function createListing(event:FormEvent){
  event.preventDefault();if(!listingTitle.trim()||!listingPrice.trim()||creatingListing)return;
  const numeric=Number(listingPrice);if(!Number.isFinite(numeric)||numeric<0){setError("Enter a valid listing price.");return;}
  setCreatingListing(true);
  try{
   const data=await api<{listing:Listing}>("/api/marketplace",{method:"POST",body:JSON.stringify({title:listingTitle,description:listingDescription,priceMinor:Math.round(numeric*100),currency:"NGN",category:listingCategory,location:listingLocation})});
   let created=data.listing;
   let photoWarning="";
   if(listingPhoto){
    try{
     const upload=await fetch("/api/marketplace/"+encodeURIComponent(created.id)+"/media",{method:"POST",credentials:"same-origin",headers:{"Content-Type":listingPhoto.type},body:listingPhoto});
     const result=await upload.json().catch(()=>({error:"Photo upload failed."}));
     if(!upload.ok)throw new Error(result.error||"Photo upload failed.");
     created={...created,image_key:result.media.object_key};
    }catch(e){photoWarning=e instanceof Error?e.message:"Photo upload failed. You can retry by editing the listing.";}
   }
   setListings(current=>[created,...current]);setListingTitle("");setListingDescription("");setListingPrice("");setListingCategory("");setListingLocation("");setListingPhoto(null);setNotice(photoWarning?"Listing published, but its photo was not uploaded: "+photoWarning:"Your listing is now published.");
  }
  catch(e){setError(e instanceof Error?e.message:"Listing could not be published.");}
  finally{setCreatingListing(false);}
 }
 async function requestOrder(listing:Listing){
  try{await api("/api/marketplace/"+encodeURIComponent(listing.id)+"/orders",{method:"POST"});setNotice("Your order request was sent to the seller. Payment has not been taken.");await loadOrders();}
  catch(e){setError(e instanceof Error?e.message:"Could not send order request.");}
 }
 async function updateMarketOrder(order:MarketOrder,action:"accept"|"reject"|"complete"|"cancel"){
  if(orderBusy.includes(order.id))return;setOrderBusy(current=>[...current,order.id]);
  try{const result=await api<{order:{id:string;status:string}}>("/api/marketplace/orders/"+encodeURIComponent(order.id),{method:"PATCH",body:JSON.stringify({action})});setOrders(current=>current.map(row=>row.id===order.id?{...row,status:result.order.status}:row));setNotice("Order updated: "+result.order.status+".");}
  catch(e){setError(e instanceof Error?e.message:"Could not update this order.");}
  finally{setOrderBusy(current=>current.filter(id=>id!==order.id));}
 }
 async function markRead(){
  try{await api("/api/notifications",{method:"PATCH"});setNotifications(current=>current.map(n=>({...n,read_at:n.read_at||new Date().toISOString()})));setUnread(0);}
  catch(e){setError(e instanceof Error?e.message:"Could not update notifications.");}
 }
 function go(section:Section){setActive(section);setError("");setNotice("");}
 if(legalPath)return <LegalCenter path={legalPath} user={user} navigate={navigateLegal} close={closeLegal}/>;
 if(!authChecked)return <div className="boot-screen"><div className="circlo-logo"><i/><b/></div><strong>Opening Circlo…</strong></div>;
 if(!user || ["verify","forgot","reset","change-email"].includes(authView))return <div className="auth-needed">
  <div className="brand-lockup"><span className="circlo-logo"><i/><b/></span><strong>circlo</strong></div>
  {authView==="verify"?<><h1>Verify your email</h1><p>Enter the six-digit code sent to {user?.email||registerEmail}. It expires in 15 minutes.</p><form className="auth-form" onSubmit={verifyEmail}><label htmlFor="circlo-code">6-digit verification code</label><input id="circlo-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={verifyCode} onChange={e=>setVerifyCode(e.target.value.replace(/\D/g,"").slice(0,6))}/>{loginError&&<p className="auth-error" role="alert">{loginError}</p>}<button type="submit" disabled={verifyCode.length!==6}>Verify email</button></form><button className="auth-link-button" type="button" disabled={resendCooldown>0} onClick={()=>void resendVerification()}>{resendCooldown>0?"Resend code in "+resendCooldown+"s":"Resend code"}</button><button className="auth-link-button" type="button" onClick={()=>{setChangeEmailValue(user?.email||registerEmail);setAuthView("change-email");setLoginError("");}}>Change email</button><button className="auth-link-button" type="button" onClick={()=>{setAuthView("signin");setNotice("You can use Circlo while your email remains unverified.");}}>Continue to Circlo</button></>
  :authView==="forgot"?<><h1>Reset your password</h1><p>If an account matches your email, we’ll send a one-time reset link.</p><form className="auth-form" onSubmit={requestPasswordReset}><label htmlFor="circlo-forgot-email">Email address</label><input id="circlo-forgot-email" type="email" autoComplete="email" required value={forgotEmail} onChange={e=>setForgotEmail(e.target.value)}/>{loginError&&<p className="auth-error" role="alert">{loginError}</p>}<button type="submit">Send reset link</button></form><button className="auth-link-button" type="button" onClick={()=>setAuthView("signin")}>Back to sign in</button></>
  :authView==="change-email"?<><h1>Change your email</h1><p>Enter the new email address you want to use for Circlo. You will need to verify it.</p><form className="auth-form" onSubmit={changeAccountEmail}><label htmlFor="circlo-change-email">New email address</label><input id="circlo-change-email" type="email" autoComplete="email" required maxLength={254} value={changeEmailValue} onChange={e=>setChangeEmailValue(e.target.value)}/>{loginError&&<p className="auth-error" role="alert">{loginError}</p>}<button type="submit" disabled={!changeEmailValue.trim()}>Save email</button></form><button className="auth-link-button" type="button" onClick={()=>setAuthView("verify")}>Back to verification</button></>
  :authView==="reset"?<><h1>Choose a new password</h1><p>Your one-time reset link expires in 30 minutes.</p><form className="auth-form" onSubmit={saveNewPassword}><label htmlFor="circlo-reset-password">New password</label><div className="auth-password-wrap"><input id="circlo-reset-password" type={resetShowPassword?"text":"password"} placeholder="New password" autoComplete="new-password" minLength={12} maxLength={128} required value={resetNewPassword} onChange={e=>setResetNewPassword(e.target.value)}/><button className="auth-eye" type="button" aria-label={resetShowPassword?"Hide password":"Show password"} onClick={()=>setResetShowPassword(v=>!v)}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{resetShowPassword?<><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A11.5 11.5 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.3 2.2-2.5 3.3"/><path d="M6.2 6.2C3.9 7.7 2.8 10 2.5 12c.8 2.3 4.3 7 9.5 7 1.3 0 2.5-.3 3.6-.8"/></>:<><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z"/><circle cx="12" cy="12" r="3"/></>}</svg></button></div><label htmlFor="circlo-reset-confirm">Confirm password</label><input id="circlo-reset-confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={resetConfirmPassword} onChange={e=>setResetConfirmPassword(e.target.value)}/>{loginError&&<p className="auth-error" role="alert">{loginError}</p>}<button type="submit" disabled={!resetToken||resetNewPassword.length<12||resetNewPassword!==resetConfirmPassword}>Update password</button></form></>
  :<><h1>{authView==="signup"?"Create your Circlo account":"Sign in to your circle"}</h1><p>{authView==="signup"?"Join Circlo and start connecting with your community.":"Sign in with your Circlo email and password."}</p>
   {authView==="signup"?<form className="auth-form" onSubmit={registerAccount}><label htmlFor="circlo-register-name">Your name</label><input id="circlo-register-name" placeholder="Display name" autoComplete="name" required maxLength={80} value={registerName} onChange={e=>setRegisterName(e.target.value)}/><label htmlFor="circlo-register-username">Username</label><input id="circlo-register-username" placeholder="letters, numbers or underscore" autoComplete="username" required minLength={3} maxLength={30} pattern="[a-z0-9_]{3,30}" value={registerUsername} onChange={e=>setRegisterUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g,""))}/>{usernameStatus!=="idle"&&<small className={"username-status "+usernameStatus}>{usernameStatus==="checking"?"Checking availability…":usernameStatus==="available"?"Available":usernameStatus==="taken"?"Already taken":"Use 3–30 lowercase letters, numbers or underscores."}</small>}<label htmlFor="circlo-register-email">Email address</label><input id="circlo-register-email" type="email" placeholder="you@example.com" autoComplete="email" required maxLength={254} value={registerEmail} onChange={e=>setRegisterEmail(e.target.value)}/><label>Birthday</label><div className="birthday-row"><select aria-label="Day" value={birthdayDay} onChange={e=>setBirthdayDay(e.target.value)} required><option value="" disabled>Day</option>{Array.from({length:31},(_,i)=><option key={i+1} value={String(i+1)}>{i+1}</option>)}</select><select aria-label="Month" value={birthdayMonth} onChange={e=>setBirthdayMonth(e.target.value)} required><option value="" disabled>Month</option>{["January","February","March","April","May","June","July","August","September","October","November","December"].map((month,i)=><option key={month} value={String(i+1)}>{month}</option>)}</select><select aria-label="Year" value={birthdayYear} onChange={e=>setBirthdayYear(e.target.value)} required><option value="" disabled>Year</option>{Array.from({length:120},(_,i)=>new Date().getFullYear()-13-i).map(year=><option key={year} value={String(year)}>{year}</option>)}</select></div><small className="birthday-hint">You must be at least 13.</small><label htmlFor="circlo-register-password">Password (12–128 characters)</label><div className="auth-password-wrap"><input id="circlo-register-password" type={registerShowPassword?"text":"password"} placeholder="Create a strong password" autoComplete="new-password" required minLength={12} maxLength={128} value={registerPassword} onChange={e=>setRegisterPassword(e.target.value)}/><button className="auth-eye" type="button" aria-label={registerShowPassword?"Hide password":"Show password"} onClick={()=>setRegisterShowPassword(v=>!v)}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{registerShowPassword?<><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A11.5 11.5 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.3 2.2-2.5 3.3"/><path d="M6.2 6.2C3.9 7.7 2.8 10 2.5 12c.8 2.3 4.3 7 9.5 7 1.3 0 2.5-.3 3.6-.8"/></>:<><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z"/><circle cx="12" cy="12" r="3"/></>}</svg></button></div><div className="password-strength-segments" aria-label="Password strength">{[1,2,3,4].map(level=><span key={level} className={registerPassword.length>=(level===1?1:level===2?8:level===3?12:16)?"filled":""}/>)}</div><small className="password-hint">12 to 128 characters</small><label className="terms-check"><input type="checkbox" checked={termsAccepted} onChange={e=>setTermsAccepted(e.target.checked)}/><span>I agree to <a href="/terms" onClick={e=>{e.preventDefault();navigateLegal("/terms");}}>Terms</a> and <a href="/privacy" onClick={e=>{e.preventDefault();navigateLegal("/privacy");}}>Privacy Policy</a></span></label>{loginError&&<p className="auth-error" role="alert">{loginError}</p>}<button type="submit" disabled={registerBusy||usernameStatus!=="available"||!termsAccepted||!registerBirthday||!registerName.trim()||!registerEmail.trim()||registerPassword.length<12}>{registerBusy?<><span className="auth-spinner" aria-hidden="true"/>Creating account…</>:"Create account"}</button></form>
   :<form className="auth-form" onSubmit={signIn}><label htmlFor="circlo-email">Email address</label><input id="circlo-email" type="email" placeholder="you@example.com" autoComplete="email" required maxLength={254} value={loginEmail} onChange={e=>setLoginEmail(e.target.value)}/><label htmlFor="circlo-password">Password</label><div className="auth-password-wrap"><input id="circlo-password" type={loginShowPassword?"text":"password"} placeholder="Your password" autoComplete="current-password" required maxLength={128} value={loginPassword} onChange={e=>setLoginPassword(e.target.value)}/><button className="auth-eye" type="button" aria-label={loginShowPassword?"Hide password":"Show password"} onClick={()=>setLoginShowPassword(v=>!v)}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{loginShowPassword?<><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A11.5 11.5 0 0112 5c5 0 8.5 4.5 9.5 7-.4 1-1.3 2.2-2.5 3.3"/><path d="M6.2 6.2C3.9 7.7 2.8 10 2.5 12c.8 2.3 4.3 7 9.5 7 1.3 0 2.5-.3 3.6-.8"/></>:<><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z"/><circle cx="12" cy="12" r="3"/></>}</svg></button></div><div className="auth-row"><label className="remember-check"><input type="checkbox" checked={keepSignedIn} onChange={e=>setKeepSignedIn(e.target.checked)}/> Keep me signed in</label><a className="auth-inline-link" href="#forgot-password" onClick={e=>{e.preventDefault();setForgotEmail(loginEmail);setAuthView("forgot");setLoginError("");}}>Forgot password?</a></div>{loginError&&<p className="auth-error" role="alert">{loginError}</p>}<button type="submit" disabled={loginBusy}>{loginBusy?<><span className="auth-spinner" aria-hidden="true"/>Signing in…</>:"Sign in"}</button></form>}
   {authView==="signup"?null:<p className="auth-legal-links"><a href="/terms" onClick={e=>{e.preventDefault();navigateLegal("/terms");}}>Terms of Service</a><span>·</span><a href="/privacy" onClick={e=>{e.preventDefault();navigateLegal("/privacy");}}>Privacy Policy</a></p>}
   <button className="auth-secondary" type="button" onClick={()=>{setLoginError("");setAuthView(authView==="signup"?"signin":"signup");}}>{authView==="signup"?"Already have an account? Sign in":"Create account"}</button></>}
  {notice&&<p className="auth-notice" role="status">{notice}</p>}
 </div>;
 return <div className="app-shell">
  <header className="topbar">
   <button className="brand" onClick={()=>go("Home")} aria-label="Circlo home"><span className="circlo-logo"><i/><b/></span><span>circlo</span></button>
   <div className="topbar-actions"><button className="header-icon-button" aria-label="Create" onClick={()=>setCreateSheetOpen(true)}>＋</button><button className="header-icon-button" aria-label="Search" onClick={()=>setSearchOpen(true)}><AppIcon name="search"/></button></div>
   {searchOpen&&<div className="search-screen" role="dialog" aria-modal="true" aria-label="Search Circlo"><div className="search-screen-head"><button className="header-icon-button" onClick={()=>setSearchOpen(false)} aria-label="Back">‹</button><div className="search-wrap"><span>⌕</span><input autoFocus aria-label="Search Circlo" placeholder="Search Circlo" value={search} onChange={e=>setSearch(e.target.value)}/></div></div><div className="search-screen-results">{search.trim().length<2?<p className="muted">Search people by name or username.</p>:searchResults.length?searchResults.map(person=><div className="search-result" key={person.id}><span className="mini-avatar">{initials(person.display_name)}</span><div><strong>{person.display_name}</strong><small>@{person.username}</small></div><button disabled={busyIds.includes(person.id)} onClick={()=>void sendRequest(person.id)}>Add friend</button></div>):<p className="muted">No matching people yet.</p>}</div></div>}
  </header>
  <nav className="top-tabs" aria-label="Main navigation">{navItems.map(item=><button key={item.label} className={active===item.label?"top-tab active":"top-tab"} onClick={()=>go(item.label)} aria-label={item.label}><AppIcon name={item.icon}/>{item.label==="Messages"&&conversations.some(c=>c.unread_count>0)&&<b className="tab-badge">{Math.min(99,conversations.reduce((n,c)=>n+c.unread_count,0))}</b>}{item.label==="Notifications"&&unread>0&&<b className="tab-badge">{unread>99?"99+":unread}</b>}</button>)}<button className={mobileMenuOpen?"top-tab active":"top-tab"} onClick={()=>{setMobileMenuOpen(true);setActive("Home");}} aria-label="Menu"><AppIcon name="menu"/></button></nav>
  {!mobileMenuOpen&&<div className="layout">
   
   <main className="main-content">
    <div className="welcome-row"><div><p className="eyebrow">YOUR COMMUNITY, CONNECTED</p><h1>{active==="Home"?"Your world, in one circle.":active}</h1><p className="intro">Good to see you, {user.display_name||user.username}.</p></div><span className="status-pill"><i/> Connected</span></div>
    {error&&<div className="feedback error" role="alert">{error}<button onClick={()=>setError("")}>×</button></div>}{notice&&<div className="feedback success">{notice}<button onClick={()=>setNotice("")}>×</button></div>}
    {termsUpdateNotice&&<div className="policy-update-overlay" role="dialog" aria-modal="true" aria-labelledby="policy-update-title"><section className="policy-update-card"><h2 id="policy-update-title">We updated our Terms</h2><p>Please review the latest Terms of Service before continuing to use Circlo.</p><div><button className="quiet-button" onClick={()=>navigateLegal("/terms")}>Review</button><button onClick={()=>void acceptTermsUpdate()}>Accept</button></div></section></div>}
    {active==="Home"&&<section className="feed-column">
     <section className="home-composer-card"><div className="home-composer-row"><div className="user-avatar">{initials(user.display_name||user.username)}</div><button className="composer-prompt" onClick={()=>setComposerOpen(true)}>What’s on your mind?</button><button className="composer-photo" aria-label="Add photo" onClick={()=>setComposerOpen(true)}><AppIcon name="camera"/></button></div><div className="home-composer-divider"/><div className="home-composer-actions"><button onClick={()=>setComposerOpen(true)}><AppIcon name="video"/>Live video</button><button onClick={()=>setComposerOpen(true)}><AppIcon name="camera"/>Photo</button><button onClick={()=>setComposerOpen(true)}><AppIcon name="smile"/>Feeling</button></div></section>
     {loading&&posts.length===0&&<div className="loading-card">Loading your feed…</div>}
     {!loading&&posts.length===0&&<div className="empty-feed"><div className="empty-art"><span>c</span><i/><b/></div><h2>Your feed starts here</h2><p>Follow people, make friends and share your first post. Public posts from the Circlo community will appear here.</p></div>}
     {posts.map(post=><article className="post-card" key={post.id}><div className="post-head"><div className="user-avatar">{initials(post.display_name||post.username)}</div><div className="post-author"><strong>{post.display_name||post.username}</strong><small>@{post.username} · {new Date(post.created_at).toLocaleString()}</small></div><span className="audience-tag">{post.visibility}</span></div><p className="post-body">{post.body}</p><div className="post-stats"><span>{post.reaction_count} reactions</span><span>{post.comment_count} comments</span></div><div className="post-actions"><button className={post.my_reaction?"reacted":""} onClick={()=>void reactTo(post)}>{post.my_reaction?"♥ Liked":"♡ Like"}</button><button onClick={()=>void toggleComments(post.id)}>Comment</button></div>
      {openComments===post.id&&<div className="comments-area">{(comments[post.id]||[]).map(comment=><div className="comment-row" key={comment.id}><div className="comment-bubble"><strong>{comment.display_name||comment.username||"Member"}</strong><p>{comment.body}</p></div></div>)}<form className="comment-form" onSubmit={e=>{e.preventDefault();void addComment(post.id);}}><input aria-label="Write a comment" placeholder="Write a comment…" value={commentDrafts[post.id]||""} onChange={e=>setCommentDrafts(current=>({...current,[post.id]:e.target.value}))}/><button disabled={!(commentDrafts[post.id]||"").trim()}>Send</button></form></div>}
     </article>)}
    </section>}
    {active==="Friends"&&<section className="section-stack"><div className="section-card"><h2>Friend requests</h2>{incoming.length===0&&<p className="muted">No incoming requests right now.</p>}{incoming.map(row=><div className="person-row" key={row.id}><span className="mini-avatar">{initials(row.display_name)}</span><div><strong>{row.display_name}</strong><small>@{row.username}</small></div><button disabled={busyIds.includes(row.id)} onClick={()=>void updateRequest(row,"accept")}>Accept</button><button className="quiet-button" disabled={busyIds.includes(row.id)} onClick={()=>void updateRequest(row,"decline")}>Decline</button></div>)}</div><div className="section-card"><h2>Sent requests</h2>{outgoing.length===0&&<p className="muted">You have no pending sent requests.</p>}{outgoing.map(row=><div className="person-row" key={row.id}><span className="mini-avatar">{initials(row.display_name)}</span><div><strong>{row.display_name}</strong><small>@{row.username}</small></div><button className="quiet-button" disabled={busyIds.includes(row.id)} onClick={()=>void updateRequest(row,"cancel")}>Cancel</button></div>)}</div><div className="section-card"><h2>Your friends · {friends.length}</h2>{friends.length===0&&<p className="muted">Friends you connect with will appear here. Search for people above to send a request.</p>}{friends.map(row=><div className="person-row" key={row.user_id}><span className="mini-avatar">{initials(row.display_name)}</span><div><strong>{row.display_name}</strong><small>@{row.username}</small></div><button className="quiet-button" onClick={()=>void startConversation(row.user_id)}>Message</button></div>)}</div></section>}
    {active==="Notifications"&&<section className="section-card"><div className="section-heading"><h2>Your notifications</h2><button className="quiet-button" onClick={()=>void markRead()} disabled={unread===0}>Mark all read</button></div>{notifications.length===0&&<p className="muted">You’re all caught up. New activity will appear here.</p>}{notifications.map(item=><div className={"notification-row "+(!item.read_at?"unread":"")} key={item.id}><span className="notification-dot"/><div><strong>{item.actor_display_name||"Circlo"} </strong><span>{item.type.replaceAll("_"," ")}</span><small>{new Date(item.created_at).toLocaleString()}</small></div></div>)}</section>}
    {active==="Groups"&&<section className="section-stack groups-page">
 {selectedGroup?<><div className="group-detail-heading"><button className="group-back-button" onClick={()=>setSelectedGroup(null)}>← Back to groups</button></div><div className="group-detail-cover"><div className="group-detail-avatar">{initials(selectedGroup.name)}</div></div><div className="group-detail-title"><div><h2>{selectedGroup.name}</h2><p className="muted">{selectedGroup.privacy==="private"?"Private":"Public"} group · {selectedGroup.member_count} {selectedGroup.member_count===1?"member":"members"}</p></div>{selectedGroup.membership_status==="active"?<span className="joined-label">Joined</span>:selectedGroup.membership_status==="pending"?<span className="joined-label">Request pending</span>:<button onClick={()=>void joinGroup(selectedGroup)}>{selectedGroup.privacy==="private"?"Request to join":"Join group"}</button>}</div><div className="groups-filter-tabs"><button className="selected">About</button><button onClick={()=>setNotice("Group discussion and posts are not available yet.")}>Discussion</button><button onClick={()=>setNotice("Member management is not available yet.")}>Members</button></div><div className="section-card group-about-card"><h3>About this group</h3><p>{selectedGroup.description||"This group has not added a description yet."}</p><div className="group-about-meta"><span>{selectedGroup.privacy==="private"?"Private group":"Public group"}</span><span>{selectedGroup.member_count} members</span></div></div><div className="section-card group-members-card"><div className="section-heading"><h3>Members</h3><span className="muted">{groupMembers.length}</span></div>{groupDetailLoading?<p className="muted">Loading members…</p>:groupMembers.map(member=><div className="group-member-row" key={member.user_id}><span className="mini-avatar">{initials(member.display_name||member.username)}</span><div><strong>{member.display_name||member.username}</strong><small>@{member.username}</small></div><span className="member-role">{member.role}</span></div>)}</div></>:<><div className="groups-page-heading"><div><h2>Groups</h2><p className="muted">Find people who share your interests.</p></div><button onClick={()=>{setGroupName("");setGroupDescription("");setGroupPrivacy("public");setNotice("Use the form below to create your group.");}}>＋ Create</button></div>
 <div className="groups-search"><AppIcon name="search"/><input aria-label="Search groups" placeholder="Search groups" value={groupSearch} onChange={e=>setGroupSearch(e.target.value)}/></div>
 <div className="groups-filter-tabs" role="tablist" aria-label="Group filters">{["For you","Your groups","Discover","Invites"].map(tab=><button key={tab} role="tab" aria-selected={groupFilter===tab} className={groupFilter===tab?"selected":""} onClick={()=>setGroupFilter(tab)}>{tab}</button>)}</div>
 <div className="section-card groups-list-card"><div className="section-heading"><h2>{groupFilter==="Your groups"?"Your groups":groupFilter==="Invites"?"Group invites":groupFilter==="Discover"?"Discover groups":"Groups for you"}</h2><span className="muted">{groups.length} found</span></div>
 {groupFilter==="Invites"?<p className="muted">You have no group invitations to show. Invitations will appear here when the group invitation feature is available.</p>:null}
 {groupFilter!=="Invites"&&groups.filter(g=>(groupFilter!=="Your groups"||g.membership_status==="active")&&(groupSearch.trim()===""||(g.name+" "+g.description).toLowerCase().includes(groupSearch.toLowerCase()))).length===0&&<p className="muted">{groupFilter==="Your groups"?"You haven’t joined any groups yet.":"No matching groups found. Try another search or create a group."}</p>}
 {groupFilter!=="Invites"&&groups.filter(g=>(groupFilter!=="Your groups"||g.membership_status==="active")&&(groupSearch.trim()===""||(g.name+" "+g.description).toLowerCase().includes(groupSearch.toLowerCase()))).map(group=><div className="group-discovery-row" key={group.id}><div className="group-avatar-tile">{initials(group.name)}</div><div className="group-discovery-copy"><button className="group-name-link" onClick={()=>void openGroup(group)}>{group.name}</button><small>{group.privacy==="private"?"Private":"Public"} · {group.member_count} {group.member_count===1?"member":"members"}</small>{group.description&&<p>{group.description}</p>}</div>{group.membership_status==="active"?<span className="joined-label">Joined</span>:group.membership_status==="pending"?<span className="joined-label">Pending</span>:<button disabled={busyIds.includes(group.id)} onClick={()=>void joinGroup(group)}>{busyIds.includes(group.id)?"…":group.privacy==="private"?"Request":"Join"}</button>}</div>)}
 </div>
 <form className="section-card create-space-form groups-create-form" onSubmit={createGroup}><h2>Create a group</h2><p className="muted">Start a community around a shared interest.</p><input required minLength={3} maxLength={80} placeholder="Group name" value={groupName} onChange={e=>setGroupName(e.target.value)}/><textarea maxLength={1000} placeholder="What is this group about?" value={groupDescription} onChange={e=>setGroupDescription(e.target.value)}/><div className="form-actions"><label>Privacy <select value={groupPrivacy} onChange={e=>setGroupPrivacy(e.target.value)}><option value="public">Public</option><option value="private">Private · request to join</option></select></label><button disabled={!groupName.trim()||creatingSpace}>{creatingSpace?"Creating…":"Create group"}</button></div></form></>} 
 </section>}
{active==="Messages"&&<section className="section-card"><div className="section-heading"><h2>Your messages</h2><span className="muted">Private conversations</span></div><div className="message-layout"><div className="conversation-list">{conversations.length===0&&<p className="muted">No conversations yet. Open Friends and choose Message beside a friend.</p>}{conversations.map(c=><button key={c.id} className={"conversation-item "+(selectedConversation===c.id?"conversation-selected":"")} onClick={()=>void openConversation(c.id)}><span className="mini-avatar">{initials(c.other_display_name||c.other_username||"Member")}</span><span className="conversation-copy"><strong>{c.other_display_name||c.other_username||"Conversation"}</strong><small>{c.last_message||"Start the conversation"}</small></span>{c.unread_count>0&&<b className="nav-count">{c.unread_count}</b>}</button>)}</div><div className="chat-panel">{!selectedConversation?<div className="chat-empty">Choose a conversation to read and reply.</div>:<><div className="message-history">{loadingMessages&&<p className="muted">Loading messages…</p>}{messages.map(m=><div key={m.id} className={"message-bubble "+(m.sender_id===user.id?"message-mine":"message-theirs")}><small>{m.display_name||m.username}</small><p>{m.body}</p><time>{new Date(m.created_at).toLocaleTimeString()}</time></div>)}</div><form className="message-compose" onSubmit={sendMessage}><input aria-label="Write a message" placeholder="Write a message…" maxLength={5000} value={messageDraft} onChange={e=>setMessageDraft(e.target.value)}/><button disabled={!messageDraft.trim()||sendingMessage}>{sendingMessage?"Sending…":"Send"}</button></form></>}</div></div></section>}
{active==="Marketplace"&&<section className="section-stack"><form className="section-card create-space-form" onSubmit={createListing}><h2>Sell something</h2><p className="muted">Create a listing for the Circlo community. Prices are entered in naira.</p><input required minLength={3} maxLength={120} placeholder="What are you selling?" value={listingTitle} onChange={e=>setListingTitle(e.target.value)}/><textarea maxLength={3000} placeholder="Describe your item…" value={listingDescription} onChange={e=>setListingDescription(e.target.value)}/><label className="listing-photo-picker">Add a photo (JPG, PNG or WebP, up to 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setListingPhoto(e.target.files?.[0]||null)}/>{listingPhoto&&<small>{listingPhoto.name}</small>}</label><div className="listing-form-grid"><input required type="number" min="0" step="0.01" placeholder="Price (₦)" value={listingPrice} onChange={e=>setListingPrice(e.target.value)}/><input maxLength={60} placeholder="Category" value={listingCategory} onChange={e=>setListingCategory(e.target.value)}/><input maxLength={100} placeholder="Location" value={listingLocation} onChange={e=>setListingLocation(e.target.value)}/></div><div className="form-actions"><span className="muted">No payment is collected when you publish.</span><button disabled={!listingTitle.trim()||!listingPrice.trim()||creatingListing}>{creatingListing?"Publishing…":"Publish listing"}</button></div></form><div className="section-card"><div className="section-heading"><h2>Marketplace</h2><span className="muted">{listings.length} listings</span></div>{listings.length===0&&<p className="muted">No listings are available yet. Be the first to list something.</p>}<div className="listing-grid">{listings.map(item=><article className="listing-card" key={item.id}>{item.image_key?<img className="listing-photo" src={"/api/media/"+encodeURIComponent(item.image_key)} alt={item.title}/>:<div className="listing-placeholder">▱</div>}<div className="listing-card-body"><strong>{item.title}</strong><b>₦{(item.price_minor/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})}</b><p>{item.description||"No description provided."}</p><small>{item.category||"General"}{item.location_label?" · "+item.location_label:""} · by {item.seller_name}</small><button onClick={()=>void requestOrder(item)} disabled={item.seller_id===user.id}>Request to buy</button></div></article>)}</div></div><div className="section-card"><div className="section-heading"><h2>Your orders</h2><span className="muted">{orders.length} requests</span></div>{loadingOrders&&<p className="muted">Loading orders…</p>}{!loadingOrders&&orders.length===0&&<p className="muted">No order requests yet.</p>}{orders.map(order=><article className="market-order-row" key={order.id}><div className="market-order-info"><strong>{order.title}</strong><small>₦{(order.amount_minor/100).toLocaleString("en-NG",{minimumFractionDigits:2,maximumFractionDigits:2})} · {order.buyer_id===user.id?"Seller: "+order.seller_name:"Buyer: "+order.buyer_name}</small><span className="order-status">{order.status}</span></div><div className="market-order-actions">{order.seller_id===user.id&&order.status==="pending"&&<><button disabled={orderBusy.includes(order.id)} onClick={()=>void updateMarketOrder(order,"accept")}>Accept</button><button className="subtle-danger" disabled={orderBusy.includes(order.id)} onClick={()=>void updateMarketOrder(order,"reject")}>Decline</button></>}{order.seller_id===user.id&&order.status==="accepted"&&<button disabled={orderBusy.includes(order.id)} onClick={()=>void updateMarketOrder(order,"complete")}>Mark completed</button>}{order.buyer_id===user.id&&(order.status==="pending"||order.status==="accepted")&&<button className="subtle-danger" disabled={orderBusy.includes(order.id)} onClick={()=>void updateMarketOrder(order,"cancel")}>Cancel request</button>}</div></article>)}</div></section>}
{!["Home","Friends","Groups","Notifications","Messages","Marketplace","Reels"].includes(active)&&<section className="empty-section"><div className="section-symbol">{navItems.find(item=>item.label===active)?.icon}</div><h2>{active} is next</h2><p>This section will be connected to its server-backed features in the next build stage. Your account and existing data remain unchanged.</p><button className="back-home" onClick={()=>go("Home")}>Back to home</button></section>}
   </main>
   <aside className="right-rail"><div className="rail-card"><div className="rail-title">THE CIRCLO PLAN</div><h3>Built around community.</h3><p>Connect with friends, join groups, follow pages and discover what matters to you.</p><div className="rail-divider"/><div className="rail-foot">Your feed and connections are loaded from Circlo’s server.</div></div></aside>
  </div>}
  {mobileMenuOpen&&<section className="menu-page" aria-label="Menu">
   <div className="menu-page-header"><h1>Menu</h1><div><button className="header-icon-button" aria-label="Settings" onClick={()=>navigateLegal("/settings")}>⚙</button><button className="header-icon-button" aria-label="Search" onClick={()=>{setMobileMenuOpen(false);setSearchOpen(true);}}> <AppIcon name="search"/></button></div></div>
   <button className="menu-profile-row" onClick={()=>{setMobileMenuOpen(false);setNotice("Profile details are not available in this build yet.");}}><span className="user-avatar">{initials(user.display_name||user.username)}</span><span><strong>{user.display_name||user.username}</strong><small>View your profile</small></span><b>›</b></button>
   <h3>Shortcuts</h3><div className="menu-shortcuts">{[{label:"Friends",icon:"users"},{label:"Groups",icon:"users"},{label:"Messages",icon:"message-circle"},{label:"Reels",icon:"clapperboard"},{label:"Marketplace",icon:"store"},{label:"Saved",icon:"bookmark"},{label:"Orders",icon:"shopping-bag"},{label:"Explore",icon:"compass"}].map(item=><button key={item.label} onClick={()=>{setMobileMenuOpen(false);if(["Friends","Groups","Messages","Reels","Marketplace"].includes(item.label))go(item.label as Section);else setNotice(item.label+" is not available yet.");}}><AppIcon name={item.icon}/><strong>{item.label}</strong></button>)}</div>
   <button className="menu-collapse-row" onClick={()=>navigateLegal("/support")}>Help and support <span>›</span></button><button className="menu-collapse-row" onClick={()=>navigateLegal("/settings")}>Settings and privacy <span>›</span></button><button className="menu-collapse-row" onClick={()=>navigateLegal("/legal")}>Legal <span>›</span></button><button className="menu-logout" onClick={()=>void signOut()}>Log out</button>
  </section>}
  {composerOpen&&<div className="post-editor-overlay" role="dialog" aria-modal="true" aria-label="Create post"><form className="post-editor" onSubmit={publish}><header><button className="header-icon-button" aria-label="Close" onClick={()=>setComposerOpen(false)}>‹</button><strong>Create post</strong><button type="submit" disabled={!draft.trim()||posting}>{posting?"Posting…":"Post"}</button></header><div className="post-editor-author"><span className="user-avatar">{initials(user.display_name||user.username)}</span><div><strong>{user.display_name||user.username}</strong><select aria-label="Post audience" value={visibility} onChange={e=>setVisibility(e.target.value)}><option value="public">Public</option><option value="friends">Friends</option><option value="private">Only me</option></select></div></div><textarea autoFocus maxLength={5000} placeholder="What’s on your mind?" value={draft} onChange={e=>setDraft(e.target.value)}/><small>{draft.length}/5000</small></form></div>}{createSheetOpen&&<div className="mobile-menu-overlay" role="dialog" aria-modal="true" aria-label="Create" onClick={()=>setCreateSheetOpen(false)}><div className="mobile-menu-panel create-sheet" onClick={e=>e.stopPropagation()}><div className="sheet-handle"/><div className="mobile-menu-heading"><strong>Create</strong><button onClick={()=>setCreateSheetOpen(false)} aria-label="Close create menu">×</button></div>{["Post","Story","Reel","Live video","Group","Marketplace listing"].map(label=><button key={label} onClick={()=>{setCreateSheetOpen(false);if(label==="Post"){go("Home");setComposerOpen(true);}else if(label==="Group")go("Groups");else if(label==="Marketplace listing")go("Marketplace");else setNotice(label+" creation is not available yet.");}}><span className="create-row-icon"><AppIcon name={label==="Post"?"message-circle":label==="Story"?"camera":label==="Reel"?"clapperboard":label==="Live video"?"video":label==="Group"?"users":"store"}/></span><span className="create-row-copy"><strong>{label}</strong><small>{({"Post":"Share something with your friends","Story":"Share a photo or text for 24 hours","Reel":"Share a short video","Live video":"Broadcast live to your friends","Group":"Bring people together","Marketplace listing":"Sell something"} as Record<string,string>)[label]}</small></span><span>›</span></button>)}</div></div>}

 </div>;
}
export default App;
