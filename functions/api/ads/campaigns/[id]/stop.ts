import { getAuthUser, json, sameOrigin, type PagesContext } from "../../../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }

export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);
 if(!user)return json({error:"Sign in to stop this campaign."},401);
 let body:any;
 try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const confirmation=typeof body.confirmation==="string"?body.confirmation.trim():"";
 if(confirmation!=="STOP MY CAMPAIGN")return json({error:"Confirm by entering STOP MY CAMPAIGN."},400);
 const campaign=await env.DB.prepare(`
  SELECT c.id,c.status,c.budget_minor,c.spent_minor,c.reserved_minor,c.platform_fee_minor,c.tax_minor,
   r.id AS reservation_id,r.amount_minor,r.status AS reservation_status,r.currency,w.id AS wallet_id
  FROM ad_campaigns c
  LEFT JOIN ad_budget_reservations r ON r.campaign_id=c.id
  LEFT JOIN wallets w ON w.user_id=c.owner_id AND w.currency='COIN'
  WHERE c.id=? AND c.owner_id=?
 `).bind(params.id,user.id).first<any>();
 if(!campaign)return json({error:"Campaign not found."},404);
 if(!["active","paused","in_review"].includes(campaign.status))return json({error:"Only submitted campaigns that are active, paused or awaiting review can be stopped."},409);
 if(campaign.reservation_status!=="reserved"||campaign.currency!=="COIN"||!campaign.wallet_id)return json({error:"The COIN reservation or wallet is unavailable. Please contact support; no balance was changed."},409);
 const refund=campaign.status==="in_review"?Number(campaign.amount_minor):Math.max(0,Math.min(Number(campaign.budget_minor),Number(campaign.budget_minor)-Number(campaign.spent_minor)));
 const auditId=crypto.randomUUID(),ledgerId=crypto.randomUUID();
 const result=await env.DB.batch([
  env.DB.prepare(`
   UPDATE ad_campaigns SET status='stopped',stopped_at=CURRENT_TIMESTAMP,
    refunded_minor=?,updated_at=CURRENT_TIMESTAMP
   WHERE id=? AND owner_id=? AND status IN('active','paused','in_review')
    AND EXISTS(SELECT 1 FROM ad_budget_reservations WHERE campaign_id=? AND status='reserved')
  `).bind(refund,params.id,user.id,params.id),
  env.DB.prepare(`
   UPDATE wallets SET balance_minor=balance_minor+?,updated_at=CURRENT_TIMESTAMP
   WHERE id=? AND user_id=? AND currency='COIN' AND changes()>0
    AND EXISTS(SELECT 1 FROM ad_campaigns WHERE id=? AND status='stopped')
  `).bind(refund,campaign.wallet_id,user.id,params.id),
  env.DB.prepare(`
   UPDATE ad_budget_reservations SET status=CASE WHEN ?>0 THEN 'released' ELSE 'settled' END,
    release_ledger_id=CASE WHEN ?>0 THEN ? ELSE NULL END,updated_at=CURRENT_TIMESTAMP
   WHERE id=? AND status='reserved' AND changes()>0
  `).bind(refund,refund,ledgerId,campaign.reservation_id),
  env.DB.prepare(`
   INSERT OR IGNORE INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,
    balance_after_minor,currency,reference_type,reference_id,idempotency_key,gross_minor,
    platform_cut_minor,creator_share_minor,gateway_fee_minor,applied_percentage,metadata_json)
   SELECT ?,w.id,?,'ad_campaign_release','credit',?,w.balance_minor,'COIN','ad_campaign',?,
    'ad-campaign-release:'||?, ?,0,0,0,0,?
   FROM wallets w JOIN ad_campaigns c ON c.owner_id=w.user_id
   JOIN ad_budget_reservations r ON r.campaign_id=c.id
   WHERE c.id=? AND c.status='stopped' AND c.refunded_minor>0 AND r.status='released'
    AND r.release_ledger_id=? AND w.currency='COIN'
  `).bind(ledgerId,user.id,refund,params.id,params.id,refund,JSON.stringify({reason:"Advertiser stopped campaign; unused media budget released. Platform fee and tax are not refundable."}),params.id,ledgerId),
  env.DB.prepare("UPDATE ads SET status='stopped' WHERE campaign_id=? AND status IN('active','in_review','paused') AND EXISTS(SELECT 1 FROM ad_campaigns WHERE id=? AND status='stopped')").bind(params.id,params.id),
  env.DB.prepare(`
   INSERT INTO ad_campaign_audit(id,campaign_id,actor_id,action,before_json,after_json,reason)
   SELECT ?,?,?, 'stopped',?,?, 'Advertiser stopped campaign; unused budget released'
   WHERE EXISTS(SELECT 1 FROM ad_campaigns WHERE id=? AND status='stopped')
    AND EXISTS(SELECT 1 FROM ad_budget_reservations WHERE campaign_id=? AND status IN('released','settled') AND updated_at>=datetime('now','-5 seconds'))
    AND NOT EXISTS(SELECT 1 FROM ad_campaign_audit WHERE campaign_id=? AND action='stopped' AND actor_id=? AND created_at>=datetime('now','-5 seconds'))
  `).bind(auditId,params.id,user.id,JSON.stringify({status:campaign.status}),JSON.stringify({status:"stopped",refunded_minor:refund}),params.id,params.id,params.id,user.id)
 ]);
 if(!result[0]?.meta?.changes)return json({error:"Campaign was already changed or stopped. Refresh your campaigns; no duplicate refund was issued."},409);
 const updated=await env.DB.prepare("SELECT status,spent_minor,refunded_minor,reserved_minor,currency FROM ad_campaigns WHERE id=? AND owner_id=?").bind(params.id,user.id).first();
 return json({ok:true,campaign:updated,refundedMinor:refund,currency:"COIN",note:"Awaiting-review campaigns receive the full reservation back. For approved campaigns, unused media budget is released; platform fee and tax are not refundable."});
};
