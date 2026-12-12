import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params: { id: string }; }
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view this Story."},401);
 if(!(await rateLimit(request,env,"story_view",180)))return json({error:"Too many view requests. Try again later."},429);
 const story=await env.DB.prepare(`SELECT s.owner_id,s.audience,p.privacy,s.expires_at FROM stories s JOIN profiles p ON p.user_id=s.owner_id WHERE s.id=? AND s.status='active' AND datetime(s.expires_at)>CURRENT_TIMESTAMP`).bind(params.id).first<{owner_id:string;audience:string;privacy:string;expires_at:string}>();
 if(!story)return json({error:"Story not found."},404);
 if(story.owner_id!==user.id){
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,story.owner_id,story.owner_id,user.id).first();
  if(blocked)return json({error:"Story not found."},404);
  let allowed=story.audience==="public"&&story.privacy==="public";
  if(story.audience==="friends")allowed=!!(await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(story.owner_id,user.id,user.id,story.owner_id).first());
  if(!allowed)return json({error:"Story not found."},404);
 }
 await env.DB.prepare("INSERT INTO story_views(story_id,viewer_id) VALUES(?,?) ON CONFLICT(story_id,viewer_id) DO UPDATE SET viewed_at=CURRENT_TIMESTAMP").bind(params.id,user.id).run();
 const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM story_views v WHERE v.story_id=? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=v.viewer_id) OR (b.blocker_id=v.viewer_id AND b.blocked_id=?))").bind(params.id,story.owner_id,story.owner_id).first<{total:number}>();
 return json({ok:true,viewCount:count?.total||0});
};