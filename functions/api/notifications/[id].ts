import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update notifications."},401);
 const item=await env.DB.prepare("SELECT type,payload_json FROM notifications WHERE id=? AND user_id=?").bind(params.id,user.id).first<{type:string;payload_json:string}>();
 if(!item)return json({error:"Notification not found."},404);
 let payload:any={};try{payload=JSON.parse(item.payload_json||"{}");}catch{}
 const result=item.type==="post_shared"&&payload.originalPostId
  ?await env.DB.prepare("UPDATE notifications SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP) WHERE user_id=? AND type='post_shared' AND json_extract(payload_json,'$.originalPostId')=? AND created_at>=datetime('now','-1 day')").bind(user.id,payload.originalPostId).run()
  :await env.DB.prepare("UPDATE notifications SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP) WHERE id=? AND user_id=?").bind(params.id,user.id).run();
 return json({ok:true,updated:result});
};

export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to dismiss notifications."},401);
 const item=await env.DB.prepare("SELECT type,payload_json FROM notifications WHERE id=? AND user_id=?").bind(params.id,user.id).first<{type:string;payload_json:string}>();
 if(!item)return json({ok:true,deleted:false});
 let payload:any={};try{payload=JSON.parse(item.payload_json||"{}");}catch{}
 const result=item.type==="post_shared"&&payload.originalPostId
  ?await env.DB.prepare("DELETE FROM notifications WHERE user_id=? AND type='post_shared' AND json_extract(payload_json,'$.originalPostId')=? AND created_at>=datetime('now','-1 day')").bind(user.id,payload.originalPostId).run()
  :await env.DB.prepare("DELETE FROM notifications WHERE id=? AND user_id=?").bind(params.id,user.id).run();
 return json({ok:true,deleted:!!result.meta?.changes});
};
