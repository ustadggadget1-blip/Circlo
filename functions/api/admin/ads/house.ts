import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
const canManage=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','ads') LIMIT 1").bind(id).first());
const clean=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
const httpsUrl=(v:string)=>{if(!v)return null;try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password?u.toString():null;}catch{return null;}};
const dateValue=(v:unknown)=>{if(v===null||v===undefined||v==="")return null;if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)||!Number.isFinite(Date.parse(v)))return undefined;return new Date(v).toISOString();};
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await canManage(env,user.id)))return json({error:"House ad administration access required."},403);
 const rows=await env.DB.prepare(`SELECT a.id,a.title,a.body,a.destination_url,a.call_to_action,a.status,a.created_at,s.placements_json,s.frequency_cap,s.daily_cap,s.start_at,s.end_at
 FROM ads a JOIN house_ad_settings s ON s.ad_id=a.id WHERE a.is_house_ad=1 ORDER BY a.created_at DESC LIMIT 100`).all();
 return json({ads:rows.results||[]});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 if(!(await canManage(env,user.id)))return json({error:"House ad administration access required."},403);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const reason=clean(body.reason,500);\n if(reason.length<8)return json({error:"Provide an audit reason of at least 8 characters."},400);\n const title=clean(body.title,100),text=clean(body.body,2000),destination=clean(body.destinationUrl,500),url=httpsUrl(destination),cta=clean(body.callToAction,24)||"Learn more";
 const placements=Array.isArray(body.placements)?[...new Set(body.placements.filter((x:unknown)=>["home_feed","groups","marketplace"].includes(String(x))).map(String))]:[];
 const frequency=Number(body.frequencyCap??3),daily=body.dailyCap===null||body.dailyCap===""||body.dailyCap===undefined?null:Number(body.dailyCap);
 const start=dateValue(body.startAt),end=dateValue(body.endAt),status=body.status==="draft"?"draft":"active";
 if(title.length<3||!text||placements.length===0||(destination&&!url)||!Number.isInteger(frequency)||frequency<1||frequency>100||(daily!==null&&(!Number.isSafeInteger(daily)||daily<0))||start===undefined||end===undefined||(start&&end&&Date.parse(end)<=Date.parse(start)))
  return json({error:"Check the headline, text, HTTPS destination, placements, frequency/daily caps and schedule."},400);
 const id=crypto.randomUUID();
 await env.DB.batch([
  env.DB.prepare("INSERT INTO ads(id,campaign_id,owner_id,title,body,destination_url,is_house_ad,status,call_to_action,creative_type,created_by_admin_id) VALUES(?,NULL,NULL,?,?,?,1,?,?,'text',?)").bind(id,title,text,url,status,cta,user.id),
  env.DB.prepare("INSERT INTO house_ad_settings(ad_id,placements_json,targeting_json,frequency_cap,daily_cap,start_at,end_at,updated_by) VALUES(?,?,'{\"country\":\"NG\",\"audience\":\"broad\"}',?,?,?,?,?)").bind(id,JSON.stringify(placements),frequency,daily,start,end,user.id),
  env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,after_json,reason) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,"house_ad_created","ad",id,JSON.stringify({title,status,placements,frequency,daily,start,end}),reason)
 ]);
 return json({ok:true,id,status},201);
};
