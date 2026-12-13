import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";

const placements=["home_feed","groups","marketplace"];
const settleFinishedCampaigns=async(env:any)=>{
 const rows=await env.DB.prepare(`
  SELECT c.id,c.owner_id,c.budget_minor,c.spent_minor,r.id AS reservation_id,w.id AS wallet_id
  FROM ad_campaigns c JOIN ad_budget_reservations r ON r.campaign_id=c.id AND r.status='reserved'
  JOIN wallets w ON w.user_id=c.owner_id AND w.currency='USD'
  WHERE c.status='active' AND (c.spent_minor>=c.budget_minor OR (c.end_at IS NOT NULL AND datetime(c.end_at)<=datetime('now')))
  LIMIT 50
 `).all<any>();
 for(const campaign of rows.results||[]){
  const refund=Math.max(0,Number(campaign.budget_minor)-Number(campaign.spent_minor));
  const ledgerId=crypto.randomUUID(),auditId=crypto.randomUUID();
  await env.DB.batch([
   env.DB.prepare(`
    UPDATE ad_campaigns SET status='completed',refunded_minor=?,updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND status='active' AND (spent_minor>=budget_minor OR (end_at IS NOT NULL AND datetime(end_at)<=datetime('now')))
     AND EXISTS(SELECT 1 FROM ad_budget_reservations WHERE campaign_id=? AND status='reserved')
   `).bind(refund,campaign.id,campaign.id),
   env.DB.prepare(`
    UPDATE wallets SET balance_minor=balance_minor+?,updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND user_id=? AND currency='USD' AND changes()>0
   `).bind(refund,campaign.wallet_id,campaign.owner_id),
   env.DB.prepare(`
    UPDATE ad_budget_reservations SET status=CASE WHEN ?>0 THEN 'released' ELSE 'settled' END,
     release_ledger_id=CASE WHEN ?>0 THEN ? ELSE NULL END,updated_at=CURRENT_TIMESTAMP
    WHERE id=? AND status='reserved' AND changes()>0
   `).bind(refund,refund,ledgerId,campaign.reservation_id),
   env.DB.prepare(`
    INSERT OR IGNORE INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,
     currency,reference_type,reference_id,idempotency_key,gross_minor,platform_cut_minor,creator_share_minor,gateway_fee_minor,applied_percentage,metadata_json)
    SELECT ?,w.id,?,'ad_campaign_release','credit',?,w.balance_minor,'USD','ad_campaign',?,
     'ad-campaign-release:'||?, ?,0,0,0,0,?
    FROM wallets w JOIN ad_campaigns c ON c.owner_id=w.user_id
    JOIN ad_budget_reservations r ON r.campaign_id=c.id
    WHERE c.id=? AND c.status='completed' AND c.refunded_minor>0 AND r.status='released'
     AND r.release_ledger_id=? AND w.currency='USD'
   `).bind(ledgerId,campaign.owner_id,refund,campaign.id,campaign.id,refund,
    JSON.stringify({reason:"Campaign completed; unused media budget released."}),campaign.id,ledgerId),
   env.DB.prepare("UPDATE ads SET status='completed' WHERE campaign_id=? AND status='active' AND EXISTS(SELECT 1 FROM ad_campaigns WHERE id=? AND status='completed')").bind(campaign.id,campaign.id),
   env.DB.prepare(`
    INSERT INTO ad_campaign_audit(id,campaign_id,actor_id,action,before_json,after_json,reason)
    SELECT ?,?,owner_id,'completed',?,?,'Campaign reached its end date or exhausted its media budget'
    FROM ad_campaigns WHERE id=? AND status='completed'
     AND NOT EXISTS(SELECT 1 FROM ad_campaign_audit WHERE campaign_id=? AND action='completed')
   `).bind(auditId,campaign.id,JSON.stringify({status:"active"}),JSON.stringify({status:"completed",refunded_minor:refund}),campaign.id,campaign.id)
  ]);
 }
};
type Context=PagesContext;

