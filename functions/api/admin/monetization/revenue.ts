import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";

const canManage=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','revenue') LIMIT 1").bind(id).first());
const revenueTypes=["gifts_tips","creator_subscriptions","paid_groups","pay_to_view","boosts_promotions","coin_sales","verification","memberships","subscriptions"];

export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await canManage(env,user.id)))return json({error:"Revenue administration access required."},403);
 const [settings,earnings]=await Promise.all([
  env.DB.prepare("SELECT revenue_type,platform_percentage,active,updated_at FROM platform_revenue_settings WHERE revenue_type IN('gifts_tips','creator_subscriptions','paid_groups','pay_to_view','boosts_promotions','coin_sales','verification','memberships','subscriptions') ORDER BY revenue_type").all(),
  env.DB.prepare(`SELECT currency,COUNT(*) AS transactions,COALESCE(SUM(gross_minor),0) AS gross_minor,
   COALESCE(SUM(platform_cut_minor),0) AS platform_cut_minor,COALESCE(SUM(creator_share_minor),0) AS creator_share_minor,
   COALESCE(SUM(gateway_fee_minor),0) AS gateway_fee_minor
   FROM platform_revenue_entries WHERE revenue_type IN('gifts_tips','creator_subscriptions','paid_groups','pay_to_view','boosts_promotions','coin_sales','verification','ad_campaign_fee','payout_fee') GROUP BY currency ORDER BY currency`).all()
 ]);
 return json({settings:settings.results||[],earnings:earnings.results||[]});
};

export const onRequestPut=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await canManage(env,user.id)))return json({error:"Revenue administration access required."},403);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const type=typeof body.revenueType==="string"?body.revenueType:"";
 const percentage=body.platformPercentage;
 const active=body.active===undefined?1:(body.active===true?1:body.active===false?0:-1);
 const reason=typeof body.reason==="string"?body.reason.trim().slice(0,500):"";
 if(!revenueTypes.includes(type)||typeof percentage!=="number"||!Number.isFinite(percentage)||percentage<0||percentage>100||!Number.isInteger(active)||active<0||active>1||reason.length<8)
  return json({error:"Provide a valid revenue category, percentage from 0 to 100, active state and an audit reason of at least 8 characters."},400);
 const before=await env.DB.prepare("SELECT revenue_type,platform_percentage,active FROM platform_revenue_settings WHERE revenue_type=?").bind(type).first<any>();
 if(!before)return json({error:"Revenue category not found."},404);
 const after={revenue_type:type,platform_percentage:percentage,active};
 await env.DB.batch([
  env.DB.prepare("UPDATE platform_revenue_settings SET platform_percentage=?,active=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE revenue_type=?").bind(percentage,active,user.id,type),
  env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)")
   .bind(crypto.randomUUID(),user.id,"revenue_setting_updated","revenue_type",type,JSON.stringify(before),JSON.stringify(after),reason)
 ]);
 return json({ok:true,setting:after});
};
