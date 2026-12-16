import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }
type CommentAccess={id:string;author_id:string;post_author_id:string;visibility:string;group_id:string|null;status:string;post_status:string};
export const onRequestPut=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to react to comments."},401);
 if(!(await rateLimit(request,env,"comment_reaction",60)))return json({error:"You are reacting too quickly."},429);
 const comment=await env.DB.prepare(`SELECT c.id,c.author_id,c.status,p.author_id AS post_author_id,p.visibility,p.group_id,p.status AS post_status
 FROM post_comments c JOIN posts p ON p.id=c.post_id WHERE c.id=?`).bind(params.id).first<CommentAccess>();
 if(!comment||comment.status!=="visible"||comment.post_status!=="published")return json({error:"Comment not found."},404);
 if(comment.author_id!==user.id){
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,comment.author_id,comment.author_id,user.id).first();
  if(blocked)return json({error:"You cannot react to this comment."},403);
 }
 if(comment.post_author_id!==user.id&&comment.visibility!=="public"){
  const allowed=comment.visibility==="friends"
   ?await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(comment.post_author_id,user.id,user.id,comment.post_author_id).first()
   :comment.visibility==="group"&&comment.group_id
    ?await env.DB.prepare(`SELECT 1 AS ok FROM groups g WHERE g.id=? AND g.status='active'
      AND (g.privacy='public' OR g.owner_id=? OR EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id=g.id AND gm.user_id=? AND gm.status='active'))`).bind(comment.group_id,user.id,user.id).first()
    :null;
  if(!allowed)return json({error:"You cannot react to this comment."},403);
 }
 let body:{reaction?:string|null};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const allowed=["like","love","haha","wow","sad","angry"];const reaction=body.reaction;
 if(reaction!==null&&!allowed.includes(reaction||""))return json({error:"Unsupported reaction."},400);
 if(reaction===null)await env.DB.prepare("DELETE FROM comment_reactions WHERE comment_id=? AND user_id=?").bind(params.id,user.id).run();
 else await env.DB.prepare("INSERT INTO comment_reactions(comment_id,user_id,reaction) VALUES(?,?,?) ON CONFLICT(comment_id,user_id) DO UPDATE SET reaction=excluded.reaction,created_at=CURRENT_TIMESTAMP").bind(params.id,user.id,reaction).run();
 const count=await env.DB.prepare(`SELECT COUNT(*) AS count FROM comment_reactions r
 JOIN users u ON u.id=r.user_id AND u.status='active' AND u.deactivated_at IS NULL
 WHERE r.comment_id=? AND NOT EXISTS(SELECT 1 FROM blocks b
  WHERE (b.blocker_id=? AND b.blocked_id=r.user_id) OR (b.blocker_id=r.user_id AND b.blocked_id=?))`).bind(params.id,user.id,user.id).first<{count:number}>();
 return json({reaction:reaction||null,reactionCount:count?.count||0});
};
