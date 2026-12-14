import { getAuthUser, json, type PagesContext } from "../_shared/auth";

async function readSearches(env:PagesContext["env"],userId:string):Promise<string[]>{
 const row=await env.DB.prepare("SELECT settings_json FROM user_settings WHERE user_id=? AND section='search_history'").bind(userId).first<{settings_json:string}>();
 try{const value=JSON.parse(row?.settings_json||"{}");return Array.isArray(value.searches)?value.searches.filter((item:unknown):item is string=>typeof item==="string").slice(0,10):[];}catch{return [];}
}
async function writeSearches(env:PagesContext["env"],userId:string,searches:string[]){
 await env.DB.prepare("INSERT INTO user_settings(user_id,section,settings_json) VALUES(?,'search_history',?) ON CONFLICT(user_id,section) DO UPDATE SET settings_json=excluded.settings_json").bind(userId,JSON.stringify({searches})).run();
}
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to search Circlo."},401);
 return json({searches:await readSearches(env,user.id)});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to search Circlo."},401);
 let body:any={};try{body=await request.json();}catch{return json({error:"Invalid search history request."},400);}
 const query=typeof body.query==="string"?body.query.trim().slice(0,50):"";if(query.length<2)return json({error:"Search must contain at least 2 characters."},400);
 const current=await readSearches(env,user.id);const searches=[query,...current.filter(item=>item.toLowerCase()!==query.toLowerCase())].slice(0,10);
 await writeSearches(env,user.id,searches);return json({searches});
};
export const onRequestDelete=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to search Circlo."},401);
 let body:any={};try{body=await request.json();}catch{}
 let searches=body.clear?[]:(await readSearches(env,user.id)).filter(item=>item!==body.query);
 await writeSearches(env,user.id,searches);return json({searches});
};
