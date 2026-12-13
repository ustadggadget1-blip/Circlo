import { getAuthUser, json, sameOrigin, type PagesContext } from "../../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
const canManage=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','ads') LIMIT 1").bind(id).first());
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await canManage(env,user.id)))return json({error:"House ad administration access required."},403);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body)||!["active","paused","draft"].includes(body.status))return json({error:"Choose active, paused or draft."},400);
 const reason=typeof body.reason==="string"?body.reason.trim().slice(0,500):"";\n if(reason.length<8)return json({error:"Provide an audit reason of at least 8 characters."},400);\n const before=await env.DB.prepare("SELECT id,status,title FROM ads WHERE id=? AND is_house_ad=1").bind(params.id).first<any>();
 if(!before)return json({error:"House ad not found."},404);
 const r=await env.DB.batch([
  env.DB.prepare("UPDATE ads SET status=? WHERE id=? AND is_house_ad=1").bind(body.status,params.id),
  env.DB.prepare("UPDATE house_ad_settings SET updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE ad_id=? AND changes()>0").bind(user.id,params.id),
  env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) SELECT ?,?,'house_ad_status_changed','ad',?,?,?,? WHERE changes()>0").bind(crypto.randomUUID(),user.id,params.id,JSON.stringify(before),JSON.stringify({status:body.status}),reason)
 ]);
 if(!r[0]?.meta?.changes)return json({error:"House ad could not be updated."},409);
 return json({ok:true,status:body.status});
};
