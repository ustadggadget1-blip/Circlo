import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view blocked people."},401);
 const rows=await env.DB.prepare("SELECT b.blocked_id AS user_id,p.username,p.display_name,p.avatar_key,b.created_at FROM blocks b JOIN profiles p ON p.user_id=b.blocked_id WHERE b.blocker_id=? ORDER BY b.created_at DESC").bind(user.id).all();
 return json({blocked:rows.results||[]});
};
export const onRequestDelete=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage blocked people."},401);
 let body:{userId?:string};try{body=await request.json();}catch{return json({error:"Choose a person to unblock."},400);}
 if(!body.userId||typeof body.userId!=="string"||body.userId.length>100)return json({error:"Choose a valid person."},400);
 await env.DB.prepare("DELETE FROM blocks WHERE blocker_id=? AND blocked_id=?").bind(user.id,body.userId).run();
 return json({ok:true});
};
