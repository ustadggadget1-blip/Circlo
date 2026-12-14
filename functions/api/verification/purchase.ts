import {getAuthUser,json,rateLimit,sameOrigin,type PagesContext} from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to purchase verification."},401);
 if(!(await rateLimit(request,env,"paid_verification_checkout",3)))return json({error:"Too many verification checkout attempts."},429);
 if(!env.FLW_SECRET_KEY)return json({error:"Flutterwave checkout is not configured yet."},503);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const currency=String(body?.currency||"USD").toUpperCase();
 if(!/^[A-Z]{3}$/.test(currency))return json({error:"Choose a valid payment currency."},400);
 const [price,unit,profile,pending]=await Promise.all([
  env.DB.prepare("SELECT amount_minor FROM finance_pricing WHERE price_key='paid_verification' AND active=1").first<any>(),
  env.DB.prepare("SELECT minor_unit FROM payout_currency_settings WHERE currency=? AND active=1").bind(currency).first<any>(),
  env.DB.prepare("SELECT verified,verified_until,verified_source FROM users WHERE id=?").bind(user.id).first<any>(),
  env.DB.prepare("SELECT id FROM payments WHERE user_id=? AND purpose='paid_verification' AND status='pending' AND created_at>datetime('now','-1 hour') LIMIT 1").bind(user.id).first<any>()
 ]);
 if(!price||Number(price.amount_minor)<=0)return json({error:"Paid verification is not currently available."},409);
 if(!unit)return json({error:"This payment currency is not enabled."},400);
 if(profile?.verified===1&&profile?.verified_source==="paid_subscription"&&(!profile.verified_until||new Date(profile.verified_until).getTime()>Date.now()))return json({error:"This account already has active paid verification."},409);
 if(pending)return json({error:"A paid verification checkout is already pending. Complete it or wait for it to expire."},409);
 const usdMinor=Number(price.amount_minor),minorUnit=Number(unit.minor_unit??2),scale=10**minorUnit;
 let providerMinor=usdMinor,rate=1;
 if(currency!=="USD"){
  let response:Response;try{response=await fetch("https://api.flutterwave.com/v3/transfers/rates?amount="+encodeURIComponent((usdMinor/100).toFixed(2))+"&source_currency="+encodeURIComponent(currency)+"&destination_currency=USD",{headers:{Authorization:"Bearer "+env.FLW_SECRET_KEY,Accept:"application/json"}});}catch{return json({error:"Could not obtain a live verification price quote."},502);}
  const payload=await response.json().catch(()=>null) as any,sourceAmount=Number(payload?.data?.source?.amount),fx=Number(payload?.data?.rate);
  if(!response.ok||payload?.status!=="success"||!Number.isFinite(sourceAmount)||sourceAmount<=0||!Number.isFinite(fx)||fx<=0)return json({error:payload?.message||"Flutterwave did not return a valid currency quote."},502);
  providerMinor=Math.ceil(sourceAmount*scale);rate=fx;
 }
 const paymentId=crypto.randomUUID(),txRef="CIRV-"+crypto.randomUUID().replace(/-/g,"").slice(0,24).toUpperCase(),origin=new URL(request.url).origin;
 await env.DB.prepare("INSERT INTO payments(id,user_id,provider,provider_reference,purpose,amount_minor,currency,status,provider_amount_minor,provider_currency,provider_minor_unit,fx_rate) VALUES(?,?,'flutterwave',?,'paid_verification',?,'USD','pending',?,?,?,?)")
  .bind(paymentId,user.id,txRef,usdMinor,providerMinor,currency,minorUnit,rate).run();
 let response:Response;try{response=await fetch("https://api.flutterwave.com/v3/payments",{method:"POST",headers:{Authorization:"Bearer "+env.FLW_SECRET_KEY,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({tx_ref:txRef,amount:Number((providerMinor/scale).toFixed(minorUnit)),currency,redirect_url:origin+"/ads-manager?payment=flutterwave&purpose=paid_verification",customer:{email:user.email,name:user.display_name||user.username},customizations:{title:"Circlo Paid Verification",description:"One year of paid verification"},meta:{payment_id:paymentId,user_id:user.id,purpose:"paid_verification",verification_term_days:365,usd_price_minor:usdMinor}})});}catch{await env.DB.prepare("UPDATE payments SET status='failed' WHERE id=? AND status='pending'").bind(paymentId).run();return json({error:"Flutterwave could not be reached. No verification was granted."},502);}
 const payload=await response.json().catch(()=>null) as any,checkout=payload?.data?.link;
 if(!response.ok||payload?.status!=="success"||typeof checkout!=="string"||!checkout.startsWith("https://checkout.flutterwave.com/")){await env.DB.prepare("UPDATE payments SET status='failed' WHERE id=? AND status='pending'").bind(paymentId).run();return json({error:"Flutterwave could not create checkout."},502);}
 return json({ok:true,checkoutUrl:checkout,txRef,currency,amountMinor:providerMinor,minorUnit,usdPriceMinor:usdMinor,fxRate:rate},201);
};
