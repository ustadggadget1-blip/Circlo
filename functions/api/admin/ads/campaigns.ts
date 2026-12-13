import { getAuthUser, json, type PagesContext } from "../../_shared/auth";
const canReview=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','ads') LIMIT 1").bind(id).first());
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await canReview(env,user.id)))return json({error:"Advertising review access required."},403);
 const rows=await env.DB.prepare(`SELECT c.id,c.owner_id,c.name,c.objective,c.budget_minor,c.reserved_minor,c.platform_fee_minor,c.tax_minor,c.currency,c.duration_days,c.estimated_reach,c.targeting_json,c.status,c.submitted_at,
 a.id AS ad_id,a.title,a.body,a.destination_url,a.call_to_action,p.username,p.display_name
 FROM ad_campaigns c JOIN ads a ON a.campaign_id=c.id JOIN profiles p ON p.user_id=c.owner_id
 WHERE c.status='in_review' ORDER BY c.submitted_at ASC LIMIT 100`).all();
 return json({campaigns:rows.results||[]});
};
