import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to follow a page."},401);
 const page=await env.DB.prepare("SELECT id,status FROM pages WHERE id=?").bind(params.id).first<{id:string;status:string}>();
 if(!page||page.status!=="active")return json({error:"Page not found."},404);
 await env.DB.prepare("INSERT OR IGNORE INTO page_followers(page_id,user_id) VALUES(?,?)").bind(params.id,user.id).run();
 return json({ok:true,following:true});
};
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to unfollow a page."},401);
 await env.DB.prepare("DELETE FROM page_followers WHERE page_id=? AND user_id=?").bind(params.id,user.id).run();
 return json({ok:true,following:false});
};
