import {getAuthUser,json,rateLimit,type PagesContext} from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!env.FLW_SECRET_KEY)return json({error:"Flutterwave is not configured."},503);
 const country=new URL(request.url).searchParams.get("country")||"";
 if(!/^[A-Z]{2}$/.test(country))return json({error:"Provide a valid two-letter country code."},400);
 if(!(await rateLimit(request,env,"payout_bank_lookup",30)))return json({error:"Too many bank lookups."},429);
 const response=await fetch("https://api.flutterwave.com/v3/banks/"+encodeURIComponent(country),{headers:{Authorization:"Bearer "+env.FLW_SECRET_KEY,Accept:"application/json"}});
 const payload=await response.json().catch(()=>null) as any;
 if(!response.ok||payload?.status!=="success")return json({error:payload?.message||"Could not load supported banks for this country."},502);
 const banks=Array.isArray(payload.data)?payload.data.map((b:any)=>({id:String(b.id??""),code:String(b.code??b.id??""),name:String(b.name??""),hasBranches:!!b.has_branches})).filter((b:any)=>b.code&&b.name):[];
 return json({banks});
};
