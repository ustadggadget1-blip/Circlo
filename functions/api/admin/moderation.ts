import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
const permitted=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','moderation') LIMIT 1").bind(id).first());
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const admin=await getAuthUser(request,env);if(!admin)return json({error:"Sign in required."},401);if(!(await permitted(env,admin.id)))return json({error:"Moderation access required."},403);
 const status=(new URL(request.url).searchParams.get("status")||"review").toLowerCase();if(!["review","blocked","allowed","all"].includes(status))return json({error:"Invalid moderation status."},400);
 const rows=await env.DB.prepare(`SELECT m.id,m.target_type,m.target_id,m.author_id,m.status,m.categories_json,m.model_name,m.content_hash,m.error_code,m.created_at,m.reviewed_at,m.review_reason,
 p.body AS post_body,c.body AS comment_body,pr.username,pr.display_name
 FROM content_moderation_events m
 LEFT JOIN posts p ON m.target_type='post' AND p.id=m.target_id
 LEFT JOIN post_comments c ON m.target_type='comment' AND c.id=m.target_id
 LEFT JOIN profiles pr ON pr.user_id=m.author_id
 WHERE (?='all' OR m.status=?) ORDER BY m.created_at DESC LIMIT 200`).bind(status,status).all();
 const settings=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='ai_content_moderation_enabled'").first<{setting_value:string}>();
 return json({items:rows.results||[],enabled:settings?.setting_value==="1",aiAvailable:!!env.AI});
};
export const onRequestPatch=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const admin=await getAuthUser(request,env);if(!admin)return json({error:"Sign in required."},401);if(!(await permitted(env,admin.id)))return json({error:"Moderation access required."},403);
 let b:any;try{b=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const id=String(b.id||""),action=String(b.action||""),reason=typeof b.reason==="string"?b.reason.trim().slice(0,500):"";
 if(!id||!["publish","remove","dismiss"].includes(action)||reason.length<8)return json({error:"Choose an item, action and audit reason of at least 8 characters."},400);
 const item=await env.DB.prepare("SELECT * FROM content_moderation_events WHERE id=?").bind(id).first<any>();if(!item)return json({error:"Moderation item not found."},404);
 const before={status:item.status,target_type:item.target_type,target_id:item.target_id};
 if(item.target_type==="post"){
  const next=action==="publish"?"published":action==="remove"?"removed":null;
  if(next)await env.DB.prepare("UPDATE posts SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(next,item.target_id).run();
 }else{
  const next=action==="publish"?"visible":action==="remove"?"removed":null;
  if(next)await env.DB.prepare("UPDATE post_comments SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(next,item.target_id).run();
 }
 const nextStatus=action==="publish"?"allowed":action==="remove"?"blocked":"review";
 await env.DB.batch([
  env.DB.prepare("UPDATE content_moderation_events SET status=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_reason=? WHERE id=?").bind(nextStatus,admin.id,reason,id),
  env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"content_moderation_"+action,item.target_type,item.target_id,JSON.stringify(before),JSON.stringify({status:nextStatus}),reason)
 ]);
 return json({ok:true,status:nextStatus});
};
