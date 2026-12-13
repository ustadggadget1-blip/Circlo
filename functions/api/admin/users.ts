import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
const allowed=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','users') LIMIT 1").bind(id).first());
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const admin=await getAuthUser(request,env);if(!admin)return json({error:"Sign in required."},401);if(!(await allowed(env,admin.id)))return json({error:"User administration access required."},403);
 const url=new URL(request.url),q=(url.searchParams.get("q")||"").trim().slice(0,80),status=(url.searchParams.get("status")||"all").toLowerCase();
 const valid=["all","active","suspended","pending","deleted"];if(!valid.includes(status))return json({error:"Invalid status filter."},400);
 const rows=await env.DB.prepare(`SELECT u.id,u.email,u.phone,u.status,u.created_at,u.email_verified_at,p.username,p.display_name,p.account_type,p.verified,p.verification_badge,p.verification_badge_color
 FROM users u LEFT JOIN profiles p ON p.user_id=u.id
 WHERE (?='' OR u.status=?) AND (?='' OR lower(coalesce(u.email,'')) LIKE '%'||lower(?)||'%' OR lower(coalesce(p.username,'')) LIKE '%'||lower(?)||'%' OR lower(coalesce(p.display_name,'')) LIKE '%'||lower(?)||'%')
 ORDER BY u.created_at DESC LIMIT 100`).bind(status==="all"?"":status,status==="all"?"":status,q,q,q,q).all();
 return json({users:rows.results||[]});
};
export const onRequestPatch=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const admin=await getAuthUser(request,env);if(!admin)return json({error:"Sign in required."},401);if(!(await allowed(env,admin.id)))return json({error:"User administration access required."},403);
 let b:any;try{b=await request.json();}catch{return json({error:"Invalid request."},400);}
 const id=String(b.id||""),action=String(b.action||""),reason=typeof b.reason==="string"?b.reason.trim().slice(0,500):"";
 if(!id||reason.length<8)return json({error:"Choose a user and provide an audit reason of at least 8 characters."},400);
 if(action==="set_verification"){
  const badge=String(b.verificationBadge||"none"),color=String(b.badgeColor||"").trim();
  if(!["none","normal","paid"].includes(badge)||!/^#[0-9a-fA-F]{6}$/.test(color))return json({error:"Choose a valid badge type and six-digit hex colour."},400);
  const before=await env.DB.prepare("SELECT verification_badge,verification_badge_color FROM profiles WHERE user_id=?").bind(id).first<{verification_badge:string;verification_badge_color:string}>();
  if(!before)return json({error:"User profile not found."},404);
  const target=await env.DB.prepare("SELECT status FROM users WHERE id=?").bind(id).first<{status:string}>();
  if(!target||target.status==="deleted"||target.status==="pending")return json({error:"This account is not eligible for verification."},409);
  await env.DB.batch([
   env.DB.prepare("UPDATE profiles SET verification_badge=?,verification_badge_color=?,verification_expires_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(badge,color,id),
   env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"user_verification_updated","user",id,JSON.stringify(before),JSON.stringify({verification_badge:badge,verification_badge_color:color}),reason),
   env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,metadata_json) VALUES(?,?,?,?)").bind(crypto.randomUUID(),id,"admin_verification_updated",JSON.stringify({admin_id:admin.id,badge,color,reason}))
  ]);
  return json({ok:true,verification_badge:badge,verification_badge_color:color});
 }
 if(!["suspend","restore"].includes(action))return json({error:"Invalid user action."},400);
 if(id===admin.id)return json({error:"You cannot suspend your own administrator account."},400);
 const target=await env.DB.prepare("SELECT id,status FROM users WHERE id=?").bind(id).first<{id:string;status:string}>();if(!target)return json({error:"User not found."},404);
 const role=await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? LIMIT 1").bind(id).first();if(role)return json({error:"Administrator accounts cannot be suspended from this screen."},403);
 const next=action==="suspend"?"suspended":"active";if(target.status==="deleted"||target.status==="pending")return json({error:"This account cannot be changed with this action."},409);
 await env.DB.batch([
  env.DB.prepare("UPDATE users SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(next,id),
  ...(action==="suspend"?[env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL").bind(id)]:[]),
  env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"user_"+action,"user",id,JSON.stringify({status:target.status}),JSON.stringify({status:next}),reason),
  env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,metadata_json) VALUES(?,?,?,?)").bind(crypto.randomUUID(),id,"admin_"+action,JSON.stringify({admin_id:admin.id,reason}))
 ]);
 return json({ok:true,status:next});
};