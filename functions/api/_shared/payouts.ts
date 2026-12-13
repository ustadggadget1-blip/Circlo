import type { Env } from "./auth";

export type PayoutQuote={sourceAmountMinor:number;destinationAmountMinor:number;destinationCurrency:string;destinationMinorUnit:number;fxRate:number;providerFeeMinor:number};
const isCurrency=(value:string)=>/^[A-Z]{3}$/.test(value);
export const encryptPayoutAccount=async(env:Env,value:string):Promise<string>=>{
 const secret=env.PAYOUT_ENCRYPTION_KEY;
 if(!secret||secret.length<32)throw new Error("PAYOUT_ENCRYPTION_KEY must be configured as a secret of at least 32 characters.");
 const keyBytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));
 const key=await crypto.subtle.importKey("raw",keyBytes,{name:"AES-GCM"},false,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(value));
 const bytes=new Uint8Array(iv.length+encrypted.byteLength);bytes.set(iv);bytes.set(new Uint8Array(encrypted),iv.length);
 return btoa(String.fromCharCode(...bytes));
};
export const decryptPayoutAccount=async(env:Env,value:string):Promise<string>=>{
 const secret=env.PAYOUT_ENCRYPTION_KEY;
 if(!secret||secret.length<32)throw new Error("PAYOUT_ENCRYPTION_KEY is not configured.");
 const raw=Uint8Array.from(atob(value),c=>c.charCodeAt(0)),iv=raw.slice(0,12),cipher=raw.slice(12);
 const keyBytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(secret));
 const key=await crypto.subtle.importKey("raw",keyBytes,{name:"AES-GCM"},false,["decrypt"]);
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv},key,cipher);
 return new TextDecoder().decode(plain);
};
const flw=async(env:Env,path:string,init:RequestInit={}):Promise<any>=>{
 if(!env.FLW_SECRET_KEY)throw new Error("Flutterwave secret key is not configured.");
 const r=await fetch("https://api.flutterwave.com"+path,{...init,headers:{Authorization:"Bearer "+env.FLW_SECRET_KEY,Accept:"application/json","Content-Type":"application/json",...(init.headers||{})}});
 const data=await r.json().catch(()=>null);
 if(!r.ok||data?.status!=="success")throw new Error(data?.message||"Flutterwave request failed.");
 return data.data;
};
export const quotePayout=async(env:Env,destinationAmountMinor:number,currency:string):Promise<PayoutQuote>=>{
 if(!Number.isSafeInteger(destinationAmountMinor)||destinationAmountMinor<1||!isCurrency(currency))throw new Error("Invalid payout amount or currency.");
 const unit=await env.DB.prepare("SELECT minor_unit FROM payout_currency_settings WHERE currency=? AND active=1").bind(currency).first<any>();
 if(!unit)throw new Error("Destination currency is not enabled.");
 const minorUnit=Number(unit.minor_unit??2),scale=10**minorUnit;
 const amount=destinationAmountMinor/scale;
 const feeData=await flw(env,`/v3/transfers/fee?amount=${encodeURIComponent(String(amount))}&currency=${encodeURIComponent(currency)}&type=account`);
 const feeRaw=Array.isArray(feeData)?Number(feeData[0]?.fee||0):Number(feeData?.fee||0);
 const feeMinor=Math.max(0,Math.round(feeRaw*scale));
 const grossDestMinor=destinationAmountMinor+feeMinor;
 const rateData=await flw(env,`/v3/transfers/rates?amount=${encodeURIComponent((grossDestMinor/scale).toFixed(minorUnit))}&destination_currency=${encodeURIComponent(currency)}&source_currency=USD`);
 const rate=Number(rateData?.rate),sourceAmount=Number(rateData?.source?.amount);
 if(!Number.isFinite(rate)||rate<=0||!Number.isFinite(sourceAmount)||sourceAmount<=0)throw new Error("Flutterwave did not return a valid FX quote.");
 return {sourceAmountMinor:Math.ceil(sourceAmount*100),destinationAmountMinor,destinationCurrency:currency,destinationMinorUnit:minorUnit,fxRate:rate,providerFeeMinor:feeMinor};
};
export const createPayoutTransfer=async(env:Env,input:{accountBank:string;accountNumber:string;accountName:string;amountMinor:number;currency:string;reference:string;country:string;callbackUrl?:string}):Promise<{id:string;status:string;reference:string}>=>{
 const unit=await env.DB.prepare("SELECT minor_unit FROM payout_currency_settings WHERE currency=? AND active=1").bind(input.currency).first<any>();
 if(!unit)throw new Error("Destination currency is not enabled.");
 const scale=10**Number(unit.minor_unit??2);
 const data=await flw(env,"/v3/transfers",{method:"POST",body:JSON.stringify({
  account_bank:input.accountBank,account_number:input.accountNumber,amount:Number((input.amountMinor/scale).toFixed(Number(unit.minor_unit??2))),
  currency:input.currency,debit_currency:"USD",beneficiary_name:input.accountName,reference:input.reference,
  narration:"Circlo creator payout",callback_url:input.callbackUrl,meta:[{beneficiary_country:input.country,transfer_purpose:"Creator earnings payout"}]
 })});
 return {id:String(data?.id||""),status:String(data?.status||"NEW").toUpperCase(),reference:String(data?.reference||input.reference)};
};
export const getPayoutTransfer=async(env:Env,id:string):Promise<{id:string;status:string}>=>{
 const data=await flw(env,`/v3/transfers/${encodeURIComponent(id)}`);
 return {id:String(data?.id||id),status:String(data?.status||"").toUpperCase()};
};

export const findPayoutTransferByReference=async(env:Env,reference:string):Promise<{id:string;status:string}|null>=>{
 const data=await flw(env,`/v3/transfers?reference=${encodeURIComponent(reference)}&page=1&page_size=5`);
 const rows=Array.isArray(data)?data:Array.isArray(data?.data)?data.data:[];
 const match=rows.find((x:any)=>String(x.reference||"")===reference);
 return match?{id:String(match.id||""),status:String(match.status||"").toUpperCase()}:null;
};
