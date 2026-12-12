import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";

const placements=["home_feed","groups","marketplace"];
type Context=PagesContext;

export const onRequestGet=async({request,env}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);
 if(!user)return json({error:"Sign in to view sponsored content."},401);
 const url=new URL(request.url);
 const placement=url.searchParams.get("placement")||"home_feed";
 if(!placements.includes(placement))return json({error:"Invalid ad placement."},400);
 const rows=await env.DB.prepare(`
  SELECT a.id,a.title,a.body,a.media_key,a.destination_url,a.call_to_action,
   s.frequency_cap,s.daily_cap
  FROM ads a JOIN house_ad_settings s ON s.ad_id=a.id
  WHERE a.is_house_ad=1 AND a.status='active'
   AND instr(s.placements_json,'"'||?||'"')>0
   AND (s.start_at IS NULL OR datetime(s.start_at)<=datetime('now'))
   AND (s.end_at IS NULL OR datetime(s.end_at)>datetime('now'))
   AND (s.daily_cap IS NULL OR
    COALESCE((SELECT SUM(d.impressions) FROM ad_delivery_daily d
      WHERE d.ad_id=a.id AND d.delivery_date=date('now')),0)<s.daily_cap)
   AND COALESCE((SELECT d.impressions FROM ad_delivery_daily d
      WHERE d.ad_id=a.id AND d.user_id=? AND d.delivery_date=date('now')),0)<s.frequency_cap
   AND NOT EXISTS(SELECT 1 FROM ad_dismissals x WHERE x.ad_id=a.id AND x.user_id=?)
  ORDER BY a.created_at DESC LIMIT 3
 `).bind(placement,user.id,user.id).all();
 return json({ads:rows.results||[],placement});
};

export const onRequestPost=async({request,env}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);
 if(!user)return json({error:"Sign in to track sponsored content."},401);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const adId=typeof body.adId==="string"?body.adId.slice(0,80):"";
 const placement=typeof body.placement==="string"?body.placement:"";
 const eventType=typeof body.eventType==="string"?body.eventType:"";
 const requestKey=typeof body.requestKey==="string"?body.requestKey:"";
 const visiblePercent=Number(body.visiblePercent),visibleMs=Number(body.visibleMs);
 if(!adId||!placements.includes(placement)||!["impression","click"].includes(eventType)||!/^[a-f0-9-]{20,80}$/i.test(requestKey))
  return json({error:"Invalid ad event."},400);
 if(eventType==="impression"&&(!Number.isFinite(visiblePercent)||visiblePercent<50||visiblePercent>100||!Number.isFinite(visibleMs)||visibleMs<1000||visibleMs>60000))
  return json({error:"An impression must be at least 50% visible for one second."},400);
 const ad=await env.DB.prepare(`
  SELECT a.id,s.frequency_cap,s.daily_cap
  FROM ads a JOIN house_ad_settings s ON s.ad_id=a.id
  WHERE a.id=? AND a.is_house_ad=1 AND a.status='active'
   AND instr(s.placements_json,'"'||?||'"')>0
   AND (s.start_at IS NULL OR datetime(s.start_at)<=datetime('now'))
   AND (s.end_at IS NULL OR datetime(s.end_at)>datetime('now'))
 `).bind(adId,placement).first<any>();
 if(!ad)return json({error:"This sponsored item is no longer available."},404);
 if(eventType==="click"){
  const result=await env.DB.prepare(`
   INSERT OR IGNORE INTO ad_events(id,ad_id,user_id,event_type,valid,request_key,placement)
   SELECT ?,?,?,'click',1,?,?
   WHERE EXISTS(SELECT 1 FROM ad_events WHERE ad_id=? AND user_id=? AND event_type='impression' AND valid=1)
    AND NOT EXISTS(SELECT 1 FROM ad_events WHERE user_id=? AND request_key=?)
  `).bind(crypto.randomUUID(),adId,user.id,requestKey,placement,adId,user.id,user.id,requestKey).run();
  return json({ok:true,recorded:!!result.meta?.changes});
 }
 const result=await env.DB.batch([
  env.DB.prepare(`
   INSERT OR IGNORE INTO ad_events(id,ad_id,user_id,event_type,valid,visible_percent,visible_ms,request_key,placement)
   SELECT ?,?,?,'impression',1,?,?,?,?
   WHERE COALESCE((SELECT impressions FROM ad_delivery_daily
      WHERE ad_id=? AND user_id=? AND delivery_date=date('now')),0)<?
    AND (? IS NULL OR COALESCE((SELECT SUM(impressions) FROM ad_delivery_daily
      WHERE ad_id=? AND delivery_date=date('now')),0)<?)
    AND NOT EXISTS(SELECT 1 FROM ad_dismissals WHERE ad_id=? AND user_id=?)
    AND NOT EXISTS(SELECT 1 FROM ad_events WHERE user_id=? AND request_key=?)
  `).bind(crypto.randomUUID(),adId,user.id,Math.round(visiblePercent),Math.round(visibleMs),requestKey,placement,adId,user.id,ad.frequency_cap,ad.daily_cap,adId,ad.daily_cap??0,adId,user.id,user.id,requestKey),
  env.DB.prepare(`
   INSERT INTO ad_delivery_daily(ad_id,user_id,delivery_date,impressions,last_impression_at)
   SELECT ?,?,date('now'),1,CURRENT_TIMESTAMP WHERE changes()>0
   ON CONFLICT(ad_id,user_id,delivery_date) DO UPDATE SET
    impressions=impressions+1,last_impression_at=CURRENT_TIMESTAMP
  `).bind(adId,user.id)
 ]);
 return json({ok:true,recorded:!!result[0]?.meta?.changes});
};
