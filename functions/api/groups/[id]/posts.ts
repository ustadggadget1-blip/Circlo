import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
import { moderateUserText, saveModerationEvent } from "../../_shared/moderation";
interface Context extends PagesContext { params:{id:string}; }
async function groupAccess(env:PagesContext["env"],groupId:string,userId:string){
 return env.DB.prepare("SELECT g.id,g.owner_id,g.privacy,gm.status,EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=g.owner_id) OR (b.blocker_id=g.owner_id AND b.blocked_id=?)) AS owner_blocked FROM groups g LEFT JOIN group_members gm ON gm.group_id=g.id AND gm.user_id=? WHERE g.id=? AND g.status='active'").bind(userId,userId,userId,groupId).first<{id:string;owner_id:string;privacy:string;status:string|null;owner_blocked:number}>();
}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view group discussions."},401);
 const group=await groupAccess(env,params.id,user.id);if(!group)return json({error:"Group not found."},404);
 if(group.privacy==="private"&&group.owner_id!==user.id&&(group.status!=="active"||group.owner_blocked))return json({error:"You must be an approved member to view this discussion."},403);
 const rows=await env.DB.prepare(`SELECT p.id,p.author_id,p.body,p.visibility,p.created_at,p.edited_at,p.sharing_enabled,pr.username,pr.display_name,pr.avatar_key,CASE WHEN au.verified=1 AND (au.verified_until IS NULL OR datetime(au.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN au.verified=1 AND (au.verified_until IS NULL OR datetime(au.verified_until)>CURRENT_TIMESTAMP) THEN au.verified_until ELSE NULL END AS verifiedUntil,
 (SELECT COUNT(*) FROM post_reactions r JOIN users ru ON ru.id=r.user_id AND ru.status='active' AND ru.deactivated_at IS NULL WHERE r.post_id=p.id
  AND NOT EXISTS(SELECT 1 FROM blocks rb WHERE (rb.blocker_id=? AND rb.blocked_id=r.user_id) OR (rb.blocker_id=r.user_id AND rb.blocked_id=?))) AS reaction_count,
 (SELECT COUNT(*) FROM post_comments c JOIN users cu ON cu.id=c.author_id AND cu.status='active' AND cu.deactivated_at IS NULL WHERE c.post_id=p.id AND c.status='visible'
  AND NOT EXISTS(SELECT 1 FROM blocks cb WHERE (cb.blocker_id=? AND cb.blocked_id=c.author_id) OR (cb.blocker_id=c.author_id AND cb.blocked_id=?))) AS comment_count,
 (SELECT r.reaction FROM post_reactions r WHERE r.post_id=p.id AND r.user_id=? LIMIT 1) AS my_reaction,
 (SELECT COUNT(*) FROM shares sh WHERE sh.original_post_id=CASE WHEN p.shared_post_id IS NULL THEN p.id ELSE COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=p.share_id),p.shared_post_id) END AND sh.deleted_at IS NULL
  AND (sh.audience='public' OR sh.user_id=? OR EXISTS(SELECT 1 FROM posts original WHERE original.id=sh.original_post_id AND original.author_id=?)
  OR EXISTS(SELECT 1 FROM friendships sf WHERE sf.status='accepted' AND ((sf.requester_id=sh.user_id AND sf.addressee_id=?) OR (sf.addressee_id=sh.user_id AND sf.requester_id=?))))
  AND NOT EXISTS(SELECT 1 FROM blocks sb WHERE (sb.blocker_id=? AND sb.blocked_id=sh.user_id) OR (sb.blocker_id=sh.user_id AND sb.blocked_id=?))) AS share_count,
 p.shared_post_id,p.share_id,CASE WHEN p.shared_post_id IS NULL THEN p.sharing_enabled ELSE MIN(p.sharing_enabled,COALESCE((SELECT CASE WHEN root.status='published' THEN root.sharing_enabled ELSE 0 END FROM posts root WHERE root.id=COALESCE((SELECT rootshare.original_post_id FROM shares rootshare WHERE rootshare.id=p.share_id),p.shared_post_id)),0)) END AS sharing_enabled,CASE WHEN p.shared_post_id IS NULL THEN p.id ELSE COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=p.share_id),p.shared_post_id) END AS original_post_id,
 op.id AS shared_id,op.author_id AS shared_author_id,op.body AS shared_body,op.created_at AS shared_created_at,
 opr.username AS shared_username,opr.display_name AS shared_display_name,opr.avatar_key AS shared_avatar_key,
 (SELECT json_group_array(json_object('key',pm.object_key,'type',pm.media_type,'mimeType',pm.mime_type)) FROM post_media pm WHERE pm.post_id=op.id) AS shared_media_json
 FROM posts p JOIN profiles pr ON pr.user_id=p.author_id JOIN users au ON au.id=p.author_id
 LEFT JOIN posts op ON op.id=COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=p.share_id),p.shared_post_id) AND op.status='published' LEFT JOIN profiles opr ON opr.user_id=op.author_id
 WHERE p.group_id=? AND p.visibility='group' AND p.status='published'
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=?))
 ORDER BY p.created_at DESC,p.id DESC LIMIT 50`).bind(user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,params.id,user.id,user.id).all();
 const posts=(rows.results||[]).map((row:any)=>{let sharedMedia:any[]=[];try{sharedMedia=JSON.parse(row.shared_media_json||"[]");}catch{}return {...row,shared_unavailable:!!row.shared_post_id&&!row.shared_id,shared_post:row.shared_id?{id:row.shared_id,author_id:row.shared_author_id,body:row.shared_body,created_at:row.shared_created_at,username:row.shared_username,display_name:row.shared_display_name,avatar_key:row.shared_avatar_key,media:sharedMedia}:null};});
 return json({posts});
};
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to post in this group."},401);
 if(!(await rateLimit(request,env,"create_group_post",12)))return json({error:"You are posting too quickly. Try again later."},429);
 const group=await groupAccess(env,params.id,user.id);if(!group||group.status!=="active"&&group.owner_id!==user.id||(group.privacy==="private"&&group.owner_id!==user.id&&group.owner_blocked))return json({error:"Only approved group members can publish here."},403);
 let body:{text?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const text=(body.text||"").trim();if(!text||text.length>5000)return json({error:"Posts must contain 1–5,000 characters."},400);
 const decision=await moderateUserText(env,text);
 const publish=decision.status==="allowed"||decision.status==="disabled";
 const id=crypto.randomUUID();
 try{
  const inserted=await env.DB.prepare(`
   INSERT INTO posts(id,author_id,body,visibility,group_id,status)
   SELECT ?,?,?,'group',?,? FROM profiles pr
   WHERE pr.user_id=?
    AND NOT EXISTS(SELECT 1 FROM reach_policies rp
     WHERE rp.account_type=pr.account_type AND rp.organic_daily_cap IS NOT NULL
      AND (SELECT COUNT(*) FROM posts p WHERE p.author_id=pr.user_id AND date(p.created_at)=date('now'))>=rp.organic_daily_cap)
  `).bind(id,user.id,text,params.id,publish?"published":"hidden",user.id).run();
  if(!inserted.meta.changes){
   const profile=await env.DB.prepare("SELECT account_type FROM profiles WHERE user_id=?").bind(user.id).first<any>();
   if(!profile)return json({error:"Complete your profile before publishing."},400);
   const policy=await env.DB.prepare("SELECT organic_daily_cap FROM reach_policies WHERE account_type=?").bind(profile.account_type).first<any>();
   if(policy?.organic_daily_cap!==null&&policy?.organic_daily_cap!==undefined)return json({error:"You have reached today's organic posting limit for your account type."},429);
   return json({error:"Your group post could not be published. Please try again."},500);
  }
  await saveModerationEvent(env,{targetType:"post",targetId:id,authorId:user.id,text,decision});
  if(!publish)return json({ok:true,pendingReview:true,message:decision.status==="blocked"?"This group post was held because the safety checker detected potentially harmful content.":"This group post is hidden until a moderator can review it."},202);
  const post=await env.DB.prepare(`SELECT p.id,p.author_id,p.body,p.visibility,p.created_at,p.edited_at,p.sharing_enabled,pr.username,pr.display_name,pr.avatar_key,CASE WHEN au.verified=1 AND (au.verified_until IS NULL OR datetime(au.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN au.verified=1 AND (au.verified_until IS NULL OR datetime(au.verified_until)>CURRENT_TIMESTAMP) THEN au.verified_until ELSE NULL END AS verifiedUntil,0 AS reaction_count,0 AS comment_count,NULL AS my_reaction FROM posts p JOIN profiles pr ON pr.user_id=p.author_id JOIN users au ON au.id=p.author_id WHERE p.id=?`).bind(id).first();
  return json({post},201);
 }catch{return json({error:"Your group post could not be published. Please try again."},500);}
};
