import { getAuthUser, json, sendAuthEmail, type PagesContext } from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to download your information."},401);
 const profile=await env.DB.prepare("SELECT username,display_name,bio,avatar_key,cover_key,website_url,location_label,account_type,verified,privacy,birthday,created_at,updated_at,accepted_terms_version,accepted_privacy_version FROM profiles WHERE user_id=?").bind(user.id).first();
 const posts=(await env.DB.prepare("SELECT id,body,visibility,status,created_at,updated_at FROM posts WHERE author_id=? ORDER BY created_at DESC").bind(user.id).all()).results;
 const comments=(await env.DB.prepare("SELECT id,post_id,body,status,created_at FROM post_comments WHERE author_id=? ORDER BY created_at DESC").bind(user.id).all()).results;
 const prefs=await env.DB.prepare("SELECT personalised_ads,updated_at FROM user_ad_preferences WHERE user_id=?").bind(user.id).first()||{personalised_ads:1};
 const payload={exportedAt:new Date().toISOString(),account:{email:user.email,username:user.username,profile},posts,comments,settings:{adPreferences:prefs}};
 const id=crypto.randomUUID(),key="exports/"+user.id+"/"+id+".json";
 const bytes=new TextEncoder().encode(JSON.stringify(payload,null,2));
 await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:"application/json; charset=utf-8"}});
 await env.DB.prepare("INSERT INTO data_export_requests(id,user_id,status,object_key,completed_at,expires_at) VALUES(?,?,'ready',?,CURRENT_TIMESTAMP,datetime('now','+7 days'))").bind(id,user.id,key).run();
 try{await sendAuthEmail(env,user.email,"Your Circlo information export is ready","Your information export is ready. Sign in to Circlo and open Settings > Data and privacy to download it. The download is available for 7 days.","<p>Your Circlo information export is ready.</p><p>Sign in and open Settings &gt; Data and privacy to download it. The download is available for 7 days.</p>");}catch{}
 return json({ok:true,message:"Your information export is ready. The JSON file is downloading now and a notice has been sent to your email.",downloadUrl:"/api/privacy/export?download=1"});
};
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to download your information."},401);
 const row=await env.DB.prepare("SELECT object_key,expires_at FROM data_export_requests WHERE user_id=? AND status='ready' ORDER BY requested_at DESC LIMIT 1").bind(user.id).first<{object_key:string;expires_at:string|null}>();
 if(!row?.object_key)return json({error:"No completed export is available. Request a new download."},404);
 if(row.expires_at&&new Date(row.expires_at.replace(" ","T")+"Z").getTime()<Date.now())return json({error:"This export has expired. Request a new download."},410);
 const object=await env.MEDIA.get(row.object_key);if(!object)return json({error:"The export file is no longer available."},404);
 return new Response(object.body,{headers:{"Content-Type":"application/json; charset=utf-8","Content-Disposition":"attachment; filename=circlo-my-information.json","Cache-Control":"no-store"}});
};
