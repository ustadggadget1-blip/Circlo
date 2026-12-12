import { getAuthUser, json, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext{params:{key:string};}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const key=params.key||"";
 let privateGroupCover=false;
 const storyMatch=key.match(/^story-([0-9a-f-]{36})-[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm)$/i);
 const reelMatch=key.match(/^reel-([0-9a-f-]{36})-[0-9a-f-]{36}\.(mp4|webm)$/i);
 const shortMedia=!!storyMatch||!!reelMatch;
 const marketplaceMatch=key.match(/^marketplace-([0-9a-f-]{36})-[0-9a-f-]{36}\.(jpg|png|webp)$/i);
 const marketplace=!!marketplaceMatch;
 const groupMatch=key.match(/^group-cover-([0-9a-f-]{36})-[0-9a-f-]{36}\.(jpg|png|webp)$/i);
 if(!marketplace&&!groupMatch&&!shortMedia)return json({error:"Media not found."},404);
 if(groupMatch){
  privateGroupCover=true;
  const group=await env.DB.prepare("SELECT id,owner_id,privacy FROM groups WHERE id=? AND cover_key=? AND status='active'").bind(groupMatch[1],key).first<{id:string;owner_id:string;privacy:string}>();
  if(!group)return json({error:"Image not found."},404);
  if(group.privacy==="private"){
   const user=await getAuthUser(request,env);if(!user)return json({error:"Image not found."},404);
   const member=await env.DB.prepare("SELECT 1 AS ok FROM group_members gm WHERE gm.group_id=? AND gm.user_id=? AND gm.status='active' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=gm.user_id) OR (b.blocker_id=gm.user_id AND b.blocked_id=?))").bind(group.id,user.id,user.id,user.id).first();
   if(!member&&group.owner_id!==user.id)return json({error:"Image not found."},404);
  }
 }
 if(shortMedia){
  const user=await getAuthUser(request,env);if(!user)return json({error:"Media not found."},404);
  if(storyMatch){
   const story=await env.DB.prepare(`SELECT s.owner_id,s.audience,s.status,s.expires_at,p.privacy FROM stories s JOIN profiles p ON p.user_id=s.owner_id WHERE s.id=? AND s.object_key=?`).bind(storyMatch[1],key).first<{owner_id:string;audience:string;status:string;expires_at:string;privacy:string}>();
   if(!story||story.status!=="active"||new Date(story.expires_at.replace(" ","T")+"Z").getTime()<=Date.now())return json({error:"Media not found."},404);
   if(story.owner_id!==user.id){
    const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,story.owner_id,story.owner_id,user.id).first();
    if(blocked)return json({error:"Media not found."},404);
    let allowed=story.audience==="public"&&story.privacy==="public";
    if(story.audience==="friends")allowed=!!(await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(story.owner_id,user.id,user.id,story.owner_id).first());
    if(!allowed)return json({error:"Media not found."},404);
   }
  }else if(reelMatch){
   const reel=await env.DB.prepare(`SELECT r.creator_id,r.audience,r.status,p.privacy FROM reels r JOIN profiles p ON p.user_id=r.creator_id WHERE r.id=? AND r.object_key=?`).bind(reelMatch[1],key).first<{creator_id:string;audience:string;status:string;privacy:string}>();
   if(!reel||reel.status!=="published")return json({error:"Media not found."},404);
   if(reel.creator_id!==user.id){
    const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,reel.creator_id,reel.creator_id,user.id).first();
    if(blocked)return json({error:"Media not found."},404);
    let allowed=reel.audience==="public"&&reel.privacy==="public";
    if(reel.audience==="friends")allowed=!!(await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(reel.creator_id,user.id,user.id,reel.creator_id).first());
    if(!allowed)return json({error:"Media not found."},404);
   }
  }
 }
 if(marketplace){
  const user=await getAuthUser(request,env);if(!user)return json({error:"Image not found."},404);
  const listing=await env.DB.prepare(`SELECT l.id FROM marketplace_listings l
   JOIN listing_media lm ON lm.listing_id=l.id
   WHERE l.id=? AND lm.object_key=? AND l.status='active'
   AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=l.seller_id) OR (b.blocker_id=l.seller_id AND b.blocked_id=?))`).bind(marketplaceMatch![1],key,user.id,user.id).first();
  if(!listing)return json({error:"Image not found."},404);
 }
 const rangeHeader=request.headers.get("Range");
 const isVideo=!!(storyMatch&&(storyMatch[2]==="mp4"||storyMatch[2]==="webm")||reelMatch);
 let object;
 let status=200;
 let contentRange:string|undefined;
 let contentLength:number|undefined;
 if(rangeHeader&&shortMedia&&isVideo){
  // Safari and other mobile browsers request video byte ranges for seeking and playback.
  const metadata=await env.MEDIA.head(key);if(!metadata)return json({error:"Media not found."},404);
  const match=rangeHeader.match(/^bytes=(\\d*)-(\\d*)$/);
  if(!match||metadata.size===0)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+metadata.size,"Cache-Control":"private, no-store"}});
  let start:number,end:number;
  if(match[1]===""){
   const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+metadata.size,"Cache-Control":"private, no-store"}});
   start=Math.max(0,metadata.size-suffix);end=metadata.size-1;
  }else{
   start=Number(match[1]);end=match[2]===""?metadata.size-1:Number(match[2]);
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=metadata.size||end<start)return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+metadata.size,"Cache-Control":"private, no-store"}});
   end=Math.min(end,metadata.size-1);
  }
  const length=end-start+1;
  object=await env.MEDIA.get(key,{range:{offset:start,length}});
  if(!object)return json({error:"Media not found."},404);
  status=206;contentRange="bytes "+start+"-"+end+"/"+metadata.size;contentLength=length;
 }else{
  object=await env.MEDIA.get(key);if(!object)return json({error:"Image not found."},404);
  contentLength=object.size;
 }
 const headers=new Headers({"Cache-Control":privateGroupCover||marketplace||shortMedia?"private, no-store":"public, max-age=3600, s-maxage=86400","X-Content-Type-Options":"nosniff"});
 headers.set("Content-Type",object.httpMetadata?.contentType||"application/octet-stream");
 headers.set("Accept-Ranges",isVideo?"bytes":"none");
 if(contentLength!==undefined)headers.set("Content-Length",String(contentLength));
 if(contentRange){headers.set("Content-Range",contentRange);}
 return new Response(object.body,{status,headers});
};
