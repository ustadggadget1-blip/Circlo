import {json,type PagesContext} from "../../_shared/auth";
import {getPayoutTransfer} from "../../_shared/payouts";
const equal=(a:string,b:string)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const complete=["SUCCESSFUL","COMPLETED"];
const failed=["FAILED","REVERSED"];
const finalizeCreator=async(env:any,p:any,status:string)=>{
 if(p.status!=="processing")return;
 if(complete.includes(status)){
  await env.DB.batch([
   env.DB.prepare("UPDATE payout_requests SET status='paid',failure_reason=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(p.id),
   env.DB.prepare("INSERT OR IGNORE INTO platform_revenue_entries(id,revenue_type,currency,gross_minor,platform_cut_minor,creator_share_minor,applied_percentage,reference_type,reference_id,idempotency_key,metadata_json) VALUES(?,'payout_fee','USD',?,?,0,100,'payout',?,?,?)").bind(crypto.randomUUID(),p.service_fee_minor,p.service_fee_minor,p.id,"payout-fee:"+p.id,'{"source":"creator_payout"}')
  ]);
  return;
 }
 if(failed.includes(status)){
  const key="payout-provider-refund:"+p.id;
  await env.DB.batch([
   env.DB.prepare("UPDATE payout_requests SET status='failed',failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind("Flutterwave transfer status: "+status,p.id),
   env.DB.prepare("UPDATE wallets SET balance_minor=balance_minor+?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND EXISTS(SELECT 1 FROM payout_requests WHERE id=? AND status='failed') AND NOT EXISTS(SELECT 1 FROM wallet_ledger WHERE idempotency_key=?)").bind(p.source_amount_minor,p.source_wallet_id,p.id,key),
   env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,metadata_json)
    SELECT ?,id,user_id,'payout_refund','credit',?,balance_minor,'USD','payout',?,?,'{"provider":"flutterwave"}' FROM wallets WHERE id=? AND EXISTS(SELECT 1 FROM payout_requests WHERE id=? AND status='failed') AND changes()>0`).bind(crypto.randomUUID(),p.source_amount_minor,p.id,key,p.source_wallet_id,p.id)
  ]);
 }
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 const expected=env.FLW_SECRET_HASH||"",received=request.headers.get("verif-hash")||"";
 if(!expected||!received||!equal(expected,received))return json({error:"Invalid webhook signature."},401);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid webhook payload."},400);}
 if(!String(body?.event||"").toLowerCase().startsWith("transfer."))return json({ok:true,ignored:true});
 const id=String(body?.data?.id||""),reference=String(body?.data?.reference||"");
 if(!/^\d+$/.test(id)||!reference)return json({error:"Missing transfer ID or reference."},400);
 let transfer;try{transfer=await getPayoutTransfer(env,id);}catch{return json({error:"Could not verify transfer with Flutterwave."},502);}
 const [p,w]=await Promise.all([
  env.DB.prepare("SELECT * FROM payout_requests WHERE provider_reference=?").bind(reference).first<any>(),
  env.DB.prepare("SELECT * FROM admin_withdrawals WHERE provider_reference=?").bind(reference).first<any>()
 ]);
 if(p){await finalizeCreator(env,p,transfer.status);return json({ok:true,transferStatus:transfer.status});}
 if(w){if(complete.includes(transfer.status))await env.DB.prepare("UPDATE admin_withdrawals SET status='paid',failure_reason=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind(w.id).run();else if(failed.includes(transfer.status))await env.DB.prepare("UPDATE admin_withdrawals SET status='failed',failure_reason=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='processing'").bind("Flutterwave transfer status: "+transfer.status,w.id).run();return json({ok:true,transferStatus:transfer.status});}
 return json({ok:true,ignored:true});
};
