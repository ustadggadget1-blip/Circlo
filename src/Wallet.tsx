import {useEffect,useState} from "react";

type WalletData={
 wallet?:{currency:string;balance_minor:number;frozen?:number};
 ledger?:{id:string;transaction_type:string;direction:string;amount_minor:number;balance_after_minor:number;currency:string;created_at:string}[];
 payouts?:{id:string;status:string;source_amount_minor:number;destination_amount_minor:number;destination_currency:string;created_at:string}[];
 pricing?:{price_key:string;amount_minor:number;currency:string}[];
};
export default function Wallet({onBack}:{onBack:()=>void}){
 const [data,setData]=useState<WalletData|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 useEffect(()=>{let live=true;void fetch("/api/wallet/payouts",{credentials:"same-origin"}).then(async response=>{const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||"Wallet could not be loaded.");return body as WalletData;}).then(result=>{if(live)setData(result);}).catch(reason=>{if(live)setError(reason instanceof Error?reason.message:"Wallet could not be loaded.");}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[]);
 const money=(minor:number,currency="USD")=>(minor/100).toLocaleString("en-US",{style:"currency",currency});
 return <section className="section-stack wallet-page">
  <header className="wallet-heading"><button type="button" aria-label="Back to Menu" onClick={onBack}>←</button><h1>Wallet and monetization</h1></header>
  {loading&&<div className="section-card">Loading your wallet…</div>}
  {error&&<div className="section-card" role="alert"><strong>Wallet unavailable</strong><p>{error}</p></div>}
  {!loading&&data&&<>
   <section className="section-card wallet-balance-card"><span>Coin and wallet balance</span><strong>{money(Number(data.wallet?.balance_minor||0),data.wallet?.currency||"USD")}</strong><small>USD wallet balance</small><div className="wallet-actions"><button type="button" onClick={()=>setError("Coin purchases coming soon. Flutterwave checkout is intentionally paused.")}>Buy coins</button><button type="button" className="secondary" onClick={()=>setError("Daily rewards are not enabled yet. No reward was claimed.")}>Claim daily reward</button></div></section>
   <section className="section-card"><h2>Creator programme</h2><p>Creator eligibility and applications are not yet connected to the server. No approval status is assumed.</p></section>
   <section className="section-card"><h2>Recent activity</h2>{!data.ledger?.length?<p className="muted">No wallet activity yet.</p>:data.ledger.map(item=><div className="wallet-ledger-row" key={item.id}><span><strong>{item.transaction_type.replaceAll("_"," ")}</strong><small>{new Date(item.created_at).toLocaleString()}</small></span><b>{item.direction==="credit"?"+":"−"}{money(item.amount_minor,item.currency)}</b></div>)}</section>
   <section className="section-card"><h2>Payouts</h2>{!data.payouts?.length?<p className="muted">No payout requests yet.</p>:data.payouts.map(item=><div className="wallet-ledger-row" key={item.id}><span><strong>{item.status}</strong><small>{new Date(item.created_at).toLocaleDateString()}</small></span><b>{money(item.destination_amount_minor,item.destination_currency)}</b></div>)}</section>
   <section className="section-card"><h2>Other Wallet features</h2><p>Gifts, subscriptions, boosts and ads, coin packs, and daily rewards still need their server-backed workflows. They are not represented as active until those workflows are implemented.</p></section>
  </>}
 </section>;
}
