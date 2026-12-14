import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view this story."},401);
 const story=await env.DB.prepare("SELECT id,author_id,audience FROM stories WHERE id=? AND status='published' AND expires_at>CURRENT_TIMESTAMP").bind(params.id).first<{id:string;author_id:string;audience:string}>();
 if(!story)return json({error:"Story not found."},404);
 if(story.author_id!==user.id){
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,story.author_id,story.author_id,user.id).first();
  if(blocked)return json({error:"Story not found."},404);
  if(story.audience==="friends"){
   const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(story.author_id,user.id,user.id,story.author_id).first();
   if(!friend)return json({error:"Story not found."},404);
  }
  await env.DB.prepare("INSERT OR IGNORE INTO story_views(story_id,viewer_id) VALUES(?,?)").bind(story.id,user.id).run();
 }
 const count=await env.DB.prepare("SELECT COUNT(*) AS count FROM story_views WHERE story_id=?").bind(story.id).first<{count:number}>();
 return json({seen:true,viewCount:count?.count||0});
};

export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);
 if(!user)return json({error:"Sign in to view story viewers."},401);
 if(!(await rateLimit(request,env,"story_viewers",60)))return json({error:"You are loading viewers too quickly."},429);
 const story=await env.DB.prepare("SELECT id,author_id FROM stories WHERE id=? AND status='published'").bind(params.id).first<{id:string;author_id:string}>();
 if(!story)return json({error:"Story not found."},404);
 if(story.author_id!==user.id)return json({error:"Only the story owner can view its viewers."},403);
 const rows=await env.DB.prepare(`SELECT u.id,p.username,p.display_name,p.avatar_key,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 sv.seen_at,
 CASE WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=? AND f.addressee_id=u.id) OR (f.requester_id=u.id AND f.addressee_id=?))) THEN 'friend'
 WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='pending' AND f.requester_id=? AND f.addressee_id=u.id) THEN 'requested'
 ELSE 'none' END AS relationship
 FROM story_views sv JOIN users u ON u.id=sv.viewer_id JOIN profiles p ON p.user_id=u.id
 WHERE sv.story_id=? AND u.status='active' AND u.deactivated_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
 ORDER BY sv.seen_at DESC LIMIT 200`).bind(user.id,user.id,user.id,story.id,user.id,user.id).all();
 return json({viewers:rows.results||[]});
};
