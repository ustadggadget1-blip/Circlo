import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params: { id: string }; }
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view this Reel."},401);
 if(!(await rateLimit(request,env,"reel_view",240)))return json({error:"Too many view requests. Try again later."},429);
 const reel=await env.DB.prepare(`SELECT r.creator_id,r.audience,p.privacy FROM reels r JOIN profiles p ON p.user_id=r.creator_id WHERE r.id=? AND r.status='published'`).bind(params.id).first<{creator_id:string;audience:string;privacy:string}>();
 if(!reel)return json({error:"Reel not found."},404);
 if(reel.creator_id!==user.id){
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,reel.creator_id,reel.creator_id,user.id).first();
  if(blocked)return json({error:"Reel not found."},404);
  let allowed=reel.audience==="public"&&reel.privacy==="public";
  if(reel.audience==="friends")allowed=!!(await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(reel.creator_id,user.id,user.id,reel.creator_id).first());
  if(!allowed)return json({error:"Reel not found."},404);
 }
 await env.DB.prepare("INSERT INTO reel_views(reel_id,viewer_id) VALUES(?,?) ON CONFLICT(reel_id,viewer_id) DO UPDATE SET viewed_at=CURRENT_TIMESTAMP").bind(params.id,user.id).run();
 const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM reel_views v WHERE v.reel_id=? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=v.viewer_id) OR (b.blocker_id=v.viewer_id AND b.blocked_id=?))").bind(params.id,reel.creator_id,reel.creator_id).first<{total:number}>();
 return json({ok:true,viewCount:count?.total||0});
};