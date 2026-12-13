import { getAuthUser, getCookieToken, hashPassword, json, rateLimit, sameOrigin, sha256, verifyPassword, type PagesContext } from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to change your password."},401);
 if(!(await rateLimit(request,env,"change_password",5)))return json({error:"Too many password changes. Try again later."},429);
 let body:{currentPassword?:string;newPassword?:string};try{body=await request.json();}catch{return json({error:"Enter your current and new passwords."},400);}
 const currentPassword=body.currentPassword||"",newPassword=body.newPassword||"";
 if(newPassword.length<8||newPassword.length>128)return json({error:"Your new password must be 8–128 characters."},400);
 const row=await env.DB.prepare("SELECT password_hash FROM users WHERE id=?").bind(user.id).first<{password_hash:string}>();
 if(!row||!(await verifyPassword(currentPassword,row.password_hash)))return json({error:"Your current password is incorrect."},403);
 const token=getCookieToken(request);if(!token)return json({error:"Your session has expired. Sign in again."},401);
 const tokenHash=await sha256(token);
 await env.DB.prepare("UPDATE users SET password_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(await hashPassword(newPassword),user.id).run();
 await env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND token_hash<>? AND revoked_at IS NULL").bind(user.id,tokenHash).run();
 return json({ok:true,message:"Your password was changed. Other signed-in sessions were signed out."});
};
