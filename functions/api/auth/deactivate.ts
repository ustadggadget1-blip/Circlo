import { cookieHeader, getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 await env.DB.prepare("UPDATE users SET deactivated_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(user.id).run();
 await env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL").bind(user.id).run();
 return json({ok:true,message:"Your account is deactivated. Contact support if you want to reactivate it."},200,{"Set-Cookie":cookieHeader("",0)});
};
