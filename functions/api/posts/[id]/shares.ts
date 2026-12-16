import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
import { getShareablePost, originalPostId, shareCount } from "../../_shared/post-sharing";
interface Context extends PagesContext { params:{id:string}; }
type ShareType="feed"|"story"|"message"|"group";
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view shares."},401);
 const post=await getShareablePost(env,user.id,params.id);if(!post)return json({error:"Post not found."},404);
 const rootId=await originalPostId(env,post.id);
 const url=new URL(request.url),limit=Math.min(30,Math.max(1,Number(url.searchParams.get("limit"))||20)),before=url.searchParams.get("before");
 const split=before?.indexOf("~")??-1, beforeAt=split>0?before!.slice(0,split):null,beforeId=split>0?before!.slice(split+1):null;
 const visibilityFilter="(s.audience='public' OR s.user_id=? OR EXISTS(SELECT 1 FROM posts original WHERE original.id=s.original_post_id AND original.author_id=?) OR EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=s.user_id AND f.addressee_id=?) OR (f.addressee_id=s.user_id AND f.requester_id=?))))";
 const count=await env.DB.prepare(`SELECT COUNT(*) AS total FROM shares s WHERE s.original_post_id=? AND s.deleted_at IS NULL AND ${visibilityFilter}
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=?))`).bind(rootId,user.id,user.id,user.id,user.id,user.id,user.id).first<{total:number}>();
 const rows=await env.DB.prepare(`SELECT s.id,s.user_id,s.type,s.caption,s.audience,s.created_at,s.target_id,p.username,p.display_name,p.avatar_key,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil
 FROM shares s JOIN profiles p ON p.user_id=s.user_id JOIN users u ON u.id=s.user_id
 WHERE s.original_post_id=? AND s.deleted_at IS NULL AND ${visibilityFilter}
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=?))
 AND (? IS NULL OR s.created_at<? OR (s.created_at=? AND s.id<?))
 ORDER BY s.created_at DESC,s.id DESC LIMIT ?`).bind(rootId,user.id,user.id,user.id,user.id,user.id,user.id,beforeAt,beforeAt,beforeAt,beforeId,limit).all();
 const results=rows.results||[],last=results[results.length-1] as {created_at:string;id:string}|undefined;
 return json({shares:results,count:count?.total||0,nextCursor:results.length===limit&&last?last.created_at+"~"+last.id:null});
};

