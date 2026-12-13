import {getAuthUser,json,rateLimit,sameOrigin,type PagesContext} from "../_shared/auth";
import {decryptPayoutAccount,encryptPayoutAccount,quotePayout,createPayoutTransfer,getPayoutTransfer,findPayoutTransferByReference} from "../_shared/payouts";

const sepaCountries=["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IS","IE","IT","LV","LI","LT","LU","MT","MC","NL","NO","PL","PT","RO","SM","SK","SI","ES","SE","CH"];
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
 if(type==="refunds"){const rows=await env.DB.prepare("SELECT p.id,p.user_id,p.provider_reference,p.provider_transaction_id,p.provider_amount_minor,p.provider_currency,p.provider_minor_unit,p.amount_minor,p.currency,p.status,p.created_at,u.email,pr.username,r.id AS refund_id,r.provider_refund_id,r.provider_reference AS refund_reference,r.status AS refund_status,r.failure_reason FROM payments p JOIN users u ON u.id=p.user_id LEFT JOIN profiles pr ON pr.user_id=p.user_id LEFT JOIN payment_refunds r ON r.payment_id=p.id WHERE p.provider='flutterwave' AND p.purpose='wallet_topup' ORDER BY p.created_at DESC LIMIT 250").all();return json({refunds:rows.results||[]});}
 if(type==="payouts"){const rows=await env.DB.prepare("SELECT r.id,r.user_id,r.source_amount_minor,r.transfer_source_minor,r.service_fee_minor,r.destination_amount_minor,r.destination_currency,r.country_code,r.payout_method,r.bank_name,r.account_name,r.status,r.provider_reference,r.provider_transfer_id,r.failure_reason,r.created_at,u.email,p.username FROM payout_requests r JOIN users u ON u.id=r.user_id LEFT JOIN profiles p ON p.user_id=r.user_id ORDER BY r.created_at DESC LIMIT 300").all();return json({payouts:rows.results||[]});}
 if(type==="pricing"){const rows=await env.DB.prepare("SELECT price_key,label,amount_minor,currency,billing_period,active,updated_at FROM finance_pricing ORDER BY price_key").all();const currencies=await env.DB.prepare("SELECT currency,currency_name,countries_json,minor_unit,active FROM payout_currency_settings ORDER BY currency_name").all();return json({pricing:rows.results||[],currencies:currencies.results||[]});}
 if(type==="withdrawals"){const [rows,currencies,revenue,used,paid]=await Promise.all([env.DB.prepare("SELECT id,source_amount_minor,destination_amount_minor,destination_currency,country_code,bank_name,account_name,status,provider_reference,provider_transfer_id,failure_reason,created_at FROM admin_withdrawals ORDER BY created_at DESC LIMIT 200").all(),env.DB.prepare("SELECT currency,currency_name,minor_unit,active FROM payout_currency_settings WHERE active=1 ORDER BY currency_name").all(),env.DB.prepare("SELECT COALESCE(SUM(platform_cut_minor),0) AS total FROM platform_revenue_entries WHERE currency='USD'").first<any>(),env.DB.prepare("SELECT COALESCE(SUM(source_amount_minor),0) AS total FROM admin_withdrawals WHERE status IN('pending','processing')").first<any>(),env.DB.prepare("SELECT COALESCE(SUM(source_amount_minor),0) AS total FROM admin_withdrawals WHERE status='paid'").first<any>()]);const revenueMinor=Number(revenue?.total||0),reservedMinor=Number(used?.total||0),withdrawnMinor=Number(paid?.total||0);return json({withdrawals:rows.results||[],currencies:currencies.results||[],revenueMinor,reservedMinor,withdrawnMinor,availableMinor:Math.max(0,revenueMinor-reservedMinor-withdrawnMinor),owner:await isOwner(env,user.id)});}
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
 if(["approve_payout","sync_payout","create_withdrawal","send_withdrawal","sync_withdrawal","refund_payment","sync_refund"].includes(action)&&!env.FLW_SECRET_KEY)return json({error:"Flutterwave secret key is not configured."},503);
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
   const reversal=await env.DB.prepare("SELECT id FROM wallet_ledger WHERE idempotency_key=?").bind("payout-reject-refund:"+id).first();
   if(!reversal)return json({error:"Payout was already processed or the wallet refund could not be completed."},409);
   return json({ok:true,status:"rejected",refundedMinor:p.source_amount_minor});
  }
  if(action==="approve_payout"){
   if(p.status!=="pending")return json({error:"This payout is not pending."},409);
   const claim:any=await env.DB.prepare("UPDATE payout_requests SET status='processing',reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(admin.id,id).run();
   if(Number(claim?.meta?.changes??claim?.changes??0)!==1)return json({error:"Payout was already claimed by another admin."},409);
   try{
    const account=await decryptPayoutAccount(env,p.account_ciphertext);
    const transfer=await createPayoutTransfer(env,{accountBank:p.bank_code,accountNumber:account,accountName:p.account_name,amountMinor:p.destination_amount_minor,currency:p.destination_currency,reference:p.provider_reference,country:p.country_code,callbackUrl:new URL(request.url).origin+"/api/payments/flutterwave/transfers-webhook"});
    await env.DB.prepare("UPDATE payout_requests SET provider_transfer_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(transfer.id,id).run();
    if(transfer.status==="SUCCESSFUL"){await env.DB.prepare("UPDATE payout_requests SET status='paid',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(id).run();await env.DB.prepare("INSERT OR IGNORE INTO platform_revenue_entries(id,revenue_type,currency,gross_minor,platform_cut_minor,creator_share_minor,applied_percentage,reference_type,reference_id,idempotency_key,metadata_json) VALUES(?,'payout_fee','USD',?,?,0,100,'payout',?,?,?)").bind(crypto.randomUUID(),p.service_fee_minor,p.service_fee_minor,id,"payout-fee:"+id,'{"source":"creator_payout"}').run();}
    if(transfer.status==="FAILED"){await refundPayout(env,p,admin.id,"Flutterwave reported the transfer failed.");}
    await env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,after_json,reason) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"payout_transfer_submitted","payout",id,JSON.stringify(transfer),reason).run();
    return json({ok:true,status:transfer.status==="SUCCESSFUL"?"paid":transfer.status==="FAILED"?"failed":"processing",transfer});
   }catch(e){await env.DB.prepare("UPDATE payout_requests SET failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind("Transfer submission needs reconciliation: "+(e instanceof Error?e.message:"provider error"),id).run();return json({error:"Transfer submission outcome is uncertain. The request remains reserved for reconciliation; do not submit it again.",status:"processing"},502);}
  }
  if(p.status!=="processing")return json({error:"This payout is not processing."},409);
  try{let transferId=p.provider_transfer_id;if(!transferId){const found=await findPayoutTransferByReference(env,p.provider_reference);if(!found)return json({ok:true,status:"processing",message:"No provider transfer is visible for this reference yet. Funds remain reserved; check again later."});transferId=found.id;await env.DB.prepare("UPDATE payout_requests SET provider_transfer_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(transferId,id).run();}const transfer=await getPayoutTransfer(env,transferId);if(transfer.status==="SUCCESSFUL"){await env.DB.prepare("UPDATE payout_requests SET status='paid',failure_reason=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(id).run();await env.DB.prepare("INSERT OR IGNORE INTO platform_revenue_entries(id,revenue_type,currency,gross_minor,platform_cut_minor,creator_share_minor,applied_percentage,reference_type,reference_id,idempotency_key,metadata_json) VALUES(?,'payout_fee','USD',?,?,0,100,'payout',?,?,?)").bind(crypto.randomUUID(),p.service_fee_minor,p.service_fee_minor,id,"payout-fee:"+id,'{"source":"creator_payout"}').run();return json({ok:true,status:"paid"});}if(transfer.status==="FAILED"||transfer.status==="REVERSED"){await refundPayout(env,p,admin.id,"Flutterwave transfer status: "+transfer.status);return json({ok:true,status:"failed",refunded:true});}return json({ok:true,status:"processing",providerStatus:transfer.status});}catch(e){return json({error:e instanceof Error?e.message:"Could not reconcile transfer."},502);}
 }
 if(action==="create_withdrawal"){
  if(!(await isOwner(env,admin.id)))return json({error:"Only the owner can withdraw platform funds."},403);
  if(!env.PAYOUT_ENCRYPTION_KEY||env.PAYOUT_ENCRYPTION_KEY.length<32)return json({error:"Payout encryption secret is not configured."},503);
  const amount=Number(b?.destinationAmountMinor),currency=String(b?.currency||"").toUpperCase(),country=String(b?.country||"").toUpperCase(),bankCode=String(b?.bankCode||"").trim(),bankName=String(b?.bankName||"").trim(),accountName=String(b?.accountName||"").trim(),accountNumber=String(b?.accountNumber||"").trim();
  if(!Number.isSafeInteger(amount)||amount<=0||!/^[A-Z]{3}$/.test(currency)||!/^[A-Z]{2}$/.test(country)||!bankCode||accountName.length<2||!/^[A-Za-z0-9 -]{6,34}$/.test(accountNumber))return json({error:"Enter valid withdrawal and beneficiary details."},400);
  const enabled=await env.DB.prepare("SELECT countries_json FROM payout_currency_settings WHERE currency=? AND active=1").bind(currency).first<any>();
  if(!enabled)return json({error:"Destination currency is not enabled."},400);
  const countries=JSON.parse(enabled.countries_json||"[]");if(!countries.includes(country)&&!(currency==="EUR"&&countries.includes("SEPA")&&sepaCountries.includes(country)))return json({error:"Country and currency combination is not enabled."},400);
  let quote;try{quote=await quotePayout(env,amount,currency);}catch(e){return json({error:e instanceof Error?e.message:"Could not quote withdrawal."},502);}
  const available=await platformAvailable(env);if(quote.sourceAmountMinor>available)return json({error:"The requested withdrawal exceeds available platform earnings.",availableMinor:available},409);
  const ciphertext=await encryptPayoutAccount(env,accountNumber);
  const id=crypto.randomUUID(),reference="CIRW-"+crypto.randomUUID().replace(/-/g,"").slice(0,24).toUpperCase();
  await env.DB.prepare(`INSERT INTO admin_withdrawals(id,admin_id,source_amount_minor,destination_amount_minor,destination_currency,country_code,bank_code,bank_name,account_name,account_ciphertext,fx_rate,provider_fee_minor,status,provider_reference)
   SELECT ?,?,?,?,?,?,?,?,?,?,?,?,'pending',? WHERE ? <=
    COALESCE((SELECT SUM(platform_cut_minor) FROM platform_revenue_entries WHERE currency='USD'),0)-
    COALESCE((SELECT SUM(source_amount_minor) FROM admin_withdrawals WHERE status IN('pending','processing','paid')),0)`)
   .bind(id,admin.id,quote.sourceAmountMinor,amount,currency,country,bankCode,bankName,accountName,ciphertext,quote.fxRate,quote.providerFeeMinor,reference,quote.sourceAmountMinor).run();
  const saved=await env.DB.prepare("SELECT id FROM admin_withdrawals WHERE id=?").bind(id).first();if(!saved)return json({error:"Available platform earnings changed. Refresh the balance and try again."},409);
  await env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,after_json,reason) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"platform_withdrawal_created","admin_withdrawal",id,JSON.stringify({sourceMinor:quote.sourceAmountMinor,destinationMinor:amount,currency,country,reference}),reason).run();
  return json({ok:true,id,reference,quote,availableMinor:available},201);
 }
 if(action==="send_withdrawal"||action==="sync_withdrawal"){
  if(!(await isOwner(env,admin.id)))return json({error:"Only the owner can manage platform withdrawals."},403);
  const w=await env.DB.prepare("SELECT * FROM admin_withdrawals WHERE id=?").bind(id).first<any>();if(!w)return json({error:"Withdrawal not found."},404);
  if(action==="send_withdrawal"){
   if(w.status!=="pending")return json({error:"Only pending withdrawals can be sent."},409);
   const claim:any=await env.DB.prepare("UPDATE admin_withdrawals SET status='processing',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(id).run();
   if(Number(claim?.meta?.changes??claim?.changes??0)!==1)return json({error:"Withdrawal was already claimed or processed."},409);
   try{const account=await decryptPayoutAccount(env,w.account_ciphertext);const transfer=await createPayoutTransfer(env,{accountBank:w.bank_code,accountNumber:account,accountName:w.account_name,amountMinor:w.destination_amount_minor,currency:w.destination_currency,reference:w.provider_reference,country:w.country_code,callbackUrl:new URL(request.url).origin+"/api/payments/flutterwave/transfers-webhook"});await env.DB.prepare("UPDATE admin_withdrawals SET provider_transfer_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(transfer.id,id).run();if(transfer.status==="SUCCESSFUL")await env.DB.prepare("UPDATE admin_withdrawals SET status='paid',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();if(transfer.status==="FAILED")await env.DB.prepare("UPDATE admin_withdrawals SET status='failed',failure_reason='Flutterwave reported transfer failure',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();await env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,after_json,reason) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"platform_withdrawal_transfer_submitted","admin_withdrawal",id,JSON.stringify(transfer),reason).run();return json({ok:true,status:transfer.status==="SUCCESSFUL"?"paid":transfer.status==="FAILED"?"failed":"processing",transfer});}catch(e){await env.DB.prepare("UPDATE admin_withdrawals SET failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind("Submission outcome uncertain: "+(e instanceof Error?e.message:"provider error"),id).run();return json({error:"Transfer outcome is uncertain; reconcile before retrying.",status:"processing"},502);}
  }
  if(w.status!=="processing")return json({error:"This withdrawal is not processing."},409);
  let transferId=w.provider_transfer_id;if(!transferId){const found=await findPayoutTransferByReference(env,w.provider_reference);if(!found)return json({ok:true,status:"processing",message:"No provider transfer is visible for this reference yet. The platform withdrawal remains reserved."});transferId=found.id;await env.DB.prepare("UPDATE admin_withdrawals SET provider_transfer_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(transferId,id).run();}
  const transfer=await getPayoutTransfer(env,transferId);const status=transfer.status==="SUCCESSFUL"?"paid":["FAILED","REVERSED"].includes(transfer.status)?"failed":"processing";
  await env.DB.prepare("UPDATE admin_withdrawals SET status=?,failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(status,status==="failed"?transfer.status:null,id).run();return json({ok:true,status,providerStatus:transfer.status});
 }
 if(action==="refund_payment"){
  const paymentId=String(b?.paymentId||"");
  const p=await env.DB.prepare("SELECT id,user_id,provider_transaction_id,provider_amount_minor,provider_currency,provider_minor_unit,amount_minor,currency,status,provider_reference FROM payments WHERE id=? AND provider='flutterwave' AND purpose='wallet_topup'").bind(paymentId).first<any>();
  if(!p)return json({error:"Successful Flutterwave wallet payment not found."},404);
  if(p.status!=="successful"||!p.provider_transaction_id||!/^\d+$/.test(String(p.provider_transaction_id)))return json({error:"Only verified successful payments with a stored provider transaction ID can be refunded."},409);
  const existing=await env.DB.prepare("SELECT id FROM payment_refunds WHERE payment_id=?").bind(paymentId).first();if(existing)return json({error:"A refund has already been initiated for this payment."},409);
  const wallet=await env.DB.prepare("SELECT id,balance_minor,frozen FROM wallets WHERE user_id=? AND currency='USD'").bind(p.user_id).first<any>();
  if(!wallet||wallet.frozen||Number(wallet.balance_minor)<Number(p.amount_minor))return json({error:"The customer's available USD wallet balance is insufficient to reverse this top-up. No refund was sent."},409);
  const refundId=crypto.randomUUID(),reference="CIRR-"+crypto.randomUUID().replace(/-/g,"").slice(0,24).toUpperCase(),ledgerId=crypto.randomUUID(),key="payment-refund:"+paymentId;
  await env.DB.batch([
   env.DB.prepare("UPDATE wallets SET balance_minor=balance_minor-?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND frozen=0 AND balance_minor>=?").bind(p.amount_minor,wallet.id,p.amount_minor),
   env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,metadata_json)
    SELECT ?,id,user_id,'payment_refund_reserve','debit',?,balance_minor,'USD','payment',?,?,'{"provider":"flutterwave"}' FROM wallets WHERE id=? AND changes()>0`).bind(ledgerId,p.amount_minor,paymentId,key,wallet.id),
   env.DB.prepare(`INSERT INTO payment_refunds(id,payment_id,user_id,provider_reference,provider_amount_minor,wallet_debit_minor,currency,status,reason,created_by)
    SELECT ?,?,?,?,?,?,?,'processing',?,? WHERE EXISTS(SELECT 1 FROM wallet_ledger WHERE idempotency_key=?)`).bind(refundId,paymentId,p.user_id,reference,p.provider_amount_minor||p.amount_minor,p.amount_minor,p.provider_currency||"USD",reason,admin.id,key),
   env.DB.prepare("UPDATE payments SET status='refund_pending' WHERE id=? AND status='successful' AND EXISTS(SELECT 1 FROM payment_refunds WHERE id=?)").bind(paymentId,refundId),
   env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,after_json,reason) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"payment_refund_reserved","payment",paymentId,JSON.stringify({refundId,walletDebitMinor:p.amount_minor,providerAmountMinor:p.provider_amount_minor,providerCurrency:p.provider_currency}),reason)
  ]);
  const row=await env.DB.prepare("SELECT id FROM payment_refunds WHERE id=?").bind(refundId).first();if(!row)return json({error:"Could not reserve the customer's wallet balance for refund."},409);
  let response:Response;try{response=await fetch("https://api.flutterwave.com/v3/transactions/"+encodeURIComponent(String(p.provider_transaction_id))+"/refund",{method:"POST",headers:{Authorization:"Bearer "+env.FLW_SECRET_KEY,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({amount:Number((Number(p.provider_amount_minor||p.amount_minor)/(10**Number(p.provider_minor_unit??2))).toFixed(Number(p.provider_minor_unit??2))),comments:"Circlo wallet top-up refund "+reference})});}catch{await env.DB.prepare("UPDATE payment_refunds SET status='reconciliation_required',failure_reason='Provider response was not received; verify manually before retrying.',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(refundId).run();return json({error:"Refund submission outcome is uncertain. Wallet funds remain reserved; reconcile the refund before retrying.",refundId},502);}
  const payload=await response.json().catch(()=>null) as any;
  if(!response.ok||payload?.status!=="success"||!payload?.data?.id){await env.DB.prepare("UPDATE payment_refunds SET status='reconciliation_required',failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(payload?.message||"Provider rejected or returned an unreadable refund response.",refundId).run();return json({error:"Flutterwave did not confirm the refund request. Funds remain reserved for reconciliation.",refundId},502);}
  await env.DB.prepare("UPDATE payment_refunds SET provider_refund_id=?,status='processing',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(String(payload.data.id),refundId).run();
  return json({ok:true,refundId,providerRefundId:String(payload.data.id),status:"processing"});
 }
 if(action==="sync_refund"){
  const refundId=String(b?.id||"");const r=await env.DB.prepare("SELECT * FROM payment_refunds WHERE id=?").bind(refundId).first<any>();if(!r||!r.provider_refund_id)return json({error:"Refund record or provider refund ID not found."},404);
  let response:Response;try{response=await fetch("https://api.flutterwave.com/v3/refunds/"+encodeURIComponent(r.provider_refund_id),{headers:{Authorization:"Bearer "+env.FLW_SECRET_KEY,Accept:"application/json"}});}catch{return json({error:"Could not reach Flutterwave to check refund status."},502);}
  const payload=await response.json().catch(()=>null) as any;if(!response.ok||!payload?.id&&!payload?.data?.id)return json({error:payload?.message||"Flutterwave refund status could not be verified."},502);
  const status=String(payload?.status||payload?.data?.status||"").toLowerCase();
  const completed=["completed-bank-transfer","completed-momo","completed-mpgs","completed-offline","completed-preauth","successful","succeeded"].includes(status);
  const failed=["failed","cancelled"].includes(status);
  if(completed){await env.DB.batch([env.DB.prepare("UPDATE payment_refunds SET status='completed',failure_reason=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN('processing','reconciliation_required')").bind(refundId),env.DB.prepare("UPDATE payments SET status='refunded' WHERE id=? AND status='refund_pending'").bind(r.payment_id)]);return json({ok:true,status:"completed"});}
  if(failed){const key="payment-refund-reversal:"+r.payment_id;await env.DB.batch([
   env.DB.prepare("UPDATE payment_refunds SET status='failed',failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN('processing','reconciliation_required')").bind("Flutterwave refund status: "+status,refundId),
   env.DB.prepare("UPDATE wallets SET balance_minor=balance_minor+?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND currency='USD' AND NOT EXISTS(SELECT 1 FROM wallet_ledger WHERE idempotency_key=?)").bind(r.wallet_debit_minor,r.user_id,key),
   env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,metadata_json)
    SELECT ?,id,user_id,'payment_refund_reversal','credit',?,balance_minor,'USD','payment',?,?,'{"reason":"provider_refund_failed"}' FROM wallets WHERE user_id=? AND currency='USD' AND changes()>0`).bind(crypto.randomUUID(),r.wallet_debit_minor,r.payment_id,key,r.user_id),
   env.DB.prepare("UPDATE payments SET status='successful' WHERE id=? AND status='refund_pending'").bind(r.payment_id)
  ]);return json({ok:true,status:"failed",walletRestored:true});}
  return json({ok:true,status:"processing",providerStatus:status});
 }
 if(action==="save_currency"){
  if(!(await isOwner(env,admin.id)))return json({error:"Only the owner can change supported payout destinations."},403);
  const currency=String(b?.currency||"").toUpperCase(),name=String(b?.currencyName||"").trim().slice(0,80),minorUnit=Number(b?.minorUnit??2),countries=Array.isArray(b?.countries)?b.countries.map((x:any)=>String(x).toUpperCase()).filter((x:string)=>/^[A-Z]{2}$/.test(x)||x==="SEPA"):[],active=b?.active===false?0:1;
  if(!/^[A-Z]{3}$/.test(currency)||name.length<2||!Number.isInteger(minorUnit)||minorUnit<0||minorUnit>3||countries.length===0||countries.length>100)return json({error:"Provide an ISO currency, name and one or more two-letter country codes."},400);
  const before=await env.DB.prepare("SELECT * FROM payout_currency_settings WHERE currency=?").bind(currency).first<any>();
  await env.DB.prepare("INSERT INTO payout_currency_settings(currency,currency_name,minor_unit,active,countries_json,updated_by,updated_at) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(currency) DO UPDATE SET currency_name=excluded.currency_name,minor_unit=excluded.minor_unit,active=excluded.active,countries_json=excluded.countries_json,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(currency,name,minorUnit,active,JSON.stringify([...new Set(countries)]),admin.id).run();
  await env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),admin.id,"payout_currency_updated","payout_currency",currency,JSON.stringify(before||{}),JSON.stringify({currency,currency_name:name,minor_unit:minorUnit,active,countries}),reason).run();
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
