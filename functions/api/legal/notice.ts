import { getAuthUser, json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 const current=await env.DB.prepare("SELECT version FROM policy_versions WHERE document_key='terms' ORDER BY version DESC LIMIT 1").first<{version:number}>();
 if(!current)return json({notice:null});
 const accepted=await env.DB.prepare("SELECT 1 AS accepted FROM policy_acceptances WHERE user_id=? AND document_key='terms' AND version=?").bind(user.id,current.version).first();
 return json({notice:accepted?null:{document:"terms",version:current.version,title:"We updated our Terms"}});
};
