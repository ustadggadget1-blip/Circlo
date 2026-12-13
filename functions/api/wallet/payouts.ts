import {getAuthUser,json,rateLimit,sameOrigin,type PagesContext} from "../_shared/auth";
import {encryptPayoutAccount,quotePayout} from "../_shared/payouts";

const sepa=["AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU","IS","IE","IT","LV","LI","LT","LU","MT","MC","NL","NO","PL","PT","RO","SM","SK","SI","ES","SE","CH"];
const allowed=async(env:any,country:string,currency:string)=>{
 const row=await env.DB.prepare("SELECT countries_json FROM payout_currency_settings WHERE currency=? AND active=1").bind(currency).first<any>();
 if(!row)return false;
 const countries=JSON.parse(row.countries_json||"[]") as string[];
 return countries.includes(country)||(currency==="EUR"&&countries.includes("SEPA")&&sepa.includes(country));
};
const serviceFee=async(env:any,sourceMinor:number)=>{
 const row=await env.DB.prepare("SELECT amount_minor FROM finance_pricing WHERE price_key='payout_fee_percent' AND active=1").first<any>();
 const bps=Number(row?.amount_minor??150);
 return Math.ceil(sourceMinor*bps/10000);
};
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view your wallet."},401);
 await env.DB.prepare("INSERT OR IGNORE INTO wallets(id,user_id,currency,balance_minor) VALUES(?,?,'USD',0)").bind(crypto.randomUUID(),user.id).run();
 const [wallet,payouts,currencies,pricing,ledger]=await Promise.all([
  env.DB.prepare("SELECT id,currency,balance_minor,frozen FROM wallets WHERE user_id=?").bind(user.id).first<any>(),
  env.DB.prepare("SELECT id,source_amount_minor,transfer_source_minor,service_fee_minor,destination_amount_minor,destination_currency,country_code,payout_method,bank_name,account_name,status,provider_reference,failure_reason,created_at,updated_at FROM payout_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all(),
  env.DB.prepare("SELECT currency,currency_name,countries_json,minor_unit FROM payout_currency_settings WHERE active=1 ORDER BY currency_name").all(),
  env.DB.prepare("SELECT price_key,amount_minor,currency,billing_period,active FROM finance_pricing WHERE price_key IN('payout_min','payout_fee_percent','wallet_topup_min','wallet_topup_max','paid_verification')").all(),
  env.DB.prepare("SELECT id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,created_at FROM wallet_ledger WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all()
 ]);
 return json({wallet,payouts:payouts.results||[],currencies:currencies.results||[],pricing:pricing.results||[],ledger:ledger.results||[]});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to request a payout."},401);
 if(!(await rateLimit(request,env,"wallet_payout_request",5)))return json({error:"Too many payout attempts. Try again later."},429);
 if(!env.FLW_SECRET_KEY)return json({error:"Flutterwave transfers are not configured yet."},503);
 if(!env.PAYOUT_ENCRYPTION_KEY||env.PAYOUT_ENCRYPTION_KEY.length<32)return json({error:"Payout encryption is not configured. Add PAYOUT_ENCRYPTION_KEY in Cloudflare secrets."},503);
 let b:any;try{b=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const action=b?.action==="quote"?"quote":"request";
 const currency=String(b?.currency||"").toUpperCase(),country=String(b?.country||"").toUpperCase();
 const destinationAmountMinor=Number(b?.destinationAmountMinor);
 const bankCode=String(b?.bankCode||"").trim().slice(0,40),bankName=String(b?.bankName||"").trim().slice(0,120);
 const accountName=String(b?.accountName||"").trim().slice(0,120),accountNumber=String(b?.accountNumber||"").trim();
 if(!/^[A-Z]{2}$/.test(country)||!/^[A-Z]{3}$/.test(currency)||!Number.isSafeInteger(destinationAmountMinor)||destinationAmountMinor<=0||!bankCode||!accountName||accountName.length<2||!/^[A-Za-z0-9 -]{6,34}$/.test(accountNumber))return json({error:"Enter a valid country, supported currency, payout amount, bank code and beneficiary details."},400);
 if(!(await allowed(env,country,currency)))return json({error:"This country and payout currency are not enabled. Choose a supported destination."},400);
 let quote;try{quote=await quotePayout(env,destinationAmountMinor,currency);}catch(e){return json({error:e instanceof Error?e.message:"Could not obtain a live Flutterwave payout quote."},502);}
 const fee=await serviceFee(env,quote.sourceAmountMinor),total=quote.sourceAmountMinor+fee;
 const min=await env.DB.prepare("SELECT amount_minor FROM finance_pricing WHERE price_key='payout_min' AND active=1").first<any>();
 if(action==="quote")return json({quote:{...quote,serviceFeeMinor:fee,totalDebitMinor:total,minimumSourceMinor:Number(min?.amount_minor||1000),sourceCurrency:"USD"}});
 if(quote.sourceAmountMinor<Number(min?.amount_minor||1000))return json({error:"The payout amount is below the configured minimum."},400);
 const wallet=await env.DB.prepare("SELECT id,balance_minor,frozen FROM wallets WHERE user_id=? AND currency='USD'").bind(user.id).first<any>();
 if(!wallet||wallet.frozen||Number(wallet.balance_minor)<total)return json({error:"Your available USD wallet balance is insufficient or frozen."},409);
 const id=crypto.randomUUID(),reference="CIRP-"+crypto.randomUUID().replace(/-/g,"").slice(0,24).toUpperCase();
 let ciphertext:string;try{ciphertext=await encryptPayoutAccount(env,accountNumber);}catch(e){return json({error:e instanceof Error?e.message:"Could not secure beneficiary details."},503);}
 const ledgerId=crypto.randomUUID(),key="payout-request:"+id;
 await env.DB.batch([
  env.DB.prepare("UPDATE wallets SET balance_minor=balance_minor-?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND frozen=0 AND balance_minor>=?").bind(total,wallet.id,total),
  env.DB.prepare(`INSERT INTO wallet_ledger(id,wallet_id,user_id,transaction_type,direction,amount_minor,balance_after_minor,currency,reference_type,reference_id,idempotency_key,metadata_json)
   SELECT ?,id,user_id,'payout_reserve','debit',?,balance_minor,'USD','payout',?,?,'{"provider":"flutterwave"}' FROM wallets WHERE id=? AND changes()>0`).bind(ledgerId,total,id,key,wallet.id),
  env.DB.prepare(`INSERT INTO payout_requests(id,user_id,source_wallet_id,source_amount_minor,transfer_source_minor,service_fee_minor,source_currency,destination_amount_minor,destination_currency,country_code,payout_method,bank_code,bank_name,account_name,account_ciphertext,fx_rate,provider_fee_minor,status,provider_reference)
   SELECT ?,?,?,?,?,?,'USD',?,?,?,?,?,?,?,?,?,?,'pending',? WHERE EXISTS(SELECT 1 FROM wallet_ledger WHERE idempotency_key=?)`)
   .bind(id,user.id,wallet.id,total,quote.sourceAmountMinor,fee,destinationAmountMinor,currency,country,"bank",bankCode,bankName,accountName,ciphertext,quote.fxRate,quote.providerFeeMinor,reference,key)
 ]);
 const saved=await env.DB.prepare("SELECT id,status,source_amount_minor,destination_amount_minor,destination_currency,provider_reference FROM payout_requests WHERE id=? AND user_id=?").bind(id,user.id).first<any>();
 if(!saved)return json({error:"The payout could not be reserved. Your wallet balance was not changed."},409);
 return json({ok:true,payout:saved,message:"Payout request submitted for admin review."},201);
};
