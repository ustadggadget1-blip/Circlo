import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
import { moderateUserText, saveModerationEvent } from "../_shared/moderation";
interface Context extends PagesContext { params:{id:string}; }
export const onRequestPut=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to edit this post."},401);
 const post=await env.DB.prepare("SELECT author_id,visibility,status FROM posts WHERE id=?").bind(params.id).first<{author_id:string;visibility:string;status:string}>();
 if(!post||post.status!=="published")return json({error:"Post not found."},404);
 if(post.author_id!==user.id)return json({error:"Only the author can edit this post."},403);
 if(post.visibility!=="group")return json({error:"This endpoint only edits group posts."},400);
 let body:{text?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const text=(body.text||"").trim();if(!text||text.length>5000)return json({error:"Posts must contain 1–5,000 characters."},400);
 const decision=await moderateUserText(env,text);
 const publish=decision.status==="allowed"||decision.status==="disabled";
 await env.DB.prepare("UPDATE posts SET body=?,status=?,edited_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND author_id=? AND status='published'").bind(text,publish?"published":"hidden",params.id,user.id).run();
 await saveModerationEvent(env,{targetType:"post",targetId:params.id,authorId:user.id,text,decision});
 if(!publish)return json({ok:true,pendingReview:true,message:decision.status==="blocked"?"Your edited post was held because the safety checker detected potentially harmful content.":"Your edited post is hidden until a moderator can review it."},202);
 return json({ok:true,body:text,edited_at:new Date().toISOString()});
};
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to delete this post."},401);
 const post=await env.DB.prepare("SELECT author_id,status,group_id FROM posts WHERE id=?").bind(params.id).first<{author_id:string;status:string;group_id:string|null}>();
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
 return json({ok:true});
};
