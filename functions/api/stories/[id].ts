import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext { params: { id: string }; }
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to remove this Story."},401);
 if(!(await rateLimit(request,env,"delete_story",30)))return json({error:"Too many Story removal requests. Try again later."},429);
 const row=await env.DB.prepare("SELECT object_key FROM stories WHERE id=? AND owner_id=? AND status='active'").bind(params.id,user.id).first<{object_key:string}>();
 if(!row)return json({error:"Story not found."},404);
 await env.DB.prepare("UPDATE stories SET status='removed' WHERE id=? AND owner_id=? AND status='active'").bind(params.id,user.id).run();
 try{await env.MEDIA.delete(row.object_key);}catch{return json({ok:true,storageCleanupPending:true});}
 return json({ok:true});
};