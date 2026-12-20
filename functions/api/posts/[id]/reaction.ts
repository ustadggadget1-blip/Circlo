import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params: { id: string }; }
const allowed=["like","love","care","haha","wow","sad","angry"];
export const onRequestPut=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request)) return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env); if(!user) return json({error:"Sign in to react."},401);
 if(!(await rateLimit(request,env,"post_reaction",60)))return json({error:"You are reacting too quickly."},429);
 const post=await env.DB.prepare("SELECT author_id,visibility,status,group_id FROM posts WHERE id=?").bind(params.id).first<{author_id:string;visibility:string;status:string;group_id:string|null}>();
 if(!post||post.status!=="published") return json({error:"Post not found."},404);
 if(post.author_id!==user.id){
  const blocked=await env.DB.prepare("SELECT 1 AS blocked FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1").bind(user.id,post.author_id,post.author_id,user.id).first();
  if(blocked)return json({error:"You cannot react to this post."},403);
 }
 if(post.author_id!==user.id&&post.visibility!=="public"){
  let allowedAccess=post.visibility==="friends"?!!(await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,user.id,user.id,post.author_id).first()):false;
  if(post.visibility==="group"&&post.group_id){const group=await env.DB.prepare("SELECT privacy FROM groups WHERE id=? AND status='active'").bind(post.group_id).first<{privacy:string}>();allowedAccess=group?.privacy==="public"||!!(await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(post.group_id,user.id).first());}
  if(!allowedAccess)return json({error:"You cannot react to this post."},403);
 }
 if(post.visibility==="friends"&&post.author_id!==user.id){
  const f=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,user.id,user.id,post.author_id).first();
  if(!f) return json({error:"You cannot react to this post."},403);
 }
 let body:{reaction?:string|null}; try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const reaction=body.reaction;
 if(reaction!==null&&!allowed.includes(reaction||"")) return json({error:"Unsupported reaction."},400);
 if(reaction===null) await env.DB.prepare("DELETE FROM post_reactions WHERE post_id=? AND user_id=?").bind(params.id,user.id).run();
 else await env.DB.prepare("INSERT INTO post_reactions(post_id,user_id,reaction) VALUES(?,?,?) ON CONFLICT(post_id,user_id) DO UPDATE SET reaction=excluded.reaction,created_at=CURRENT_TIMESTAMP").bind(params.id,user.id,reaction).run();
 const count=await env.DB.prepare(`SELECT COUNT(*) AS total FROM post_reactions r
 JOIN users u ON u.id=r.user_id AND u.status='active' AND u.deactivated_at IS NULL
 WHERE r.post_id=? AND NOT EXISTS(SELECT 1 FROM blocks b
  WHERE (b.blocker_id=? AND b.blocked_id=r.user_id) OR (b.blocker_id=r.user_id AND b.blocked_id=?))`).bind(params.id,user.id,user.id).first<{total:number}>();
 if(reaction&&post.author_id!==user.id){
  const authorPref=await env.DB.prepare("SELECT notifications_enabled FROM post_user_preferences WHERE user_id=? AND post_id=?").bind(post.author_id,params.id).first<{notifications_enabled:number}>();
  if(!authorPref||authorPref.notifications_enabled){
   const payload=JSON.stringify({reaction,postId:params.id});
   const updated=await env.DB.prepare("UPDATE notifications SET actor_id=?,type='post_reaction',entity_type='post',entity_id=?,payload_json=?,read_at=NULL,created_at=CURRENT_TIMESTAMP WHERE user_id=? AND actor_id=? AND type='post_reaction' AND entity_type='post' AND entity_id=?").bind(user.id,params.id,payload,post.author_id,user.id,params.id).run();
   if(!(updated.meta?.changes||0))await env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'post_reaction','post',?,?)").bind(crypto.randomUUID(),post.author_id,user.id,params.id,payload).run();
  }
 }
 if(reaction){
  const watchers=await env.DB.prepare("SELECT pref.user_id FROM post_user_preferences pref JOIN users u ON u.id=pref.user_id AND u.status='active' AND u.deactivated_at IS NULL WHERE pref.post_id=? AND pref.notifications_enabled=1 AND pref.user_id<>? AND pref.user_id<>? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=pref.user_id AND b.blocked_id=?) OR (b.blocker_id=? AND b.blocked_id=pref.user_id))").bind(params.id,user.id,post.author_id,user.id,user.id).all<{user_id:string}>();
  const payload=JSON.stringify({reaction,postId:params.id});
  if(watchers.results?.length)await env.DB.batch(watchers.results.map(w=>env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'post_reaction','post',?,?)").bind(crypto.randomUUID(),w.user_id,user.id,params.id,payload)));
 }
 return json({ok:true,reaction:reaction||null,reactionCount:count?.total||0});
};
