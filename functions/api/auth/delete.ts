import { cookieHeader, getAuthUser, json, sameOrigin, verifyPassword, type PagesContext } from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in again before deleting your account."},401);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request."},400);}
 if(body.confirm!==true||typeof body.password!=="string"||body.password.length<1||body.password.length>128)return json({error:"Confirm the request and enter your password."},400);
 const row=await env.DB.prepare("SELECT password_hash FROM users WHERE id=?").bind(user.id).first<{password_hash:string}>();
 if(!row||!(await verifyPassword(body.password,row.password_hash)))return json({error:"Your password is incorrect."},403);
 const id=crypto.randomUUID(),scheduled=new Date(Date.now()+7*86400000).toISOString();
 await env.DB.batch([
  env.DB.prepare("INSERT INTO account_deletion_requests(id,user_id,scheduled_for) VALUES(?,?,?)").bind(id,user.id,scheduled),
  env.DB.prepare("UPDATE users SET deactivated_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(user.id),
  env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL").bind(user.id)
 ]);
 return json({ok:true,message:"Your account deletion request is scheduled. Your account is now deactivated and will be deleted after the 7-day grace period unless you contact support to cancel it."},200,{"Set-Cookie":cookieHeader("",0)});
};
