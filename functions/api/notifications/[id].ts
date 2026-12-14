import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update notifications."},401);
 const result=await env.DB.prepare("UPDATE notifications SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP) WHERE id=? AND user_id=?").bind(params.id,user.id).run();
 return json({ok:true,updated:result});
};

export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to dismiss notifications."},401);
 const result=await env.DB.prepare("DELETE FROM notifications WHERE id=? AND user_id=?").bind(params.id,user.id).run();
 return json({ok:true,deleted:!!result.meta?.changes});
};
