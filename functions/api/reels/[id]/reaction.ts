import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params: { id: string }; }
export const onRequestPut=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to react to this Reel."},401);
 if(!(await rateLimit(request,env,"reel_reaction",120)))return json({error:"Too many reaction requests. Try again later."},429);
 const reel=await env.DB.prepare("SELECT r.creator_id,r.audience,p.privacy FROM reels r JOIN profiles p ON p.user_id=r.creator_id WHERE r.id=? AND r.status='published'").bind(params.id).first<{creator_id:string;audience:string;privacy:string}>();
 if(!reel)return json({error:"Reel not found."},404);
 if(reel.creator_id!==user.id){
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,reel.creator_id,reel.creator_id,user.id).first();
  if(blocked)return json({error:"You cannot react to this Reel."},403);
  let allowed=reel.audience==="public"&&reel.privacy==="public";
  if(reel.audience==="friends")allowed=!!(await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(reel.creator_id,user.id,user.id,reel.creator_id).first());
  if(!allowed)return json({error:"You cannot react to this Reel."},403);
 }
 let body:{reaction?:string|null};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const reaction=body.reaction;
 if(reaction!==null&&reaction!=="like"&&reaction!=="love")return json({error:"Choose like, love or null to remove your reaction."},400);
 if(reaction===null)await env.DB.prepare("DELETE FROM reel_reactions WHERE reel_id=? AND user_id=?").bind(params.id,user.id).run();
 else await env.DB.prepare("INSERT INTO reel_reactions(reel_id,user_id,reaction) VALUES(?,?,?) ON CONFLICT(reel_id,user_id) DO UPDATE SET reaction=excluded.reaction,created_at=CURRENT_TIMESTAMP").bind(params.id,user.id,reaction).run();
 const counts=await env.DB.prepare("SELECT COUNT(*) AS total FROM reel_reactions x WHERE x.reel_id=? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=x.user_id) OR (b.blocker_id=x.user_id AND b.blocked_id=?))").bind(params.id,reel.creator_id,reel.creator_id).first<{total:number}>();
 return json({ok:true,reaction:reaction||null,reactionCount:counts?.total||0});
};