export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to share this post."},401);
 if(!(await rateLimit(request,env,"create_share",60)))return json({error:"You are sharing too quickly. Try again later."},429);
 const recentUserShares=await env.DB.prepare("SELECT COUNT(*) AS total FROM shares WHERE user_id=? AND created_at>=datetime('now','-15 minutes')").bind(user.id).first<{total:number}>();
 if((recentUserShares?.total||0)>=20)return json({error:"You have reached the sharing limit. Try again later."},429);
 let body:{type?:ShareType;targetId?:string;caption?:string;audience?:string;idempotencyKey?:string};
 try{body=await request.json();}catch{return json({error:"Invalid share details."},400);}
 const type=body.type||"feed",caption=(body.caption||"").trim(),key=(body.idempotencyKey||"").trim();
 if(!["feed","story","message","group"].includes(type))return json({error:"Choose a valid sharing destination."},400);
 if(caption.length>2000)return json({error:"Share captions can contain up to 2,000 characters."},400);
 if(!key||key.length>120)return json({error:"A valid idempotency key is required."},400);
 if(body.audience!==undefined&&!["public","friends"].includes(body.audience))return json({error:"Shares must use a Friends or Public audience."},400);
 const post=await getShareablePost(env,user.id,params.id);
 if(!post)return json({error:"This post can't be shared."},403);
 if(!post.sharing_enabled)return json({error:"This post can't be shared."},403);
 const rootId=await originalPostId(env,post.id);
 const origin=await env.DB.prepare("SELECT author_id,visibility,group_id FROM posts WHERE id=?").bind(rootId).first<{author_id:string;visibility:string;group_id:string|null}>();
 if(!origin)return json({error:"This post can\u0027t be shared."},403);
 const ownerBlock=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,post.author_id,post.author_id,user.id).first();
 if(ownerBlock)return json({error:"This post can't be shared."},403);
 const recent=await env.DB.prepare("SELECT id,target_id,type,created_at FROM shares WHERE user_id=? AND original_post_id=? AND type=? AND (? IN ('feed','story') OR target_id=?) AND deleted_at IS NULL AND created_at>=datetime('now','-5 seconds') ORDER BY created_at DESC LIMIT 1").bind(user.id,rootId,type,type,body.targetId||null).first<{id:string;target_id:string|null;type:string;created_at:string}>();
 if(recent)return json({ok:true,duplicate:true,share:{id:recent.id,targetId:recent.target_id,type:recent.type,originalPostId:rootId},shareCount:await shareCount(env,rootId,user.id)});
 let originGroupPrivacy:string|null=null;
 if(origin.visibility==="group"){
  const originGroup=origin.group_id?await env.DB.prepare("SELECT privacy,status FROM groups WHERE id=?").bind(origin.group_id).first<{privacy:string;status:string}>():null;
  if(!originGroup||originGroup.status!=="active")return json({error:"This post can't be shared."},403);
  originGroupPrivacy=originGroup.privacy;
  if(originGroupPrivacy==="private"&&type!=="message")return json({error:"This post can't be shared."},403);
 }
 const audience=origin.visibility==="friends"||(origin.visibility==="group"&&originGroupPrivacy==="private")?"friends":body.audience==="public"?"public":"friends";
 if(origin.visibility==="friends"&&audience!=="friends")return json({error:"Friends posts can only be shared with Friends."},403);
 if(type==="group"&&origin.visibility!=="public"&&!(origin.visibility==="group"&&originGroupPrivacy==="public"))return json({error:"Only Public posts can be shared to a group."},403);
 if(type==="story"&&origin.visibility==="friends"&&audience!=="friends")return json({error:"Friends posts can only be shared with Friends."},403);

 const destinationId=body.targetId||null;
 let targetId=destinationId,destinationRecordId:string|null=null;
 if(type==="feed"){destinationRecordId=crypto.randomUUID();targetId=destinationRecordId;}
 if(type==="story"){targetId=crypto.randomUUID();destinationRecordId=targetId;}
 if(type==="group"){if(!destinationId)return json({error:"Choose a group first."},400);targetId=destinationId;destinationRecordId=crypto.randomUUID();}
 if(type==="message"&&!targetId)return json({error:"Choose a conversation first."},400);
 if(type==="message"){
  const member=await env.DB.prepare("SELECT 1 AS ok FROM conversation_members cm WHERE cm.conversation_id=? AND cm.user_id=?").bind(targetId,user.id).first<{ok:number}>();
  if(!member)return json({error:"Conversation not found."},404);
  const others=await env.DB.prepare("SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id<>?").bind(targetId,user.id).all<{user_id:string}>();
  if(!others.results?.length)return json({error:"Conversation has no other members."},409);
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id IN (SELECT user_id FROM conversation_members WHERE conversation_id=?)) OR (blocked_id=? AND blocker_id IN (SELECT user_id FROM conversation_members WHERE conversation_id=?))").bind(user.id,targetId,user.id,targetId).first();
  if(blocked)return json({error:"This conversation is unavailable."},403);
  if(origin.visibility==="friends"){
   for(const recipient of others.results){
    const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(origin.author_id,recipient.user_id,recipient.user_id,origin.author_id).first();
    if(!friend)return json({error:"Friends posts can only be sent to the author's friends."},403);
   }
  }
  if(origin.visibility==="group"&&originGroupPrivacy==="private"&&origin.group_id){
   for(const recipient of others.results){
    const groupMember=await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(origin.group_id,recipient.user_id).first();
    if(!groupMember)return json({error:"Private group posts can only be sent to group members."},403);
   }
  }
 }
 if(type==="group"){
  const group=await env.DB.prepare("SELECT id,privacy,status FROM groups WHERE id=?").bind(targetId).first<{id:string;privacy:string;status:string}>();
  const member=await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(targetId,user.id).first();
  if(!group||group.status!=="active"||!member)return json({error:"Join the group before sharing there."},403);
 }
 const shareId=crypto.randomUUID();
 const insert=await env.DB.prepare(`INSERT INTO shares(id,user_id,post_id,original_post_id,type,target_id,caption,audience,idempotency_key)
 SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM posts WHERE id=? AND status='published' AND sharing_enabled=1)
 AND NOT EXISTS(SELECT 1 FROM shares WHERE user_id=? AND original_post_id=? AND type=? AND (? IN ('feed','story') OR target_id=?) AND deleted_at IS NULL AND created_at>=datetime('now','-5 seconds'))`)
 .bind(shareId,user.id,post.id,rootId,type,targetId,caption,audience,key,post.id,user.id,rootId,type,type,targetId).run();
 if(!insert.meta?.changes){
  const duplicate=await env.DB.prepare("SELECT id,target_id,type FROM shares WHERE user_id=? AND (idempotency_key=? OR (original_post_id=? AND type=? AND (? IN ('feed','story') OR target_id=?) AND deleted_at IS NULL AND created_at>=datetime('now','-5 seconds'))) ORDER BY created_at DESC LIMIT 1").bind(user.id,key,rootId,type,type,targetId).first<{id:string;target_id:string|null;type:string}>();
  if(duplicate)return json({ok:true,duplicate:true,share:{id:duplicate.id,targetId:duplicate.target_id,type:duplicate.type,originalPostId:rootId},shareCount:await shareCount(env,rootId,user.id)});
  return json({error:"This post can't be shared."},403);
 }
 const statements=[];
 if(type==="feed"||type==="group"){
  statements.push(env.DB.prepare("INSERT INTO posts(id,author_id,body,visibility,group_id,status,shared_post_id,share_id) VALUES(?,?,?,?,?,'published',?,?)").bind(destinationRecordId,user.id,caption,type==="group"?"group":audience,type==="group"?targetId:null,post.id,shareId));
 }
 if(type==="story"){
  statements.push(env.DB.prepare("INSERT INTO stories(id,author_id,story_type,body,caption,background_color,audience,status,expires_at,shared_post_id,share_id) VALUES(?,?,'text','',?,'navy',?,'published',datetime('now','+24 hours'),?,?)").bind(targetId,user.id,caption,audience,post.id,shareId));
 }
 if(type==="message"){
  statements.push(env.DB.prepare("INSERT INTO messages(id,conversation_id,sender_id,body,message_type,shared_post_id,share_id) VALUES(?,?,?,?,'text',?,?)").bind(shareId,targetId,user.id,caption,post.id,shareId));
  statements.push(env.DB.prepare("UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(targetId));
  const recipients=await env.DB.prepare("SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id<>?").bind(targetId,user.id).all<{user_id:string}>();
  for(const recipient of recipients.results||[]){
   statements.push(env.DB.prepare("INSERT OR IGNORE INTO message_receipts(message_id,user_id) VALUES(?,?)").bind(shareId,recipient.user_id));
   statements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'new_message','conversation',?,?)").bind(crypto.randomUUID(),recipient.user_id,user.id,targetId,JSON.stringify({messageId:shareId,sharedPostId:post.id})));
  }
 }
 if(origin.author_id!==user.id){
  statements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'post_shared','post',?,?)").bind(crypto.randomUUID(),origin.author_id,user.id,rootId,JSON.stringify({shareId,originalPostId:rootId,sharedPostId:post.id,sharedCopyId:(type==="feed"||type==="group")?destinationRecordId:null,shareType:type})));
 }
 if(statements.length)await env.DB.batch(statements);
 const total=await shareCount(env,rootId,user.id);
 return json({ok:true,duplicate:false,share:{id:shareId,targetId,type,originalPostId:rootId,postId:post.id,sharedPostId:destinationRecordId},shareCount:total},201);
};
