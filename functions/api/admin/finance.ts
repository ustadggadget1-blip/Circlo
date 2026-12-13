import {getAuthUser,json,rateLimit,sameOrigin,type PagesContext} from "../_shared/auth";
import {decryptPayoutAccount,encryptPayoutAccount,quotePayout,createPayoutTransfer,getPayoutTransfer} from "../_shared/payouts";

const isFinance=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','finance') LIMIT 1").bind(id).first());
const isOwner=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area='owner' LIMIT 1").bind(id).first());
const platformAvailable=async(env:any)=>{
 const rev=await env.DB.prepare("SELECT COALESCE(SUM(platform_cut_minor),0) AS total FROM platform_revenue_entries WHERE currency='USD'").first<any>();
 const used=await env.DB.prepare("SELECT COALESCE(SUM(source_amount_minor),0) AS total FROM admin_withdrawals WHERE status IN('pending','processing','paid')").first<any>();
 return Math.max(0,Number(rev?.total||0)-Number(used?.total||0));
};
const refundPayout=async(env:any,p:any,adminId:string,reason:string)=>{
 const key="payout-refund:"+p.id,ledgerId=crypto.randomUUID();
 await env.DB.batch([
  env.DB.prepare("UPDATE payout_requests SET status='failed',failure_reason=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(reason,p.id?adminId:null,p.id),
  env.DB.prepare(`UPDATE wallets SET balance_minor=balance_minor+?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND EXISTS(SELECT 1 FROM payout_requests WHERE id=? AND status='failed') AND NOT EXISTS(SELECT 1 FROM wallet_ledger WHERE idempotency_key=?)`).bind(p.source_amount_minor,p.source_wallet_id,p.id,key),
  env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,metadata_json)
   SELECT ?,id,user_id,'payout_refund','credit',?,balance_minor,'USD','payout',?,?,'{"provider":"flutterwave"}' FROM wallets WHERE id=? AND EXISTS(SELECT 1 FROM payout_requests WHERE id=? AND status='failed') AND changes()>0`).bind(ledgerId,p.source_amount_minor,p.id,key,p.source_wallet_id,p.id)
 ]);
};
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await isFinance(env,user.id)))return json({error:"Finance administration access required."},403);
 const type=new URL(request.url).searchParams.get("type")||"payments";
 if(type==="payments"){const rows=await env.DB.prepare("SELECT p.id,p.user_id,p.provider,p.provider_reference,p.purpose,p.amount_minor,p.currency,p.status,p.verified_at,p.created_at,u.email,pr.username FROM payments p JOIN users u ON u.id=p.user_id LEFT JOIN profiles pr ON pr.user_id=p.user_id ORDER BY p.created_at DESC LIMIT 250").all();return json({payments:rows.results||[]});}
 if(type==="ledger"){const rows=await env.DB.prepare("SELECT l.id,l.user_id,l.transaction_type,l.direction,l.amount_minor,l.balance_after_minor,l.currency,l.reference_type,l.reference_id,l.created_at,p.username,u.email FROM wallet_ledger l JOIN users u ON u.id=l.user_id LEFT JOIN profiles p ON p.user_id=l.user_id ORDER BY l.created_at DESC LIMIT 300").all();return json({ledger:rows.results||[]});}
 if(type==="payouts"){const rows=await env.DB.prepare("SELECT r.id,r.user_id,r.source_amount_minor,r.transfer_source_minor,r.service_fee_minor,r.destination_amount_minor,r.destination_currency,r.country_code,r.payout_method,r.bank_name,r.account_name,r.status,r.provider_reference,r.provider_transfer_id,r.failure_reason,r.created_at,u.email,p.username FROM payout_requests r JOIN users u ON u.id=r.user_id LEFT JOIN profiles p ON p.user_id=r.user_id ORDER BY r.created_at DESC LIMIT 300").all();return json({payouts:rows.results||[]});}
 if(type==="pricing"){const rows=await env.DB.prepare("SELECT price_key,label,amount_minor,currency,billing_period,active,updated_at FROM finance_pricing ORDER BY price_key").all();const currencies=await env.DB.prepare("SELECT currency,currency_name,countries_json,active FROM payout_currency_settings ORDER BY currency_name").all();return json({pricing:rows.results||[],currencies:currencies.results||[]});}
 if(type==="withdrawals"){const rows=await env.DB.prepare("SELECT id,source_amount_minor,destination_amount_minor,destination_currency,country_code,bank_name,account_name,status,provider_reference,provider_transfer_id,failure_reason,created_at FROM admin_withdrawals ORDER BY created_at DESC LIMIT 200").all();return json({withdrawals:rows.results||[],availableMinor:await platformAvailable(env),owner:await isOwner(env,user.id)});}
 if(type==="summary"){const [revenue,fees,users,requests]=await Promise.all([
  env.DB.prepare("SELECT currency,COALESCE(SUM(gross_minor),0) gross_minor,COALESCE(SUM(platform_cut_minor),0) platform_cut_minor,COALESCE(SUM(creator_share_minor),0) creator_share_minor FROM platform_revenue_entries GROUP BY currency").all(),
  env.DB.prepare("SELECT COUNT(*) AS count,COALESCE(SUM(source_amount_minor),0) AS reserved FROM payout_requests WHERE status IN('pending','processing')").first<any>(),
  env.DB.prepare("SELECT COUNT(*) AS count FROM wallets").first<any>(),
  env.DB.prepare("SELECT COUNT(*) AS count FROM payout_requests WHERE status='pending'").first<any>()
 ]);return json({revenue:revenue.results||[],payouts:fees?.count||0,reservedMinor:fees?.reserved||0,wallets:users?.count||0,pendingRequests:requests?.count||0,platformAvailableMinor:await platformAvailable(env)});}
 return json({error:"Unknown finance view."},400);
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const admin=await getAuthUser(request,env);if(!admin)return json({error:"Sign in required."},401);
 if(!(await isFinance(env,admin.id)))return json({error:"Finance administration access required."},403);
 if(!(await rateLimit(request,env,"admin_finance_action",15)))return json({error:"Too many finance actions. Try again later."},429);
 let b:any;try{b=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const action=String(b?.action||""),id=String(b?.id||""),reason=String(b?.reason||"").trim().slice(0,500);
 if(reason.length<8&&action!=="sync_payout"&&action!=="sync_withdrawal")return json({error:"Provide an audit reason of at least 8 characters."},400);
 if(action==="reject_payout"||action==="approve_payout"||action==="sync_payout"){
  const p=await env.DB.prepare("SELECT * FROM payout_requests WHERE id=?").bind(id).first<any>();if(!p)return json({error:"Payout request not found."},404);
  if(action==="reject_payout"){
   if(p.status!=="pending")return json({error:"Only pending payout requests can be rejected."},409);
   await env.DB.batch([
    env.DB.prepare("UPDATE payout_requests SET status='rejected',failure_reason=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(reason,admin.id,id),
    env.DB.prepare("UPDATE wallets SET balance_minor=balance_minor+?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND EXISTS(SELECT 1 FROM payout_requests WHERE id=? AND status='rejected') AND NOT EXISTS(SELECT 1 FROM wallet_ledger WHERE idempotency_key=?)").bind(p.source_amount_minor,p.source_wallet_id,id,"payout-reject-refund:"+id),
    env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,metadata_json)
     SELECT ?,id,user_id,'payout_reversal','credit',?,balance_minor,'USD','payout',?,?,'{"reason":"admin_rejection"}' FROM wallets WHERE id=? AND EXISTS(SELECT 1 FROM payout_requests WHERE id=? AND status='rejected') AND changes()>0`).bind(crypto.randomUUID(),p.source_amount_minor,id,"payout-reject-refund:"+id,p.source_wallet_id,id),
    env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,after_json,reason) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"payout_rejected","payout",id,JSON.stringify({refundMinor:p.source_amount_minor}),reason)
   ]);
   return json({ok:true,status:"rejected",refundedMinor:p.source_amount_minor});
  }
  if(action==="approve_payout"){
   if(p.status!=="pending")return json({error:"This payout is not pending."},409);
   await env.DB.prepare("UPDATE payout_requests SET status='processing',reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(admin.id,id).run();
   const current=await env.DB.prepare("SELECT status FROM payout_requests WHERE id=?").bind(id).first<any>();
   if(current?.status!=="processing")return json({error:"Payout was already claimed by another admin."},409);
   try{
    const account=await decryptPayoutAccount(env,p.account_ciphertext);
    const transfer=await createPayoutTransfer(env,{accountBank:p.bank_code,accountNumber:account,accountName:p.account_name,amountMinor:p.destination_amount_minor,currency:p.destination_currency,reference:p.provider_reference,country:p.country_code});
    await env.DB.prepare("UPDATE payout_requests SET provider_transfer_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(transfer.id,id).run();
    if(transfer.status==="SUCCESSFUL"){await env.DB.prepare("UPDATE payout_requests SET status='paid',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(id).run();await env.DB.prepare("INSERT OR IGNORE INTO platform_revenue_entries(id,revenue_type,currency,gross_minor,platform_cut_minor,creator_share_minor,applied_percentage,reference_type,reference_id,idempotency_key,metadata_json) VALUES(?,'payout_fee','USD',?,?,0,100,'payout',?,?,?)").bind(crypto.randomUUID(),p.service_fee_minor,p.service_fee_minor,id,"payout-fee:"+id,'{"source":"creator_payout"}').run();}
    if(transfer.status==="FAILED"){await refundPayout(env,p,admin.id,"Flutterwave reported the transfer failed.");}
    await env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,after_json,reason) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"payout_transfer_submitted","payout",id,JSON.stringify(transfer),reason).run();
    return json({ok:true,status:transfer.status==="SUCCESSFUL"?"paid":transfer.status==="FAILED"?"failed":"processing",transfer});
   }catch(e){await env.DB.prepare("UPDATE payout_requests SET failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind("Transfer submission needs reconciliation: "+(e instanceof Error?e.message:"provider error"),id).run();return json({error:"Transfer submission outcome is uncertain. The request remains reserved for reconciliation; do not submit it again.",status:"processing"},502);}
  }
  if(p.status!=="processing"||!p.provider_transfer_id)return json({error:"No submitted transfer is available to reconcile."},409);
  try{const transfer=await getPayoutTransfer(env,p.provider_transfer_id);if(transfer.status==="SUCCESSFUL"){await env.DB.prepare("UPDATE payout_requests SET status='paid',failure_reason=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(id).run();await env.DB.prepare("INSERT OR IGNORE INTO platform_revenue_entries(id,revenue_type,currency,gross_minor,platform_cut_minor,creator_share_minor,applied_percentage,reference_type,reference_id,idempotency_key,metadata_json) VALUES(?,'payout_fee','USD',?,?,0,100,'payout',?,?,?)").bind(crypto.randomUUID(),p.service_fee_minor,p.service_fee_minor,id,"payout-fee:"+id,'{"source":"creator_payout"}').run();return json({ok:true,status:"paid"});}if(transfer.status==="FAILED"||transfer.status==="REVERSED"){await refundPayout(env,p,admin.id,"Flutterwave transfer status: "+transfer.status);return json({ok:true,status:"failed",refunded:true});}return json({ok:true,status:"processing",providerStatus:transfer.status});}catch(e){return json({error:e instanceof Error?e.message:"Could not reconcile transfer."},502);}
 }
 if(action==="create_withdrawal"){
  if(!(await isOwner(env,admin.id)))return json({error:"Only the owner can withdraw platform funds."},403);
  if(!env.PAYOUT_ENCRYPTION_KEY||env.PAYOUT_ENCRYPTION_KEY.length<32)return json({error:"Payout encryption secret is not configured."},503);
  const amount=Number(b?.destinationAmountMinor),currency=String(b?.currency||"").toUpperCase(),country=String(b?.country||"").toUpperCase(),bankCode=String(b?.bankCode||"").trim(),bankName=String(b?.bankName||"").trim(),accountName=String(b?.accountName||"").trim(),accountNumber=String(b?.accountNumber||"").trim();
  if(!Number.isSafeInteger(amount)||amount<=0||!/^[A-Z]{3}$/.test(currency)||!/^[A-Z]{2}$/.test(country)||!bankCode||accountName.length<2||!/^[A-Za-z0-9 -]{6,34}$/.test(accountNumber))return json({error:"Enter valid withdrawal and beneficiary details."},400);
  const enabled=await env.DB.prepare("SELECT countries_json FROM payout_currency_settings WHERE currency=? AND active=1").bind(currency).first<any>();
  if(!enabled)return json({error:"Destination currency is not enabled."},400);
  const countries=JSON.parse(enabled.countries_json||"[]");if(!countries.includes(country)&&!(currency==="EUR"&&countries.includes("SEPA")))return json({error:"Country and currency combination is not enabled."},400);
  let quote;try{quote=await quotePayout(env,amount,currency);}catch(e){return json({error:e instanceof Error?e.message:"Could not quote withdrawal."},502);}
  const available=await platformAvailable(env);if(quote.sourceAmountMinor>available)return json({error:"The requested withdrawal exceeds available platform earnings.",availableMinor:available},409);
  const ciphertext=await encryptPayoutAccount(env,accountNumber);
  const id=crypto.randomUUID(),reference="CIRW-"+crypto.randomUUID().replace(/-/g,"").slice(0,24).toUpperCase();
  await env.DB.prepare("INSERT INTO admin_withdrawals(id,admin_id,source_amount_minor,destination_amount_minor,destination_currency,country_code,bank_code,bank_name,account_name,account_ciphertext,fx_rate,provider_fee_minor,status,provider_reference) VALUES(?,?,? ,?,?, ?,?,?,?,?,?,?,'pending',?)")
   .bind(id,admin.id,quote.sourceAmountMinor,amount,currency,country,bankCode,bankName,accountName,ciphertext,quote.fxRate,quote.providerFeeMinor,reference).run();
  await env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,after_json,reason) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"platform_withdrawal_created","admin_withdrawal",id,JSON.stringify({sourceMinor:quote.sourceAmountMinor,destinationMinor:amount,currency,country,reference}),reason).run();
  return json({ok:true,id,reference,quote,availableMinor:available},201);
 }
 if(action==="send_withdrawal"||action==="sync_withdrawal"){
  if(!(await isOwner(env,admin.id)))return json({error:"Only the owner can manage platform withdrawals."},403);
  const w=await env.DB.prepare("SELECT * FROM admin_withdrawals WHERE id=?").bind(id).first<any>();if(!w)return json({error:"Withdrawal not found."},404);
  if(action==="send_withdrawal"){
   if(w.status!=="pending")return json({error:"Only pending withdrawals can be sent."},409);
   await env.DB.prepare("UPDATE admin_withdrawals SET status='processing',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(id).run();
   try{const account=await decryptPayoutAccount(env,w.account_ciphertext);const transfer=await createPayoutTransfer(env,{accountBank:w.bank_code,accountNumber:account,accountName:w.account_name,amountMinor:w.destination_amount_minor,currency:w.destination_currency,reference:w.provider_reference,country:w.country_code});await env.DB.prepare("UPDATE admin_withdrawals SET provider_transfer_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(transfer.id,id).run();if(transfer.status==="SUCCESSFUL")await env.DB.prepare("UPDATE admin_withdrawals SET status='paid',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();if(transfer.status==="FAILED")await env.DB.prepare("UPDATE admin_withdrawals SET status='failed',failure_reason='Flutterwave reported transfer failure',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();return json({ok:true,status:transfer.status==="SUCCESSFUL"?"paid":transfer.status==="FAILED"?"failed":"processing",transfer});}catch(e){await env.DB.prepare("UPDATE admin_withdrawals SET failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind("Submission outcome uncertain: "+(e instanceof Error?e.message:"provider error"),id).run();return json({error:"Transfer outcome is uncertain; reconcile before retrying.",status:"processing"},502);}
  }
  if(w.status!=="processing"||!w.provider_transfer_id)return json({error:"No submitted transfer to reconcile."},409);
  const transfer=await getPayoutTransfer(env,w.provider_transfer_id);const status=transfer.status==="SUCCESSFUL"?"paid":["FAILED","REVERSED"].includes(transfer.status)?"failed":"processing";
  await env.DB.prepare("UPDATE admin_withdrawals SET status=?,failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(status,status==="failed"?transfer.status:null,id).run();return json({ok:true,status,providerStatus:transfer.status});
 }
 if(action==="save_currency"){
  if(!(await isOwner(env,admin.id)))return json({error:"Only the owner can change supported payout destinations."},403);
  const currency=String(b?.currency||"").toUpperCase(),name=String(b?.currencyName||"").trim().slice(0,80),countries=Array.isArray(b?.countries)?b.countries.map((x:any)=>String(x).toUpperCase()).filter((x:string)=>/^[A-Z]{2}$/.test(x)||x==="SEPA"):[],active=b?.active===false?0:1;
  if(!/^[A-Z]{3}$/.test(currency)||name.length<2||countries.length===0||countries.length>100)return json({error:"Provide an ISO currency, name and one or more two-letter country codes."},400);
  const before=await env.DB.prepare("SELECT * FROM payout_currency_settings WHERE currency=?").bind(currency).first<any>();
  await env.DB.prepare("INSERT INTO payout_currency_settings(currency,currency_name,active,countries_json,updated_by,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(currency) DO UPDATE SET currency_name=excluded.currency_name,active=excluded.active,countries_json=excluded.countries_json,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(currency,name,active,JSON.stringify([...new Set(countries)]),admin.id).run();
  await env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"payout_currency_updated","payout_currency",currency,JSON.stringify(before||{}),JSON.stringify({currency,currency_name:name,active,countries}),reason).run();
  return json({ok:true});
 }
 if(action==="save_pricing"){
  const key=String(b?.priceKey||""),amount=Number(b?.amountMinor),active=b?.active===false?0:1;
  if(!/^[a-z0-9_]{3,80}$/.test(key)||!Number.isSafeInteger(amount)||amount<0)return json({error:"Enter a valid price and active state."},400);
  const before=await env.DB.prepare("SELECT * FROM finance_pricing WHERE price_key=?").bind(key).first<any>();if(!before)return json({error:"Price setting not found."},404);
  await env.DB.batch([env.DB.prepare("UPDATE finance_pricing SET amount_minor=?,active=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE price_key=?").bind(amount,active,admin.id,key),env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"finance_price_updated","finance_price",key,JSON.stringify(before),JSON.stringify({amount_minor:amount,active}),reason)]);
  return json({ok:true});
 }
 return json({error:"Unknown finance action."},400);
};
