import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
const allowed=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','moderation') LIMIT 1").bind(id).first());
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const admin=await getAuthUser(request,env);if(!admin)return json({error:"Sign in required."},401);if(!(await allowed(env,admin.id)))return json({error:"Moderation access required."},403);
 const url=new URL(request.url),status=(url.searchParams.get("status")||"open").toLowerCase();if(!["open","reviewed","dismissed","all"].includes(status))return json({error:"Invalid report status."},400);
 const rows=await env.DB.prepare(`SELECT r.id,r.target_type,r.target_id,r.reason,r.details,r.status,r.created_at,r.reviewed_at,
 reporter.username AS reporter_username,reporter.display_name AS reporter_name,
 target_user.username AS target_username,target_user.display_name AS target_name,
 target_post.body AS target_post_body,target_post.status AS target_post_status,
 target_group.name AS target_group_name,target_listing.title AS target_listing_title
 FROM reports r JOIN profiles reporter ON reporter.user_id=r.reporter_id
 LEFT JOIN profiles target_user ON r.target_type='user' AND target_user.user_id=r.target_id
 LEFT JOIN posts target_post ON r.target_type='post' AND target_post.id=r.target_id
 LEFT JOIN groups target_group ON r.target_type='group' AND target_group.id=r.target_id
 LEFT JOIN marketplace_listings target_listing ON r.target_type IN('listing','marketplace_listing') AND target_listing.id=r.target_id
 WHERE (?='all' OR r.status=?) ORDER BY r.created_at DESC LIMIT 200`).bind(status==="all"?"":status,status==="all"?"":status).all();
 return json({reports:rows.results||[]});
};
export const onRequestPatch=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const admin=await getAuthUser(request,env);if(!admin)return json({error:"Sign in required."},401);if(!(await allowed(env,admin.id)))return json({error:"Moderation access required."},403);
 let b:any;try{b=await request.json();}catch{return json({error:"Invalid request."},400);}
 const id=String(b.id||""),action=String(b.action||""),reason=typeof b.reason==="string"?b.reason.trim().slice(0,500):"";
 if(!id||!["reviewed","dismissed"].includes(action)||reason.length<8)return json({error:"Choose a report, an action and provide an audit reason of at least 8 characters."},400);
 const before=await env.DB.prepare("SELECT id,status,target_type,target_id FROM reports WHERE id=?").bind(id).first<any>();if(!before)return json({error:"Report not found."},404);
 await env.DB.batch([
  env.DB.prepare("UPDATE reports SET status=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?").bind(action,admin.id,id),
  env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"report_"+action,"report",id,JSON.stringify(before),JSON.stringify({status:action,target_type:before.target_type,target_id:before.target_id}),reason)
 ]);
 return json({ok:true,status:action});
};