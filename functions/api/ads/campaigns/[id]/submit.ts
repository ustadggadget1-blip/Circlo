import { getAuthUser, json, sameOrigin, type PagesContext } from "../../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to submit this campaign."},401);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const reason=typeof body.confirmation==="string"?body.confirmation.trim().slice(0,120):"";
 if(reason!=="I authorise this campaign budget reservation")return json({error:"Confirm the campaign budget reservation before submitting."},400);
 const campaign=await env.DB.prepare("SELECT id,owner_id,budget_minor,currency,duration_days,status FROM ad_campaigns WHERE id=? AND owner_id=?").bind(params.id,user.id).first<any>();
 if(!campaign)return json({error:"Campaign not found."},404);
 if(campaign.status!=="draft")return json({error:"Only draft campaigns can be submitted."},409);
 const [pricing,wallet,profile]=await Promise.all([
  env.DB.prepare("SELECT min_budget_minor,min_duration_days,max_duration_days,cpm_minor,tax_percentage,platform_fee_percentage FROM ad_pricing_settings WHERE currency='USD' AND active=1").first<any>(),
  env.DB.prepare("SELECT id,balance_minor,currency,frozen FROM wallets WHERE user_id=?").bind(user.id).first<any>(),
  env.DB.prepare("SELECT account_type FROM profiles WHERE user_id=?").bind(user.id).first<any>()
 ]);
 if(!pricing)return json({error:"Advertising is not open yet. USD pricing has not been configured by Circlo."},409);
 if(campaign.currency!=="USD"||campaign.budget_minor<pricing.min_budget_minor||campaign.duration_days<pricing.min_duration_days||campaign.duration_days>pricing.max_duration_days)return json({error:"This draft does not meet the current minimum budget or campaign duration rules. Edit it or create a new campaign."},400);
 const policy=await env.DB.prepare("SELECT max_campaign_budget_minor,max_audience,frequency_cap FROM reach_policies WHERE account_type=?").bind(profile?.account_type||"personal").first<any>();
 if(!policy)return json({error:"Advertising is not open yet. Reach limits have not been configured for your account type."},409);
 if(policy?.max_campaign_budget_minor!==null&&policy?.max_campaign_budget_minor!==undefined&&campaign.budget_minor>policy.max_campaign_budget_minor)return json({error:"This campaign exceeds the maximum budget for your account type."},400);
 const fee=Math.round(campaign.budget_minor*pricing.platform_fee_percentage/100),tax=Math.round(campaign.budget_minor*pricing.tax_percentage/100);
 const total=campaign.budget_minor+fee+tax;
 const estimated=pricing.cpm_minor>0?Math.floor(campaign.budget_minor*1000/pricing.cpm_minor):0;
 if(policy?.max_audience!==null&&policy?.max_audience!==undefined&&estimated>policy.max_audience)return json({error:"The estimated audience exceeds the maximum reach allowed for your account type."},400);
 if(!wallet||wallet.currency!=="USD"||wallet.frozen)return json({error:"Your USD wallet is unavailable or frozen."},409);
 if(wallet.balance_minor<total)return json({error:"Insufficient USD balance. Add funds to your Circlo wallet before submitting."},409);
 const reservationId=crypto.randomUUID(),ledgerId=crypto.randomUUID(),auditId=crypto.randomUUID(),key="ad-campaign-reserve:"+campaign.id;
 const result=await env.DB.batch([
  env.DB.prepare(`UPDATE wallets SET balance_minor=balance_minor-?,updated_at=CURRENT_TIMESTAMP
   WHERE id=? AND user_id=? AND currency='USD' AND frozen=0 AND balance_minor>=?
   AND EXISTS(SELECT 1 FROM ad_campaigns WHERE id=? AND owner_id=? AND status='draft')
   AND EXISTS(SELECT 1 FROM ad_pricing_settings WHERE currency='USD' AND active=1 AND min_budget_minor=? AND min_duration_days=? AND max_duration_days=? AND cpm_minor=? AND tax_percentage=? AND platform_fee_percentage=?)`)
   .bind(total,wallet.id,user.id,total,campaign.id,user.id,pricing.min_budget_minor,pricing.min_duration_days,pricing.max_duration_days,pricing.cpm_minor,pricing.tax_percentage,pricing.platform_fee_percentage),
  env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,gross_minor,platform_cut_minor,creator_share_minor,gateway_fee_minor,applied_percentage,metadata_json)
   SELECT ?,id,?,'ad_campaign_reservation','debit',?,balance_minor,'USD','ad_campaign',?, ?, ?, ?,0,0,?,? FROM wallets WHERE id=? AND changes()>0`)
   .bind(ledgerId,user.id,total,campaign.id,key,campaign.budget_minor,fee,pricing.platform_fee_percentage,JSON.stringify({tax_minor:tax,pricing_currency:"USD"}),wallet.id),
  env.DB.prepare(`UPDATE ad_campaigns SET status='in_review',reserved_minor=?,platform_fee_minor=?,tax_minor=?,daily_budget_minor=?,estimated_reach=?,payment_source='wallet',submitted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP
   WHERE id=? AND owner_id=? AND status='draft' AND changes()>0`)
   .bind(total,fee,tax,Math.ceil(campaign.budget_minor/campaign.duration_days),estimated,campaign.id,user.id),
  env.DB.prepare("UPDATE ads SET status='in_review' WHERE campaign_id=? AND owner_id=? AND status='draft' AND changes()>0").bind(campaign.id,user.id),
  env.DB.prepare(`INSERT INTO ad_budget_reservations(id,campaign_id,user_id,source,currency,amount_minor,status,reserve_ledger_id,idempotency_key,metadata_json)
   SELECT ?,?,?,'wallet','USD',?,'reserved',?,?,? WHERE changes()>0`)
   .bind(reservationId,campaign.id,user.id,total,ledgerId,key,JSON.stringify({budget_minor:campaign.budget_minor,platform_fee_minor:fee,tax_minor:tax})),
  env.DB.prepare(`INSERT INTO ad_campaign_audit(id,campaign_id,actor_id,action,before_json,after_json,reason)
   SELECT ?,?,?,'submitted',?,?,'Advertiser authorised wallet reservation' WHERE changes()>0`)
   .bind(auditId,campaign.id,user.id,JSON.stringify({status:"draft"}),JSON.stringify({status:"in_review",budget_minor:campaign.budget_minor,reserved_minor:total,estimated_reach:estimated}))
 ]);
 if(!result[0]?.meta?.changes)return json({error:"Campaign could not be submitted. Its draft, wallet balance or pricing changed. Refresh and try again."},409);
 const updated=await env.DB.prepare("SELECT id,status,reserved_minor,platform_fee_minor,tax_minor,estimated_reach,daily_budget_minor FROM ad_campaigns WHERE id=? AND owner_id=?").bind(campaign.id,user.id).first();
 return json({ok:true,campaign:updated,walletBalanceMinor:wallet.balance_minor-total});
};
