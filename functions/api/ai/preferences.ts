import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 const row=await env.DB.prepare("SELECT saveHistory FROM ai_user_preferences WHERE userId=?").bind(user.id).first<any>();
 return json({saveHistory:row?!!row.saveHistory:true});
};
export const onRequestPut=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 let body:any;try{body=await request.json()}catch{return json({error:"Invalid request."},400)}
 if(typeof body.saveHistory!=="boolean")return json({error:"Choose whether Circlo AI should save your chats."},400);
 await env.DB.prepare("INSERT INTO ai_user_preferences(userId,saveHistory,updatedAt) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(userId) DO UPDATE SET saveHistory=excluded.saveHistory,updatedAt=CURRENT_TIMESTAMP").bind(user.id,body.saveHistory?1:0).run();
 return json({ok:true,saveHistory:body.saveHistory});
};
