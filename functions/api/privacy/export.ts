import { getAuthUser, json, randomToken, sha256, sendAuthEmail, type PagesContext } from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to download your information."},401);
 const profile=await env.DB.prepare("SELECT username,display_name,bio,avatar_key,cover_key,website_url,location_label,account_type,verified,privacy,birthday,created_at,updated_at,accepted_terms_version,accepted_privacy_version FROM profiles WHERE user_id=?").bind(user.id).first();
 const posts=(await env.DB.prepare("SELECT id,body,visibility,status,created_at,updated_at FROM posts WHERE author_id=? ORDER BY created_at DESC").bind(user.id).all()).results;
 const comments=(await env.DB.prepare("SELECT id,post_id,body,status,created_at FROM post_comments WHERE author_id=? ORDER BY created_at DESC").bind(user.id).all()).results;
 const prefs=await env.DB.prepare("SELECT personalised_ads,updated_at FROM user_ad_preferences WHERE user_id=?").bind(user.id).first()||{personalised_ads:1};
 const payload={exportedAt:new Date().toISOString(),account:{email:user.email,username:user.username,profile},posts,comments,settings:{adPreferences:prefs}};
 const id=crypto.randomUUID(),key="exports/"+user.id+"/"+id+".json",downloadToken=randomToken(32),downloadHash=await sha256(downloadToken);
 const bytes=new TextEncoder().encode(JSON.stringify(payload,null,2));
 await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:"application/json; charset=utf-8"}});
 await env.DB.prepare("INSERT INTO data_export_requests(id,user_id,status,object_key,completed_at,expires_at,download_token_hash) VALUES(?,?,'ready',?,CURRENT_TIMESTAMP,datetime('now','+7 days'),?)").bind(id,user.id,key,downloadHash).run();
 const link=new URL("/api/privacy/export?token="+encodeURIComponent(downloadToken),request.url).toString();
 let emailSent=false;
 try{emailSent=await sendAuthEmail(env,user.email,"Your Circlo information export is ready","Download your Circlo information using this one-time link (valid for 7 days): "+link,"<p>Your Circlo information export is ready.</p><p><a href=\\""+link+"\\">Download your information</a></p><p>This one-time link is valid for 7 days.</p>");}catch{}
 return json({ok:true,emailSent,message:emailSent?"Your information export is ready. It is downloading now and a secure one-time link was sent to your email.":"Your information export is ready and is downloading now. Email delivery is not configured yet, so no email link was sent.",downloadUrl:"/api/privacy/export?download=1"});
};
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const token=new URL(request.url).searchParams.get("token");
 let row:{id:string;object_key:string;expires_at:string|null}|null=null;
 if(token){const hash=await sha256(token);row=await env.DB.prepare("SELECT id,object_key,expires_at FROM data_export_requests WHERE download_token_hash=? AND status='ready'").bind(hash).first<{id:string;object_key:string;expires_at:string|null}>();}
 else{const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to download your information."},401);row=await env.DB.prepare("SELECT id,object_key,expires_at FROM data_export_requests WHERE user_id=? AND status='ready' ORDER BY requested_at DESC LIMIT 1").bind(user.id).first<{id:string;object_key:string;expires_at:string|null}>();}
 if(!row?.object_key)return json({error:"No completed export is available or the download link has already been used."},404);
 if(row.expires_at&&new Date(row.expires_at.replace(" ","T")+"Z").getTime()<Date.now())return json({error:"This export has expired. Request a new download."},410);
 const object=await env.MEDIA.get(row.object_key);if(!object)return json({error:"The export file is no longer available."},404);
 if(token)await env.DB.prepare("UPDATE data_export_requests SET download_token_hash=NULL WHERE id=?").bind(row.id).run();
 return new Response(object.body,{headers:{"Content-Type":"application/json; charset=utf-8","Content-Disposition":"attachment; filename=circlo-my-information.json","Cache-Control":"no-store"}});
};
