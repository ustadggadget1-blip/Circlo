import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";

const validObjective=(v:unknown)=>["reach","traffic","engagement"].includes(String(v));
const cleanText=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
const safeUrl=(value:string)=>{if(!value)return null;try{const u=new URL(value);return u.protocol==="https:"&&u.username===""&&u.password===""?u.toString():null;}catch{return null;}};

export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage ads."},401);
 const [profile,wallet,pricing,campaigns]=await Promise.all([
  env.DB.prepare("SELECT account_type FROM profiles WHERE user_id=?").bind(user.id).first<any>(),
  env.DB.prepare("SELECT currency,balance_minor,frozen FROM wallets WHERE user_id=?").bind(user.id).first<any>(),
  env.DB.prepare("SELECT currency,min_budget_minor,min_duration_days,max_duration_days,cpm_minor,cpc_minor,tax_percentage,platform_fee_percentage FROM ad_pricing_settings WHERE currency='USD' AND active=1").first<any>(),
  env.DB.prepare(`SELECT c.id,c.name,c.objective,c.budget_minor,c.spent_minor,c.reserved_minor,c.refunded_minor,c.platform_fee_minor,c.tax_minor,c.currency,c.duration_days,c.daily_budget_minor,c.estimated_reach,c.targeting_json,c.status,c.rejection_reason,c.submitted_at,c.approved_at,c.created_at,MAX(0,c.budget_minor-c.spent_minor) AS remaining_minor,COALESCE((SELECT COUNT(*) FROM ad_events e WHERE e.ad_id=a.id AND e.event_type='impression' AND e.valid=1),0) AS impressions,COALESCE((SELECT COUNT(*) FROM ad_events e WHERE e.ad_id=a.id AND e.event_type='click' AND e.valid=1),0) AS clicks,a.id AS ad_id,a.title,a.body,a.destination_url,a.call_to_action,a.creative_type,a.status AS ad_status
   FROM ad_campaigns c LEFT JOIN ads a ON a.campaign_id=c.id AND a.owner_id=c.owner_id
   WHERE c.owner_id=? ORDER BY c.created_at DESC LIMIT 50`).bind(user.id).all()
 ]);
 const accountType=profile?.account_type||"personal";
 const reach=await env.DB.prepare("SELECT max_campaign_budget_minor,max_audience,frequency_cap FROM reach_policies WHERE account_type=?").bind(accountType).first<any>();
 return json({wallet:wallet||{currency:"USD",balance_minor:0,frozen:0},pricing:pricing||null,reachPolicy:reach||null,campaigns:campaigns.results||[],accountType});
};

export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to create an ad campaign."},401);
 if(!(await rateLimit(request,env,"create_ad_campaign",8)))return json({error:"Too many campaign attempts. Try again later."},429);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const name=cleanText(body.name,80),title=cleanText(body.title,100),creative=cleanText(body.body,2000),objective=body.objective,audience=String(body.audience||"broad");
 const budget=body.budgetMinor,duration=body.durationDays,cta=cleanText(body.callToAction,24)||"Learn more",destination=cleanText(body.destinationUrl,500),url=safeUrl(destination);
 const placements=Array.isArray(body.placements)?[...new Set(body.placements.filter((x:unknown)=>["home_feed","groups","marketplace"].includes(String(x))).map(String))]:[];
 if(name.length<3||title.length<3||!validObjective(objective)||!["broad","personal","creator","business"].includes(audience)||!Number.isSafeInteger(budget)||budget<=0||!Number.isInteger(duration)||duration<1||duration>30||creative.length<1||placements.length===0|| (destination&&!url))
  return json({error:"Add a campaign name, ad title and text, choose an objective, valid budget and duration, at least one placement, and an HTTPS destination link if used."},400);
 const profile=await env.DB.prepare("SELECT account_type FROM profiles WHERE user_id=?").bind(user.id).first<any>();
 const accountType=profile?.account_type||"personal";
 const policy=await env.DB.prepare("SELECT max_campaign_budget_minor,max_audience,frequency_cap FROM reach_policies WHERE account_type=?").bind(accountType).first<any>();
 if(policy?.max_campaign_budget_minor!==null&&policy?.max_campaign_budget_minor!==undefined&&budget>policy.max_campaign_budget_minor)return json({error:"This campaign exceeds the maximum budget for your account type."},400);
 const id=crypto.randomUUID(),adId=crypto.randomUUID();
 const targeting={country:"NG",audience};
 await env.DB.batch([
  env.DB.prepare("INSERT INTO ad_campaigns(id,owner_id,name,objective,budget_minor,currency,duration_days,targeting_json,placements_json,daily_frequency_cap,status) VALUES(?,?,?,?,?,'USD',?,?,?,?,'draft')")
   .bind(id,user.id,name,objective,budget,duration,JSON.stringify(targeting),JSON.stringify(placements),Math.max(1,Math.min(100,Number(policy?.frequency_cap)||3))),
  env.DB.prepare("INSERT INTO ads(id,campaign_id,owner_id,title,body,destination_url,call_to_action,creative_type,status) VALUES(?,?,?,?,?,?,?,'text','draft')")
   .bind(adId,id,user.id,title,creative,url,cta)
 ]);
 const campaign=await env.DB.prepare("SELECT c.id,c.name,c.objective,c.budget_minor,c.currency,c.duration_days,c.status,a.id AS ad_id,a.title,a.body,a.destination_url,a.call_to_action FROM ad_campaigns c JOIN ads a ON a.campaign_id=c.id WHERE c.id=? AND c.owner_id=?").bind(id,user.id).first();
 return json({campaign},201);
};