export const onRequestGet=async({request,env}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);
 if(!user)return json({error:"Sign in to view sponsored content."},401);
 const placement=new URL(request.url).searchParams.get("placement")||"home_feed";
 if(!placements.includes(placement))return json({error:"Invalid ad placement."},400);
 await settleFinishedCampaigns(env);
 const [house,campaigns]=await Promise.all([
  env.DB.prepare(`
   SELECT a.id,a.title,a.body,a.media_key,a.destination_url,a.call_to_action,
    s.frequency_cap,s.daily_cap,1 AS is_house_ad
   FROM ads a JOIN house_ad_settings s ON s.ad_id=a.id
   WHERE a.is_house_ad=1 AND a.status='active'
    AND instr(s.placements_json,'"'||?||'"')>0
    AND (s.start_at IS NULL OR datetime(s.start_at)<=datetime('now'))
    AND (s.end_at IS NULL OR datetime(s.end_at)>datetime('now'))
    AND (s.daily_cap IS NULL OR COALESCE((SELECT SUM(d.impressions) FROM ad_delivery_daily d
      WHERE d.ad_id=a.id AND d.delivery_date=date('now')),0)<s.daily_cap)
    AND COALESCE((SELECT d.impressions FROM ad_delivery_daily d WHERE d.ad_id=a.id
      AND d.user_id=? AND d.delivery_date=date('now')),0)<s.frequency_cap
    AND NOT EXISTS(SELECT 1 FROM ad_dismissals x WHERE x.ad_id=a.id AND x.user_id=?)
   ORDER BY a.created_at DESC LIMIT 3
  `).bind(placement,user.id,user.id).all(),
  env.DB.prepare(`
   SELECT a.id,a.title,a.body,a.media_key,a.destination_url,a.call_to_action,
    MIN(c.daily_frequency_cap,COALESCE(rp.frequency_cap,c.daily_frequency_cap)) AS frequency_cap,
    c.daily_budget_minor,c.budget_minor,c.spent_minor,c.objective,0 AS is_house_ad
   FROM ads a JOIN ad_campaigns c ON c.id=a.campaign_id
   JOIN profiles owner_profile ON owner_profile.user_id=c.owner_id
   LEFT JOIN reach_policies rp ON rp.account_type=owner_profile.account_type
   WHERE a.is_house_ad=0 AND a.status='active' AND c.status='active'
    AND instr(c.placements_json,'"'||?||'"')>0
    AND (COALESCE(json_extract(c.targeting_json,'$.audience'),'broad')='broad' OR COALESCE(json_extract(c.targeting_json,'$.audience'),'broad')=(SELECT account_type FROM profiles WHERE user_id=?))
    AND (c.start_at IS NULL OR datetime(c.start_at)<=datetime('now'))
    AND (c.end_at IS NULL OR datetime(c.end_at)>datetime('now'))
    AND c.spent_minor<c.budget_minor
    AND rp.account_type IS NOT NULL
    AND (rp.max_campaign_budget_minor IS NULL OR c.budget_minor<=rp.max_campaign_budget_minor)
    AND (rp.max_audience IS NULL OR c.estimated_reach IS NULL OR c.estimated_reach<=rp.max_audience)
    AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=c.owner_id) OR (b.blocker_id=c.owner_id AND b.blocked_id=?))
    AND EXISTS(SELECT 1 FROM ad_pricing_settings p WHERE p.currency=c.currency AND p.active=1 AND ((c.objective='traffic' AND p.cpc_minor>0) OR (c.objective<>'traffic' AND p.cpm_minor>0)))
    AND (c.daily_budget_minor IS NULL OR COALESCE((SELECT SUM(e.billed_minor) FROM ad_events e
      WHERE e.ad_id=a.id AND e.valid=1 AND date(e.created_at)=date('now')),0)<c.daily_budget_minor)
    AND COALESCE((SELECT d.impressions FROM ad_delivery_daily d WHERE d.ad_id=a.id
      AND d.user_id=? AND d.delivery_date=date('now')),0)<c.daily_frequency_cap
    AND NOT EXISTS(SELECT 1 FROM ad_dismissals x WHERE x.ad_id=a.id AND x.user_id=?)
   ORDER BY c.created_at DESC LIMIT 3
  `).bind(placement,user.id,user.id,user.id,user.id,user.id).all()
 ]);
 const ads=[...(campaigns.results||[]),...(house.results||[])].slice(0,3);
 return json({ads,placement});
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
  SELECT a.id,a.is_house_ad,CASE WHEN a.is_house_ad=1 THEN s.frequency_cap ELSE MIN(c.daily_frequency_cap,COALESCE(rp.frequency_cap,c.daily_frequency_cap)) END AS frequency_cap,s.daily_cap,
   c.id AS campaign_id,c.objective,c.budget_minor,c.spent_minor,c.daily_budget_minor,
   p.cpm_minor,p.cpc_minor
  FROM ads a
  LEFT JOIN house_ad_settings s ON s.ad_id=a.id AND a.is_house_ad=1
  LEFT JOIN ad_campaigns c ON c.id=a.campaign_id AND a.is_house_ad=0
  LEFT JOIN profiles campaign_owner ON campaign_owner.user_id=c.owner_id
  LEFT JOIN reach_policies rp ON rp.account_type=campaign_owner.account_type
  LEFT JOIN ad_pricing_settings p ON p.currency=c.currency AND p.active=1
  WHERE a.id=? AND a.status='active'
   AND (a.is_house_ad=1 OR (c.status='active' AND c.currency='USD'
    AND (c.start_at IS NULL OR datetime(c.start_at)<=datetime('now'))
    AND (c.end_at IS NULL OR datetime(c.end_at)>datetime('now'))
    AND instr(c.placements_json,'"'||?||'"')>0
    AND (COALESCE(json_extract(c.targeting_json,'$.audience'),'broad')='broad' OR COALESCE(json_extract(c.targeting_json,'$.audience'),'broad')=(SELECT account_type FROM profiles WHERE user_id=?))
    AND rp.account_type IS NOT NULL
    AND (rp.max_campaign_budget_minor IS NULL OR c.budget_minor<=rp.max_campaign_budget_minor)
    AND (rp.max_audience IS NULL OR c.estimated_reach IS NULL OR c.estimated_reach<=rp.max_audience)
    AND NOT EXISTS(SELECT 1 FROM ad_dismissals x WHERE x.ad_id=a.id AND x.user_id=?)
    AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=c.owner_id) OR (b.blocker_id=c.owner_id AND b.blocked_id=?))))
   AND (a.is_house_ad=0 OR (instr(s.placements_json,'"'||?||'"')>0
    AND (s.start_at IS NULL OR datetime(s.start_at)<=datetime('now'))
    AND (s.end_at IS NULL OR datetime(s.end_at)>datetime('now'))))
   AND NOT EXISTS(SELECT 1 FROM ad_dismissals x WHERE x.ad_id=a.id AND x.user_id=?)
 `).bind(adId,placement,user.id,user.id,user.id,user.id,placement,user.id).first<any>();
 if(!ad)return json({error:"This sponsored item is no longer available."},404);
 if(ad.is_house_ad){
  if(eventType==="click"){
   const result=await env.DB.batch([
    env.DB.prepare(`
     INSERT OR IGNORE INTO ad_events(id,ad_id,user_id,event_type,valid,request_key,placement)
     SELECT ?,?,?,'click',1,?,? WHERE EXISTS(
      SELECT 1 FROM ad_events WHERE ad_id=? AND user_id=? AND event_type='impression' AND valid=1)
      AND NOT EXISTS(SELECT 1 FROM ad_events WHERE user_id=? AND request_key=?)
    `).bind(crypto.randomUUID(),adId,user.id,requestKey,placement,adId,user.id,user.id,requestKey),
    env.DB.prepare(`
     INSERT INTO ad_delivery_daily(ad_id,user_id,delivery_date,clicks)
     SELECT ?,?,date('now'),1 WHERE changes()>0
     ON CONFLICT(ad_id,user_id,delivery_date) DO UPDATE SET clicks=clicks+1
    `).bind(adId,user.id)
   ]);
   return json({ok:true,recorded:!!result[0]?.meta?.changes});
  }
  const result=await env.DB.batch([
   env.DB.prepare(`
    INSERT OR IGNORE INTO ad_events(id,ad_id,user_id,event_type,valid,visible_percent,visible_ms,request_key,placement)
    SELECT ?,?,?,'impression',1,?,?,?,?
    WHERE COALESCE((SELECT impressions FROM ad_delivery_daily WHERE ad_id=? AND user_id=? AND delivery_date=date('now')),0)<?
     AND (? IS NULL OR COALESCE((SELECT SUM(impressions) FROM ad_delivery_daily WHERE ad_id=? AND delivery_date=date('now')),0)<?)
     AND NOT EXISTS(SELECT 1 FROM ad_dismissals WHERE ad_id=? AND user_id=?)
     AND NOT EXISTS(SELECT 1 FROM ad_events WHERE user_id=? AND request_key=?)
   `).bind(crypto.randomUUID(),adId,user.id,Math.round(visiblePercent),Math.round(visibleMs),requestKey,placement,adId,user.id,ad.frequency_cap,ad.daily_cap,adId,ad.daily_cap??0,adId,user.id,user.id,requestKey),
   env.DB.prepare(`
    INSERT INTO ad_delivery_daily(ad_id,user_id,delivery_date,impressions,last_impression_at)
    SELECT ?,?,date('now'),1,CURRENT_TIMESTAMP WHERE changes()>0
    ON CONFLICT(ad_id,user_id,delivery_date) DO UPDATE SET impressions=impressions+1,last_impression_at=CURRENT_TIMESTAMP
   `).bind(adId,user.id)
  ]);
  return json({ok:true,recorded:!!result[0]?.meta?.changes});
 }
 if(!ad.campaign_id||!ad.cpm_minor&&!ad.cpc_minor)return json({error:"Campaign pricing is not configured."},409);
 const isClick=eventType==="click";
 const eventId=crypto.randomUUID();
 const cpcSql="(SELECT p.cpc_minor FROM ad_campaigns c JOIN ad_pricing_settings p ON p.currency=c.currency AND p.active=1 WHERE c.id=?)";
 const cpmDeltaSql="(SELECT CASE WHEN c.objective='traffic' THEN 0 ELSE CAST(((SELECT COUNT(*) FROM ad_events e WHERE e.ad_id=? AND e.event_type='impression' AND e.valid=1)+1)*p.cpm_minor/1000 AS INTEGER)-CAST((SELECT COUNT(*) FROM ad_events e WHERE e.ad_id=? AND e.event_type='impression' AND e.valid=1)*p.cpm_minor/1000 AS INTEGER) END FROM ad_campaigns c JOIN ad_pricing_settings p ON p.currency=c.currency AND p.active=1 WHERE c.id=?)";
 const billSql=isClick
  ?`CASE WHEN (SELECT objective FROM ad_campaigns WHERE id=?)='traffic' THEN ${cpcSql} ELSE 0 END`
  :cpmDeltaSql;
 const eventStatement=isClick
  ?env.DB.prepare(`
    INSERT OR IGNORE INTO ad_events(id,ad_id,user_id,event_type,valid,request_key,placement,billed_minor)
    SELECT ?,?,?,'click',1,?,?,${billSql}
    WHERE EXISTS(SELECT 1 FROM ad_events WHERE ad_id=? AND user_id=? AND event_type='impression' AND valid=1)
     AND NOT EXISTS(SELECT 1 FROM ad_events WHERE user_id=? AND request_key=?)
     AND NOT EXISTS(SELECT 1 FROM ad_events WHERE ad_id=? AND user_id=? AND event_type='click' AND valid=1 AND date(created_at)=date('now'))
     AND EXISTS(SELECT 1 FROM ad_campaigns c WHERE c.id=? AND c.status='active'
      AND c.spent_minor+${billSql}<=c.budget_minor
      AND (c.daily_budget_minor IS NULL OR COALESCE((SELECT SUM(e.billed_minor) FROM ad_events e WHERE e.ad_id=? AND e.valid=1 AND date(e.created_at)=date('now')),0)+${billSql}<=c.daily_budget_minor))
   `).bind(eventId,adId,user.id,requestKey,placement,ad.campaign_id,ad.campaign_id,adId,user.id,user.id,requestKey,adId,user.id,ad.campaign_id,ad.campaign_id,ad.campaign_id,adId,ad.campaign_id,ad.campaign_id)
  :env.DB.prepare(`
    INSERT OR IGNORE INTO ad_events(id,ad_id,user_id,event_type,valid,visible_percent,visible_ms,request_key,placement,billed_minor)
    SELECT ?,?,?,'impression',1,?,?,?,${billSql}
    WHERE COALESCE((SELECT impressions FROM ad_delivery_daily WHERE ad_id=? AND user_id=? AND delivery_date=date('now')),0)<?
     AND NOT EXISTS(SELECT 1 FROM ad_events WHERE user_id=? AND request_key=?)
     AND EXISTS(SELECT 1 FROM ad_campaigns c WHERE c.id=? AND c.status='active'
      AND c.spent_minor+${billSql}<=c.budget_minor
      AND (c.daily_budget_minor IS NULL OR COALESCE((SELECT SUM(e.billed_minor) FROM ad_events e WHERE e.ad_id=? AND e.valid=1 AND date(e.created_at)=date('now')),0)+${billSql}<=c.daily_budget_minor))
   `).bind(eventId,adId,user.id,Math.round(visiblePercent),Math.round(visibleMs),requestKey,placement,adId,adId,ad.campaign_id,adId,user.id,ad.frequency_cap||3,user.id,requestKey,ad.campaign_id,adId,adId,ad.campaign_id,adId,adId,adId,ad.campaign_id);
 const batch=await env.DB.batch([
  eventStatement,
  env.DB.prepare("UPDATE ad_campaigns SET spent_minor=spent_minor+(SELECT billed_minor FROM ad_events WHERE id=?) WHERE id=? AND status='active' AND changes()>0").bind(eventId,ad.campaign_id),
  env.DB.prepare(`
   INSERT INTO ad_delivery_daily(ad_id,user_id,delivery_date,impressions,clicks,last_impression_at)
   SELECT ?,?,date('now'),?, ?,CASE WHEN ?>0 THEN CURRENT_TIMESTAMP ELSE NULL END WHERE changes()>0
   ON CONFLICT(ad_id,user_id,delivery_date) DO UPDATE SET
    impressions=impressions+excluded.impressions,clicks=clicks+excluded.clicks,
    last_impression_at=COALESCE(excluded.last_impression_at,last_impression_at)
  `).bind(adId,user.id,isClick?0:1,isClick?1:0,isClick?0:1)
 ]);
 const recorded=!!batch[0]?.meta?.changes;
 return json({ok:true,recorded,billedMinor:recorded?Number((await env.DB.prepare('SELECT billed_minor FROM ad_events WHERE id=?').bind(eventId).first<any>())?.billed_minor||0):0});
};
