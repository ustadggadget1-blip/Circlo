import {getAuthUser,json,sameOrigin,type PagesContext} from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to estimate this campaign."},401);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid estimate request."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid estimate request."},400);
 const budget=Number(body.budgetMinor),duration=Number(body.durationDays),audience=String(body.audience||"broad");
 if(!Number.isSafeInteger(budget)||budget<=0||!Number.isInteger(duration)||duration<1||duration>30||!["broad","personal","creator","business"].includes(audience))return json({error:"Enter a valid budget, duration and audience."},400);
 const [pricing,profile]=await Promise.all([
  env.DB.prepare("SELECT min_budget_minor,min_duration_days,max_duration_days,cpm_minor,cpc_minor,tax_percentage,platform_fee_percentage FROM ad_pricing_settings WHERE currency='USD' AND active=1").first<any>(),
  env.DB.prepare("SELECT account_type FROM profiles WHERE user_id=?").bind(user.id).first<any>()
 ]);
 if(!pricing)return json({error:"Advertising is not open yet. USD pricing has not been configured."},409);
 if(budget<Number(pricing.min_budget_minor)||duration<Number(pricing.min_duration_days)||duration>Number(pricing.max_duration_days))return json({error:"This budget or duration is outside the current advertising limits."},400);
 const policy=await env.DB.prepare("SELECT max_campaign_budget_minor,max_audience,frequency_cap FROM reach_policies WHERE account_type=?").bind(profile?.account_type||"personal").first<any>();
 if(!policy)return json({error:"Advertising reach rules are not configured for your account type."},409);
 if(policy.max_campaign_budget_minor!==null&&policy.max_campaign_budget_minor!==undefined&&budget>Number(policy.max_campaign_budget_minor))return json({error:"This budget exceeds the maximum allowed for your account type."},400);
 const platformFeeMinor=Math.round(budget*Number(pricing.platform_fee_percentage)/100);
 const taxMinor=Math.round(budget*Number(pricing.tax_percentage)/100);
 const estimatedImpressions=Number(pricing.cpm_minor)>0?Math.floor(budget*1000/Number(pricing.cpm_minor)):0;
 if(policy.max_audience!==null&&policy.max_audience!==undefined&&estimatedImpressions>Number(policy.max_audience))return json({error:"The estimated impressions exceed the current campaign limit for your account type."},400);
 return json({currency:"USD",budgetMinor:budget,platformFeeMinor,taxMinor,totalReservationMinor:budget+platformFeeMinor+taxMinor,estimatedImpressions,frequencyCap:Number(policy.frequency_cap)||3,estimateOnly:true});
};
