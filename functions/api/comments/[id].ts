import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
import { moderateUserText, saveModerationEvent } from "../_shared/moderation";
interface Context extends PagesContext { params:{id:string}; }
type CommentRow={id:string;author_id:string;body:string;status:string;post_id:string;post_author_id:string;visibility:string;group_id:string|null};
async function loadComment(env:PagesContext["env"],id:string){
 return env.DB.prepare(`SELECT c.id,c.author_id,c.body,c.status,c.post_id,p.author_id AS post_author_id,p.visibility,p.group_id
 FROM post_comments c JOIN posts p ON p.id=c.post_id WHERE c.id=?`).bind(id).first<CommentRow>();
}
async function canModerate(env:PagesContext["env"],groupId:string|null,userId:string){
 if(!groupId)return false;
 const row=await env.DB.prepare("SELECT role FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(groupId,userId).first<{role:string}>();
 return !!row&&["admin","moderator"].includes(row.role);
}
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to edit your comment."},401);
 const comment=await loadComment(env,params.id);
 if(!comment||comment.status!=="visible")return json({error:"Comment not found."},404);
 if(comment.author_id!==user.id)return json({error:"Only the comment author can edit it."},403);
 let body:{text?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const text=(body.text||"").trim();if(!text||text.length>2000)return json({error:"Comments must contain 1–2,000 characters."},400);
 const decision=await moderateUserText(env,text);
 const publish=decision.status==="allowed"||decision.status==="disabled";
 await env.DB.prepare("UPDATE post_comments SET body=?,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND author_id=? AND status='visible'").bind(text,publish?"visible":"hidden",params.id,user.id).run();
 await saveModerationEvent(env,{targetType:"comment",targetId:params.id,authorId:user.id,text,decision});
 if(!publish)return json({ok:true,pendingReview:true,message:decision.status==="blocked"?"Your edited comment was held because the safety checker detected potentially harmful content.":"Your edited comment is hidden until a moderator can review it."},202);
 return json({ok:true,body:text});
};
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to delete this comment."},401);
 const comment=await loadComment(env,params.id);
 if(!comment||comment.status!=="visible")return json({error:"Comment not found."},404);
 const permitted=comment.author_id===user.id||comment.post_author_id===user.id||await canModerate(env,comment.group_id,user.id);
 if(!permitted)return json({error:"Only the comment author, post author, or group admin/moderator can delete this comment."},403);
 await env.DB.prepare("UPDATE post_comments SET status='removed',body='This comment was deleted',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='visible'").bind(params.id).run();
 return json({ok:true});
};
