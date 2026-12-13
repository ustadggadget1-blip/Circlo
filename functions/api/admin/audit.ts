import { getAuthUser, json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const admin=await getAuthUser(request,env);if(!admin)return json({error:"Sign in required."},401);
 const allowed=await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area='owner' LIMIT 1").bind(admin.id).first();if(!allowed)return json({error:"Owner access required."},403);
 const url=new URL(request.url),action=(url.searchParams.get("action")||"").trim().slice(0,80);
 const rows=await env.DB.prepare(`SELECT a.id,a.action,a.target_type,a.target_id,a.before_json,a.after_json,a.reason,a.created_at,p.username AS admin_username,p.display_name AS admin_name
 FROM admin_audit_log a LEFT JOIN profiles p ON p.user_id=a.admin_id
 WHERE (?='' OR a.action=?) ORDER BY a.created_at DESC LIMIT 250`).bind(action,action).all();
 return json({entries:rows.results||[]});
};