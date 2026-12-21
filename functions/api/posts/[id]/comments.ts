import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
import { moderateUserText, saveModerationEvent } from "../../_shared/moderation";
interface Context extends PagesContext { params:{id:string}; }
async function canViewGroupPost(env:PagesContext["env"],groupId:string,viewerId:string):Promise<boolean>{
 const group=await env.DB.prepare("SELECT privacy,owner_id,EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=groups.owner_id) OR (b.blocker_id=groups.owner_id AND b.blocked_id=?)) AS owner_blocked FROM groups WHERE id=? AND status='active'").bind(viewerId,viewerId,groupId).first<{privacy:string;owner_id:string;owner_blocked:number}>();
 if(!group)return false;
 if(group.privacy==="public"||group.owner_id===viewerId)return true;
 if(group.owner_blocked)return false;
 return !!(await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(groupId,viewerId).first());
}

export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const viewer=await getAuthUser(request,env); if(!viewer) return json({error:"Sign in to view comments."},401);
 const post=await env.DB.prepare("SELECT author_id,visibility,status,group_id FROM posts WHERE id=?").bind(params.id).first<{author_id:string;visibility:string;status:string;group_id:string|null}>();
 if(!post||post.status!=="published") return json({error:"Post not found."},404);
 if(post.visibility==="group"&&post.group_id){
  if(!(await canViewGroupPost(env,post.group_id,viewer.id)))return json({error:"You cannot view this post."},403);
 }else if(post.author_id!==viewer.id&&post.visibility!=="public"){
  const allowed=post.visibility==="friends"?!!(await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,viewer.id,viewer.id,post.author_id).first()):false;
  if(!allowed)return json({error:"You cannot view this post."},403);
 }
 const rows=await env.DB.prepare(`SELECT c.id,c.post_id,c.author_id,c.parent_id,c.root_comment_id,c.reply_to_user_id,c.body,c.status,c.created_at,
 p.username,p.display_name,p.avatar_key,
 CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN author.verified_until ELSE NULL END AS verifiedUntil,
 rp.username AS reply_to_username,rp.display_name AS reply_to_display_name,
 CASE WHEN reply_user.verified=1 AND (reply_user.verified_until IS NULL OR datetime(reply_user.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS reply_to_verified,
 CASE WHEN reply_user.verified=1 AND (reply_user.verified_until IS NULL OR datetime(reply_user.verified_until)>CURRENT_TIMESTAMP) THEN reply_user.verified_until ELSE NULL END AS replyToVerifiedUntil,
 (SELECT COUNT(*) FROM post_comments child WHERE child.root_comment_id=COALESCE(c.root_comment_id,c.id) AND child.parent_id IS NOT NULL AND child.status='visible') AS reply_count,
 (SELECT COUNT(*) FROM comment_reactions cr JOIN users cru ON cru.id=cr.user_id AND cru.status='active' AND cru.deactivated_at IS NULL WHERE cr.comment_id=c.id AND NOT EXISTS(SELECT 1 FROM blocks rb WHERE (rb.blocker_id=? AND rb.blocked_id=cr.user_id) OR (rb.blocker_id=cr.user_id AND rb.blocked_id=?))) AS reaction_count,
 (SELECT cr.reaction FROM comment_reactions cr WHERE cr.comment_id=c.id AND cr.user_id=? LIMIT 1) AS my_reaction
 FROM post_comments c JOIN profiles p ON p.user_id=c.author_id JOIN users author ON author.id=c.author_id
 LEFT JOIN profiles rp ON rp.user_id=c.reply_to_user_id LEFT JOIN users reply_user ON reply_user.id=c.reply_to_user_id
 WHERE c.post_id=? AND author.status='active' AND author.deactivated_at IS NULL AND (c.status='visible' OR (c.status='removed' AND EXISTS(SELECT 1 FROM post_comments child WHERE child.root_comment_id=COALESCE(c.root_comment_id,c.id) AND child.status='visible')))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=c.author_id) OR (b.blocker_id=c.author_id AND b.blocked_id=?))
 ORDER BY COALESCE((SELECT root.created_at FROM post_comments root WHERE root.id=COALESCE(c.root_comment_id,c.id)),c.created_at),CASE WHEN c.parent_id IS NULL THEN 0 ELSE 1 END,c.created_at ASC LIMIT 500`).bind(viewer.id,viewer.id,viewer.id,params.id,viewer.id,viewer.id).all();
 return json({comments:rows.results||[]});
};
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request)) return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env); if(!user) return json({error:"Sign in to comment."},401);
 if(!(await rateLimit(request,env,"comment",30))) return json({error:"You are commenting too quickly."},429);
 const post=await env.DB.prepare("SELECT author_id,visibility,status,comments_enabled,group_id FROM posts WHERE id=?").bind(params.id).first<{author_id:string;visibility:string;status:string;comments_enabled:number;group_id:string|null}>();
 if(!post||post.status!=="published") return json({error:"Post not found."},404);
 if(!post.comments_enabled) return json({error:"Comments are disabled for this post."},403);
 if(post.author_id!==user.id){
  const blocked=await env.DB.prepare("SELECT 1 AS blocked FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1").bind(user.id,post.author_id,post.author_id,user.id).first();
  if(blocked)return json({error:"You cannot comment on this post."},403);
 }
 if(post.visibility==="group"&&post.group_id){
  if(!(await canViewGroupPost(env,post.group_id,user.id)))return json({error:"You cannot comment on this post."},403);
 }else if(post.author_id!==user.id&&post.visibility!=="public"){
  const allowed=post.visibility==="friends"?!!(await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,user.id,user.id,post.author_id).first()):false;
  if(!allowed)return json({error:"You cannot comment on this post."},403);
 }
 let body:{text?:string;parentCommentId?:string;parentId?:string}; try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const text=(body.text||"").trim(); if(!text||text.length>2000) return json({error:"Comments must contain 1–2,000 characters."},400);
 const decision=await moderateUserText(env,text);
 const publish=decision.status==="allowed"||decision.status==="disabled";
 const id=crypto.randomUUID();
 let parentId:string|null=null,rootCommentId:string|null=null,replyToUserId:string|null=null;
 const requestedParentId=body.parentCommentId||body.parentId;
 if(requestedParentId){
  const parent=await env.DB.prepare("SELECT id,author_id,parent_id,root_comment_id FROM post_comments WHERE id=? AND post_id=? AND status='visible'").bind(requestedParentId,params.id).first<{id:string;author_id:string;parent_id:string|null;root_comment_id:string|null}>();
  if(!parent)return json({error:"Reply target not found."},404);
  parentId=parent.root_comment_id||parent.parent_id||parent.id;
  rootCommentId=parent.root_comment_id||parent.parent_id||parent.id;
  replyToUserId=parent.author_id;
  if(parent.author_id!==user.id){
   const blocked=await env.DB.prepare("SELECT 1 AS blocked FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1").bind(user.id,parent.author_id,parent.author_id,user.id).first();
   if(blocked)return json({error:"You cannot reply to this comment."},403);
  }
 }
 const statements=[env.DB.prepare("INSERT INTO post_comments(id,post_id,author_id,parent_id,root_comment_id,reply_to_user_id,body,status) VALUES(?,?,?,?,?,?,?,?)").bind(id,params.id,user.id,parentId,rootCommentId,replyToUserId,text,publish?"visible":"hidden")];
 if(publish){
  const authorPref=await env.DB.prepare("SELECT notifications_enabled FROM post_user_preferences WHERE user_id=? AND post_id=?").bind(post.author_id,params.id).first<{notifications_enabled:number}>();
  const replyPref=replyToUserId?await env.DB.prepare("SELECT notifications_enabled FROM post_user_preferences WHERE user_id=? AND post_id=?").bind(replyToUserId,params.id).first<{notifications_enabled:number}>():null;
  if(parentId&&replyToUserId&&replyToUserId!==user.id&&(!replyPref||replyPref.notifications_enabled)){
   statements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'comment_reply','post',?,?)").bind(crypto.randomUUID(),replyToUserId,user.id,params.id,JSON.stringify({commentId:id,rootCommentId:rootCommentId,postId:params.id})));
  }else if(!parentId&&post.author_id!==user.id&&(!authorPref||authorPref.notifications_enabled)){
   statements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'post_comment','post',?,?)").bind(crypto.randomUUID(),post.author_id,user.id,params.id,JSON.stringify({commentId:id,postId:params.id})));
  }
  const watchers=await env.DB.prepare("SELECT pref.user_id FROM post_user_preferences pref JOIN users u ON u.id=pref.user_id AND u.status='active' AND u.deactivated_at IS NULL WHERE pref.post_id=? AND pref.notifications_enabled=1 AND pref.user_id<>? AND pref.user_id<>? AND (? IS NULL OR pref.user_id<>?) AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=pref.user_id AND b.blocked_id=?) OR (b.blocker_id=? AND b.blocked_id=pref.user_id))").bind(params.id,user.id,post.author_id,replyToUserId,replyToUserId,user.id,user.id).all<{user_id:string}>();
  for(const watcher of watchers.results||[])statements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'post_comment','post',?,?)").bind(crypto.randomUUID(),watcher.user_id,user.id,params.id,JSON.stringify({commentId:id,rootCommentId,postId:params.id})));
 }
 await env.DB.batch(statements);
 await saveModerationEvent(env,{targetType:"comment",targetId:id,authorId:user.id,text,decision});
 if(!publish)return json({ok:true,pendingReview:true,message:decision.status==="blocked"?"This comment was held because the safety checker detected potentially harmful content.":"This comment is hidden until a moderator can review it."},202);
 const comment=await env.DB.prepare(`SELECT c.id,c.post_id,c.author_id,c.parent_id,c.root_comment_id,c.reply_to_user_id,c.body,c.created_at,p.username,p.display_name,p.avatar_key,CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN author.verified_until ELSE NULL END AS verifiedUntil,rp.display_name AS reply_to_display_name,rp.username AS reply_to_username,CASE WHEN reply_user.verified=1 AND (reply_user.verified_until IS NULL OR datetime(reply_user.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS reply_to_verified,0 AS reaction_count,NULL AS my_reaction FROM post_comments c JOIN profiles p ON p.user_id=c.author_id JOIN users author ON author.id=c.author_id LEFT JOIN profiles rp ON rp.user_id=c.reply_to_user_id LEFT JOIN users reply_user ON reply_user.id=c.reply_to_user_id WHERE c.id=?`).bind(id).first();
 return json({comment},201);
};
