import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
const allowed=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','ads','reach') LIMIT 1").bind(id).first());
const numberOrNull=(value:unknown)=>value===null||value===undefined||value===""?null:Number(value);

export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await allowed(env,user.id)))return json({error:"Advertising administration access required."},403);
 const [pricing,reach]=await Promise.all([
  env.DB.prepare("SELECT currency,min_budget_minor,min_duration_days,max_duration_days,cpm_minor,cpc_minor,tax_percentage,platform_fee_percentage,active,updated_at FROM ad_pricing_settings ORDER BY currency").all(),
  env.DB.prepare("SELECT account_type,organic_daily_cap,max_campaign_budget_minor,max_audience,frequency_cap,settings_json,updated_at FROM reach_policies ORDER BY account_type").all()
 ]);
 return json({pricing:pricing.results||[],reachPolicies:reach.results||[]});
};

export const onRequestPut=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await allowed(env,user.id)))return json({error:"Advertising administration access required."},403);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const reason=typeof body.reason==="string"?body.reason.trim().slice(0,500):"";
 if(reason.length<8)return json({error:"An audit reason of at least 8 characters is required."},400);
 if(body.pricing!==undefined){
  const p=body.pricing;if(!p||typeof p!=="object"||Array.isArray(p))return json({error:"Invalid pricing settings."},400);
  const currency=typeof p.currency==="string"?p.currency.trim().toUpperCase():"";
  const minBudget=Number(p.minBudgetMinor),minDays=Number(p.minDurationDays),maxDays=Number(p.maxDurationDays),cpm=Number(p.cpmMinor),cpc=Number(p.cpcMinor),tax=Number(p.taxPercentage),fee=Number(p.platformFeePercentage),active=p.active===true?1:p.active===false?0:-1;
  if(currency!=="USD"||!Number.isSafeInteger(minBudget)||minBudget<=0||!Number.isInteger(minDays)||!Number.isInteger(maxDays)||minDays<1||maxDays>30||minDays>maxDays||!Number.isSafeInteger(cpm)||cpm<0||!Number.isSafeInteger(cpc)||cpc<0||(active===1&&cpm===0&&cpc===0)||!Number.isFinite(tax)||tax<0||tax>100||!Number.isFinite(fee)||fee<0||fee>100||active<0)
   return json({error:"Check currency, minimum budget, 1–30 day duration, CPM/CPC, tax and platform fee."},400);
  const before=await env.DB.prepare("SELECT * FROM ad_pricing_settings WHERE currency=?").bind(currency).first<any>();
  const after={currency,min_budget_minor:minBudget,min_duration_days:minDays,max_duration_days:maxDays,cpm_minor:cpm,cpc_minor:cpc,tax_percentage:tax,platform_fee_percentage:fee,active};
  await env.DB.batch([
   env.DB.prepare(`INSERT INTO ad_pricing_settings(currency,min_budget_minor,min_duration_days,max_duration_days,cpm_minor,cpc_minor,tax_percentage,platform_fee_percentage,active,updated_by,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(currency) DO UPDATE SET min_budget_minor=excluded.min_budget_minor,min_duration_days=excluded.min_duration_days,max_duration_days=excluded.max_duration_days,cpm_minor=excluded.cpm_minor,cpc_minor=excluded.cpc_minor,tax_percentage=excluded.tax_percentage,platform_fee_percentage=excluded.platform_fee_percentage,active=excluded.active,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP`)
    .bind(currency,minBudget,minDays,maxDays,cpm,cpc,tax,fee,active,user.id),
   env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(),user.id,"ad_pricing_updated","currency",currency,before?JSON.stringify(before):null,JSON.stringify(after),reason)
  ]);
 }
 if(body.reachPolicy!==undefined){
  const p=body.reachPolicy;if(!p||typeof p!=="object"||Array.isArray(p))return json({error:"Invalid reach policy."},400);
  const accountType=String(p.accountType||"");
  const organic=numberOrNull(p.organicDailyCap),maxBudget=numberOrNull(p.maxCampaignBudgetMinor),maxAudience=numberOrNull(p.maxAudience),frequency=Number(p.frequencyCap);
  if(!["personal","creator","business"].includes(accountType)||![organic,maxBudget,maxAudience].every(v=>v===null||(Number.isSafeInteger(v)&&v>=0))||!Number.isInteger(frequency)||frequency<1||frequency>100)
   return json({error:"Check account type, optional non-negative caps and frequency cap (1–100)."},400);
  const before=await env.DB.prepare("SELECT * FROM reach_policies WHERE account_type=?").bind(accountType).first<any>();
  const after={account_type:accountType,organic_daily_cap:organic,max_campaign_budget_minor:maxBudget,max_audience:maxAudience,frequency_cap:frequency};
  const id=before?.id||crypto.randomUUID();
  await env.DB.batch([
   env.DB.prepare(`INSERT INTO reach_policies(id,account_type,organic_daily_cap,max_campaign_budget_minor,max_audience,frequency_cap,updated_by,updated_at)
    VALUES(?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(account_type) DO UPDATE SET organic_daily_cap=excluded.organic_daily_cap,max_campaign_budget_minor=excluded.max_campaign_budget_minor,max_audience=excluded.max_audience,frequency_cap=excluded.frequency_cap,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP`)
    .bind(id,accountType,organic,maxBudget,maxAudience,frequency,user.id),
   env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(),user.id,"reach_policy_updated","account_type",accountType,before?JSON.stringify(before):null,JSON.stringify(after),reason)
  ]);
 }
 return json({ok:true});
};
