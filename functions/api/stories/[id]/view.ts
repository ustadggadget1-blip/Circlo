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
