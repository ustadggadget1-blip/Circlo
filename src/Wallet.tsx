import {useCallback,useEffect,useState} from "react";

type WalletData={
 wallet?:{currency:string;balance_minor:number;frozen?:number};
 ledger?:{id:string;transaction_type:string;direction:string;amount_minor:number;balance_after_minor:number;currency:string;created_at:string}[];
 payouts?:{id:string;status:string;source_amount_minor:number;destination_amount_minor:number;destination_currency:string;created_at:string}[];
 currencies?:{currency:string;currency_name:string;minor_unit:number}[];
 pricing?:{price_key:string;amount_minor:number;currency:string;billing_period?:string;active?:number}[];
};
function formatMoney(minor:number,currency:string,minorUnit=2){
 const amount=minor/Math.pow(10,minorUnit);
 try{return new Intl.NumberFormat(undefined,{style:"currency",currency,minimumFractionDigits:minorUnit,maximumFractionDigits:minorUnit}).format(amount);}
 catch{return currency+" "+amount.toFixed(minorUnit);}
}
export default function Wallet({onBack}:{onBack:()=>void}){
 const [data,setData]=useState<WalletData|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const response=await fetch("/api/wallet/payouts",{credentials:"same-origin",headers:{Accept:"application/json"}});
   const body=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(body.error||"Wallet could not be loaded.");
   setData(body as WalletData);
  }catch(reason){setError(reason instanceof Error?reason.message:"Wallet could not be loaded.");}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();},[load]);
 const unit=(currency:string)=>data?.currencies?.find(item=>item.currency===currency)?.minor_unit??2;
 const money=(minor:number,currency="USD")=>formatMoney(minor,currency,unit(currency));
 const labels:Record<string,string>={wallet_topup_min:"Minimum coin purchase",wallet_topup_max:"Maximum coin purchase",payout_min:"Minimum payout",payout_fee_percent:"Payout service fee",paid_verification:"Paid verification",creator_subscription_default:"Creator subscription",paid_group_default:"Group membership",pay_to_view_default:"Pay to view",boost_default:"Boost",tip_min:"Minimum gift"};
 return <section className="section-stack wallet-page">
  <header className="wallet-heading"><button type="button" aria-label="Back to Menu" onClick={onBack}>←</button><h1>Wallet and monetization</h1><button type="button" className="wallet-refresh" onClick={()=>void load()} disabled={loading} aria-label="Refresh wallet">↻</button></header>
  {loading&&<div className="section-card" role="status">Loading your wallet…</div>}
  {error&&<div className="section-card" role="alert"><strong>Wallet unavailable</strong><p>{error}</p><button type="button" className="wallet-inline-action" onClick={()=>void load()} disabled={loading}>Try again</button></div>}
  {!loading&&data&&<>
   <section className="section-card wallet-balance-card"><span>Available wallet balance</span><strong>{money(Number(data.wallet?.balance_minor||0),data.wallet?.currency||"USD")}</strong><small>{data.wallet?.frozen?"Withdrawals are currently frozen.":"Your balance is read from the Circlo server."}</small><div className="wallet-actions"><button type="button" onClick={()=>setNotice("Coin purchases are coming soon. Flutterwave checkout is paused as requested; no payment has been started.")}>Buy coins</button><button type="button" className="secondary" onClick={()=>setNotice("Daily rewards are not enabled yet. No reward has been claimed.")}>Claim daily reward</button></div></section>
   {notice&&<div className="section-card wallet-notice" role="status"><span>{notice}</span><button type="button" aria-label="Dismiss notice" onClick={()=>setNotice("")}>×</button></div>}
   <section className="section-card"><h2>Creator programme</h2><p>Creator eligibility, applications and approval status are not yet provided by the server. This page does not assume that an account is eligible or approved.</p></section>
   <section className="section-card"><h2>Recent activity</h2>{!data.ledger?.length?<p className="muted">No wallet activity yet.</p>:data.ledger.map(item=><div className="wallet-ledger-row" key={item.id}><span><strong>{item.transaction_type.replaceAll("_"," ")}</strong><small>{new Date(item.created_at).toLocaleString()}</small></span><b>{item.direction==="credit"?"+":"−"}{money(item.amount_minor,item.currency)}</b></div>)}</section>
   <section className="section-card"><h2>Payouts</h2>{!data.payouts?.length?<p className="muted">No payout requests yet.</p>:data.payouts.map(item=><div className="wallet-ledger-row" key={item.id}><span><strong>{item.status.replaceAll("_"," ")}</strong><small>{new Date(item.created_at).toLocaleString()} · Debited {money(item.source_amount_minor,"USD")}</small></span><b>{money(item.destination_amount_minor,item.destination_currency)}</b></div>)}</section>
   <section className="section-card"><h2>Available pricing</h2>{!data.pricing?.filter(item=>item.active!==0).length?<p className="muted">No active pricing is available.</p>:data.pricing?.filter(item=>item.active!==0).map(item=><div className="wallet-ledger-row" key={item.price_key}><span><strong>{labels[item.price_key]||item.price_key.replaceAll("_"," ")}</strong><small>{item.billing_period?.replaceAll("_"," ")||"one time"}</small></span><b>{item.price_key==="payout_fee_percent"?(item.amount_minor/100).toFixed(2)+"%":money(item.amount_minor,item.currency)}</b></div>)}</section>
   <section className="section-card"><h2>Other Wallet features</h2><p>Gifts, subscriptions, boosts and ads, coin packs, and daily rewards are not enabled here until their server-side workflows are implemented. No coin purchase or reward can be completed from this page yet.</p></section>
  </>}
 </section>;
}
