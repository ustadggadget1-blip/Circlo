import { getAuthUser, json, sameOrigin, type PagesContext } from "../../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
const canReview=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','ads') LIMIT 1").bind(id).first());
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await canReview(env,user.id)))return json({error:"Advertising review access required."},403);
 const rows=await env.DB.prepare(`SELECT c.id,c.owner_id,c.name,c.objective,c.budget_minor,c.reserved_minor,c.platform_fee_minor,c.tax_minor,c.currency,c.duration_days,c.estimated_reach,c.status,c.submitted_at,
 a.id AS ad_id,a.title,a.body,a.destination_url,a.call_to_action,p.username,p.display_name
 FROM ad_campaigns c JOIN ads a ON a.campaign_id=c.id JOIN profiles p ON p.user_id=c.owner_id
 WHERE c.status='in_review' ORDER BY c.submitted_at ASC LIMIT 100`).all();
 return json({campaigns:rows.results||[]});
};
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await canReview(env,user.id)))return json({error:"Advertising review access required."},403);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const action=body.action,reason=typeof body.reason==="string"?body.reason.trim().slice(0,500):"";
 if(!["approve","reject"].includes(action)||(action==="reject"&&reason.length<8))return json({error:"Choose approve or reject. Rejection requires a reason of at least 8 characters."},400);
 const campaign=await env.DB.prepare("SELECT id,owner_id,status,duration_days,reserved_minor FROM ad_campaigns WHERE id=?").bind(params.id).first<any>();
 if(!campaign)return json({error:"Campaign not found."},404);
 if(campaign.status!=="in_review")return json({error:"This campaign has already been reviewed or is no longer awaiting review."},409);
 const auditId=crypto.randomUUID();
 if(action==="approve"){
  const r=await env.DB.batch([
   env.DB.prepare("UPDATE ad_campaigns SET status='active',approved_at=CURRENT_TIMESTAMP,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,approval_note=?,start_at=CURRENT_TIMESTAMP,end_at=datetime('now','+'||duration_days||' days'),updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='in_review'").bind(user.id,reason||"Approved",params.id),
   env.DB.prepare("UPDATE ads SET status='active' WHERE campaign_id=? AND status='in_review' AND changes()>0").bind(params.id),
   env.DB.prepare(`INSERT OR IGNORE INTO platform_revenue_entries(id,revenue_type,source_user_id,recipient_user_id,currency,gross_minor,platform_cut_minor,creator_share_minor,gateway_fee_minor,applied_percentage,reference_type,reference_id,wallet_ledger_id,idempotency_key,metadata_json)
    SELECT ?, 'ad_campaign_fee',c.owner_id,NULL,c.currency,c.platform_fee_minor,c.platform_fee_minor,0,0,
     CASE WHEN c.budget_minor>0 THEN c.platform_fee_minor*100.0/c.budget_minor ELSE 0 END,
     'ad_campaign',c.id,r.reserve_ledger_id,'ad-campaign-platform-fee:'||c.id,?
    FROM ad_campaigns c JOIN ad_budget_reservations r ON r.campaign_id=c.id AND r.status='reserved'
    WHERE c.id=? AND c.status='active' AND changes()>0`).bind(crypto.randomUUID(),JSON.stringify({campaign_id:params.id,recognition:"approved_campaign_fee"}),params.id),
   env.DB.prepare("INSERT INTO ad_campaign_audit(id,campaign_id,actor_id,action,before_json,after_json,reason) SELECT ?,?,?, 'approved',?,?,? WHERE changes()>0").bind(auditId,params.id,user.id,JSON.stringify({status:"in_review"}),JSON.stringify({status:"active"}),reason||"Approved")
  ]);
  if(!r[0]?.meta?.changes)return json({error:"Campaign status changed. Refresh the review queue."},409);
  return json({ok:true,status:"active"});
 }
 const reservation=await env.DB.prepare("SELECT id,user_id,amount_minor,currency FROM ad_budget_reservations WHERE campaign_id=? AND status='reserved'").bind(params.id).first<any>();
 if(!reservation||reservation.currency!=="COIN")return json({error:"The campaign's wallet reservation could not be found. Escalate this campaign for manual review."},409);
 const ledgerId=crypto.randomUUID();
 const r=await env.DB.batch([
  env.DB.prepare(`UPDATE ad_campaigns SET status='rejected',rejection_reason=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,approval_note=?,updated_at=CURRENT_TIMESTAMP
   WHERE id=? AND status='in_review' AND EXISTS(SELECT 1 FROM wallets WHERE user_id=? AND currency='COIN')`).bind(reason,user.id,reason,params.id,reservation.user_id),
  env.DB.prepare("UPDATE wallets SET balance_minor=balance_minor+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND currency='COIN' AND changes()>0").bind(reservation.amount_minor,reservation.user_id),
  env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,gross_minor,platform_cut_minor,creator_share_minor,gateway_fee_minor,applied_percentage,metadata_json)
   SELECT ?,id,?,'ad_campaign_refund','credit',?,balance_minor,'COIN','ad_campaign',?, ?, ?,0,0,0,0,? FROM wallets WHERE user_id=? AND changes()>0`)
   .bind(ledgerId,reservation.user_id,reservation.amount_minor,params.id,"ad-campaign-refund:"+params.id,reservation.amount_minor,JSON.stringify({reason}),reservation.user_id),
  env.DB.prepare("UPDATE ad_budget_reservations SET status='refunded',release_ledger_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='reserved' AND changes()>0").bind(ledgerId,reservation.id),
  env.DB.prepare("UPDATE ads SET status='rejected' WHERE campaign_id=? AND status='in_review' AND changes()>0").bind(params.id),
  env.DB.prepare("INSERT INTO ad_campaign_audit(id,campaign_id,actor_id,action,before_json,after_json,reason) SELECT ?,?,?, 'rejected',?,?,? WHERE changes()>0").bind(auditId,params.id,user.id,JSON.stringify({status:"in_review"}),JSON.stringify({status:"rejected",refunded_minor:reservation.amount_minor}),reason)
 ]);
 if(!r[0]?.meta?.changes)return json({error:"Campaign could not be rejected or refunded. No wallet funds were changed."},409);
 return json({ok:true,status:"rejected",refundedMinor:reservation.amount_minor});
};
