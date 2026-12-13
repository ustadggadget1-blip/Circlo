import {getAuthUser,json,rateLimit,sameOrigin,type PagesContext} from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to add funds."},401);
 if(!(await rateLimit(request,env,"wallet_topup_checkout",5)))return json({error:"Too many payment attempts. Try again later."},429);
 if(!env.FLW_SECRET_KEY)return json({error:"Wallet funding is not configured yet. Add Flutterwave credentials after setup."},503);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const providerAmountMinor=body?.amountMinor,currency=String(body?.currency||"USD").toUpperCase();
 if(!Number.isSafeInteger(providerAmountMinor)||providerAmountMinor<=0||!/^[A-Z]{3}$/.test(currency))return json({error:"Enter a valid amount and currency."},400);
 const [minRow,maxRow,enabled]=await Promise.all([
  env.DB.prepare("SELECT amount_minor FROM finance_pricing WHERE price_key='wallet_topup_min' AND active=1").first<any>(),
  env.DB.prepare("SELECT amount_minor FROM finance_pricing WHERE price_key='wallet_topup_max' AND active=1").first<any>(),
  env.DB.prepare("SELECT minor_unit FROM payout_currency_settings WHERE currency=? AND active=1").bind(currency).first<any>()
 ]);
 if(!enabled)return json({error:"This currency is not enabled for wallet funding."},400);
 const minorUnit=Number(enabled.minor_unit??2),scale=10**minorUnit;
 // Flutterwave v3 hosted checkout and transfer-rate schemas accept integer major-unit amounts.
 // Reject fractional major units instead of sending a decimal that the provider may reject or misinterpret.
 if(!Number.isInteger(minorUnit)||minorUnit<0||minorUnit>3||providerAmountMinor%scale!==0){
  return json({error:"Flutterwave checkout currently supports whole-unit amounts only for this currency. Please enter a whole number."},400);
 }
 const providerAmountMajor=providerAmountMinor/scale;
 if(!Number.isSafeInteger(providerAmountMajor)||providerAmountMajor>2147483647)return json({error:"The requested amount is outside Flutterwave's supported range."},400);
 let walletCreditMinor=providerAmountMinor,rate=1;
 if(currency!=="USD"){
  let response:Response;try{response=await fetch("https://api.flutterwave.com/v3/transfers/rates?amount="+encodeURIComponent(String(providerAmountMajor))+"&destination_currency="+encodeURIComponent(currency)+"&source_currency=USD",{headers:{Authorization:"Bearer "+env.FLW_SECRET_KEY,Accept:"application/json"}});}catch{return json({error:"Could not retrieve a live exchange rate. No payment was created."},502);}
  const result=await response.json().catch(()=>null) as any,sourceAmount=Number(result?.data?.source?.amount),fxRate=Number(result?.data?.rate);
  if(!response.ok||result?.status!=="success"||!Number.isFinite(sourceAmount)||sourceAmount<=0||!Number.isFinite(fxRate)||fxRate<=0||String(result?.data?.source?.currency||"").toUpperCase()!=="USD"||String(result?.data?.destination?.currency||"").toUpperCase()!==currency||Number(result?.data?.destination?.amount)!==providerAmountMajor)return json({error:result?.message||"Flutterwave did not return a matching FX quote."},502);
  walletCreditMinor=Math.floor(sourceAmount*100);rate=fxRate;
 }
 const min=Number(minRow?.amount_minor??500),max=Number(maxRow?.amount_minor??1000000);
 if(!Number.isSafeInteger(walletCreditMinor)||walletCreditMinor<min||walletCreditMinor>max)return json({error:"The USD wallet value for this top-up must be between "+(min/100).toFixed(2)+" and "+(max/100).toFixed(2)+" USD. Adjust the amount or contact support."},400);
 await env.DB.prepare("INSERT OR IGNORE INTO wallets(id,user_id,currency,balance_minor) VALUES(?,?,'USD',0)").bind(crypto.randomUUID(),user.id).run();
 const wallet=await env.DB.prepare("SELECT id,currency,frozen FROM wallets WHERE user_id=?").bind(user.id).first<any>();
 if(!wallet||wallet.currency!=="USD"||wallet.frozen)return json({error:"Your USD wallet is unavailable or frozen."},409);
 const txRef="CIR-"+crypto.randomUUID(),paymentId=crypto.randomUUID(),amount=String(providerAmountMajor),origin=new URL(request.url).origin;
 await env.DB.prepare("INSERT INTO payments(id,user_id,provider,provider_reference,purpose,amount_minor,currency,status,provider_amount_minor,provider_currency,provider_minor_unit,fx_rate) VALUES(?,?,'flutterwave',?,'wallet_topup',?,'USD','pending',?,?,?,?)")
  .bind(paymentId,user.id,txRef,walletCreditMinor,providerAmountMinor,currency,minorUnit,rate).run();
 let response:Response;try{response=await fetch("https://api.flutterwave.com/v3/payments",{method:"POST",headers:{Authorization:"Bearer "+env.FLW_SECRET_KEY,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({tx_ref:txRef,amount:Number(amount),currency,redirect_url:origin+"/ads-manager?payment=flutterwave",customer:{email:user.email,name:user.display_name||user.username},customizations:{title:"Circlo Wallet",description:"Wallet top-up ("+currency+")"},meta:{payment_id:paymentId,user_id:user.id,purpose:"wallet_topup",wallet_currency:"USD",wallet_credit_minor:walletCreditMinor,fx_rate:rate}})});}catch{await env.DB.prepare("UPDATE payments SET status='failed' WHERE id=? AND status='pending'").bind(paymentId).run();return json({error:"Flutterwave could not be reached. No wallet funds were added."},502);}
 const result=await response.json().catch(()=>null) as any,checkoutUrl=result?.data?.link;
 if(!response.ok||result?.status!=="success"||typeof checkoutUrl!=="string"||!checkoutUrl.startsWith("https://checkout.flutterwave.com/")){await env.DB.prepare("UPDATE payments SET status='failed' WHERE id=? AND status='pending'").bind(paymentId).run();return json({error:"Flutterwave could not create checkout. No wallet funds were added."},502);}
 return json({ok:true,checkoutUrl,txRef,chargedAmount:amount,chargedCurrency:currency,walletCreditMinor,walletCurrency:"USD",fxRate:rate},201);
};
