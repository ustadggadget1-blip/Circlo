export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Sign in to view this post."},401);
 const post=await env.DB.prepare(`SELECT p.id,p.author_id,p.body,p.visibility,p.group_id,p.created_at,p.edited_at,
  pr.username,pr.display_name,pr.avatar_key,
  CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
  CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN author.verified_until ELSE NULL END AS verifiedUntil,
  (SELECT COUNT(*) FROM post_reactions r WHERE r.post_id=p.id) AS reaction_count,
  (SELECT COUNT(*) FROM post_comments c JOIN users cu ON cu.id=c.author_id AND cu.status='active' AND cu.deactivated_at IS NULL WHERE c.post_id=p.id AND c.status='visible' AND c.parent_id IS NULL AND NOT EXISTS(SELECT 1 FROM blocks cb WHERE (cb.blocker_id=? AND cb.blocked_id=c.author_id) OR (cb.blocker_id=c.author_id AND cb.blocked_id=?))) AS comment_count,
  (SELECT reaction FROM post_reactions r WHERE r.post_id=p.id AND r.user_id=?) AS my_reaction,
  (SELECT COUNT(*) FROM shares s WHERE s.post_id=p.id AND s.deleted_at IS NULL
   AND (s.audience='public' OR s.user_id=? OR EXISTS(SELECT 1 FROM posts original WHERE original.id=s.original_post_id AND original.author_id=?)
   OR EXISTS(SELECT 1 FROM friendships sf WHERE sf.status='accepted' AND ((sf.requester_id=s.user_id AND sf.addressee_id=?) OR (sf.addressee_id=s.user_id AND sf.requester_id=?))))
   AND NOT EXISTS(SELECT 1 FROM blocks sb WHERE (sb.blocker_id=? AND sb.blocked_id=s.user_id) OR (sb.blocker_id=s.user_id AND sb.blocked_id=?))) AS share_count,
  p.shared_post_id,p.share_id,CASE WHEN p.shared_post_id IS NULL THEN p.sharing_enabled ELSE MIN(p.sharing_enabled,COALESCE((SELECT CASE WHEN root.status='published' THEN root.sharing_enabled ELSE 0 END FROM posts root WHERE root.id=COALESCE((SELECT rootshare.original_post_id FROM shares rootshare WHERE rootshare.id=p.share_id),p.shared_post_id)),0)) END AS sharing_enabled,CASE WHEN p.shared_post_id IS NULL THEN p.id ELSE COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=p.share_id),p.shared_post_id) END AS original_post_id
  FROM posts p JOIN profiles pr ON pr.user_id=p.author_id JOIN users author ON author.id=p.author_id
  WHERE p.id=? AND p.status='published'`).bind(viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,params.id).first<any>();
 if(!post)return json({error:"Post not found."},404);
 if(post.author_id!==viewer.id){
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewer.id,post.author_id,post.author_id,viewer.id).first();
  if(blocked||post.visibility==="private")return json({error:"Post not found."},404);
  const originalOwner=post.share_id?await env.DB.prepare("SELECT p.author_id FROM shares s JOIN posts p ON p.id=s.original_post_id WHERE s.id=?").bind(post.share_id).first<{author_id:string}>():null;
  const isOriginalOwner=originalOwner?.author_id===viewer.id;
  if(post.visibility==="friends"){
   const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,viewer.id,viewer.id,post.author_id).first();
   if(!friend&&!isOriginalOwner)return json({error:"Post not found."},404);
  }
  if(post.visibility==="group"){
   if(!post.group_id)return json({error:"Post not found."},404);
   const group=await env.DB.prepare("SELECT privacy,owner_id,status FROM groups WHERE id=?").bind(post.group_id).first<{privacy:string;owner_id:string;status:string}>();
   if(!group||group.status!=="active")return json({error:"Post not found."},404);
   if(group.privacy==="private"&&group.owner_id!==viewer.id&&!isOriginalOwner){
    const member=await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(post.group_id,viewer.id).first();
    if(!member)return json({error:"Post not found."},404);
   }
  }
 }
 const media=await env.DB.prepare("SELECT object_key AS key,media_type AS type,mime_type AS mimeType,sort_order AS sortOrder FROM post_media WHERE post_id=? ORDER BY sort_order").bind(post.id).all();
 let sharedPost=null,sharedUnavailable=false;
 if(post.shared_post_id){
  const root=post.share_id?await env.DB.prepare("SELECT original_post_id FROM shares WHERE id=?").bind(post.share_id).first<{original_post_id:string}>():null;
  const embeddedId=root?.original_post_id||post.shared_post_id;
  const original=await env.DB.prepare(`SELECT p.id,p.author_id,p.body,p.visibility,p.created_at,pr.username,pr.display_name,pr.avatar_key,
   CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified
   FROM posts p JOIN profiles pr ON pr.user_id=p.author_id JOIN users u ON u.id=p.author_id
   WHERE p.id=? AND p.status='published'
   AND (p.author_id=? OR p.visibility='public'
    OR (p.visibility='friends' AND EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=p.author_id AND f.addressee_id=?) OR (f.requester_id=? AND f.addressee_id=p.author_id))))
    OR (p.visibility='group' AND EXISTS(SELECT 1 FROM groups g WHERE g.id=p.group_id AND g.status='active' AND (g.privacy='public' OR EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id=g.id AND gm.user_id=? AND gm.status='active')))))
   AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=?))`).bind(embeddedId,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id).first<any>();
  if(original){const originalMedia=await env.DB.prepare("SELECT object_key AS key,media_type AS type,mime_type AS mimeType,sort_order AS sortOrder FROM post_media WHERE post_id=? ORDER BY sort_order").bind(original.id).all();sharedPost={...original,media:originalMedia.results||[]};}
  else sharedUnavailable=true;
 }
 return json({post:{...post,media:media.results||[],shared_post:sharedPost,shared_unavailable:sharedUnavailable}});
};
import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
import { moderateUserText, saveModerationEvent } from "../_shared/moderation";
interface Context extends PagesContext { params:{id:string}; }
export const onRequestPut=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to edit this post."},401);
 const post=await env.DB.prepare("SELECT author_id,visibility,status FROM posts WHERE id=?").bind(params.id).first<{author_id:string;visibility:string;status:string}>();
 if(!post||post.status!=="published")return json({error:"Post not found."},404);
 if(post.author_id!==user.id)return json({error:"Only the author can edit this post."},403);
 let body:{text?:string;visibility?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const text=(body.text||"").trim(),visibility=body.visibility||post.visibility;if(!text||text.length>5000)return json({error:"Posts must contain 1–5,000 characters."},400);if(!["public","friends","private","group"].includes(visibility))return json({error:"Choose a valid audience."},400);
 const decision=await moderateUserText(env,text);
 const publish=decision.status==="allowed"||decision.status==="disabled";
 await env.DB.prepare("UPDATE posts SET body=?,visibility=?,status=?,edited_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND author_id=? AND status='published'").bind(text,visibility,publish?"published":"hidden",params.id,user.id).run();
 await saveModerationEvent(env,{targetType:"post",targetId:params.id,authorId:user.id,text,decision});
 if(!publish)return json({ok:true,pendingReview:true,message:decision.status==="blocked"?"Your edited post was held because the safety checker detected potentially harmful content.":"Your edited post is hidden until a moderator can review it."},202);
 return json({ok:true,body:text,edited_at:new Date().toISOString()});
};
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to delete this post."},401);
 const post=await env.DB.prepare("SELECT author_id,status,group_id,share_id FROM posts WHERE id=?").bind(params.id).first<{author_id:string;status:string;group_id:string|null;share_id:string|null}>();
 if(!post||post.status!=="published")return json({error:"Post not found."},404);
 let permitted=post.author_id===user.id;
 if(!permitted&&post.group_id){
  const role=await env.DB.prepare("SELECT role FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(post.group_id,user.id).first<{role:string}>();
  permitted=!!role&&["admin","moderator"].includes(role.role);
 }
 if(!permitted)return json({error:"Only the author or an authorized group moderator can delete this post."},403);
 const media=await env.DB.prepare("SELECT object_key FROM post_media WHERE post_id=?").bind(params.id).all<{object_key:string}>();
 await Promise.all((media.results||[]).map(item=>env.MEDIA.delete(item.object_key).catch(()=>{})));
 await env.DB.prepare("DELETE FROM post_media WHERE post_id=?").bind(params.id).run();
 await env.DB.prepare("UPDATE posts SET status='removed',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='published'").bind(params.id).run();
 if(post.share_id)await env.DB.prepare("UPDATE shares SET deleted_at=COALESCE(deleted_at,CURRENT_TIMESTAMP) WHERE id=?").bind(post.share_id).run();
 return json({ok:true});
};
