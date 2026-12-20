import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }
const reasons=["Spam","Harassment or bullying","Hate speech","Nudity or sexual content","Violence","Scam or fraud","False information","Something else"];
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to report this post."},401);
 let body:{reason?:string;details?:string};try{body=await request.json();}catch{return json({error:"Choose a report reason."},400);}
 const reason=String(body.reason||"").trim(),details=String(body.details||"").trim().slice(0,1000);
 if(!reasons.includes(reason))return json({error:"Choose a valid report reason."},400);
 if(details.length<5)return json({error:"Please add a little more detail before submitting."},400);
 const post=await env.DB.prepare("SELECT id,author_id,status FROM posts WHERE id=?").bind(params.id).first<{id:string;author_id:string;status:string}>();
 if(!post||post.status!=="published")return json({error:"Post not found."},404);
 if(post.author_id===user.id)return json({error:"You cannot report your own post."},400);
 const duplicate=await env.DB.prepare("SELECT id FROM reports WHERE reporter_id=? AND target_type='post' AND target_id=? AND status='open' LIMIT 1").bind(user.id,params.id).first();
 if(duplicate)return json({ok:true,alreadyReported:true});
 const id=crypto.randomUUID();
 await env.DB.prepare("INSERT INTO reports(id,reporter_id,target_type,target_id,reason,details,status) VALUES(?,?,'post',?,?,?,'open')").bind(id,user.id,params.id,reason,details).run();
 return json({ok:true,reportId:id},201);
};
