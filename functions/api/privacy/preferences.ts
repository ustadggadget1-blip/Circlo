import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 const row=await env.DB.prepare("SELECT personalised_ads FROM user_ad_preferences WHERE user_id=?").bind(user.id).first<{personalised_ads:number}>();
 return json({personalisedAds:row?!!row.personalised_ads:true});
};
export const onRequestPut=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request."},400);}
 if(typeof body.personalisedAds!=="boolean")return json({error:"Choose a valid ad preference."},400);
 await env.DB.prepare("INSERT INTO user_ad_preferences(user_id,personalised_ads,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET personalised_ads=excluded.personalised_ads,updated_at=CURRENT_TIMESTAMP").bind(user.id,body.personalisedAds?1:0).run();
 return json({ok:true,personalisedAds:body.personalisedAds});
};
