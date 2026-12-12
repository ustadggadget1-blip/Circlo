import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";
const TYPES:Record<string,{ext:string;kind:"image"|"video"}>={"image/jpeg":{ext:"jpg",kind:"image"},"image/png":{ext:"png",kind:"image"},"image/webp":{ext:"webp",kind:"image"},"video/mp4":{ext:"mp4",kind:"video"},"video/webm":{ext:"webm",kind:"video"}};
const cleanupExpiredStories=async(env:PagesContext["env"]):Promise<void>=>{
 // Opportunistic, bounded cleanup keeps expired uploads from accumulating without
 // requiring an unsupported Pages Functions cron handler.
 const expired=await env.DB.prepare("SELECT id,object_key FROM stories WHERE status='removed' OR (status='active' AND datetime(expires_at)<=CURRENT_TIMESTAMP) ORDER BY expires_at ASC LIMIT 20").all<{id:string;object_key:string}>();
 for(const story of expired.results||[]){
  try{
   await env.MEDIA.delete(story.object_key);
   await env.DB.prepare("DELETE FROM stories WHERE id=? AND object_key=? AND (status='removed' OR (status='active' AND datetime(expires_at)<=CURRENT_TIMESTAMP))").bind(story.id,story.object_key).run();
  }catch{
   // Keep the row eligible for another cleanup attempt if object deletion fails.
  }
 }
};
const validFile=(bytes:Uint8Array,type:string):boolean=>type==="image/jpeg"?bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff:type==="image/png"?bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47:type==="image/webp"?bytes[0]===0x52&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x46&&bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50:type==="video/mp4"?bytes.length>12&&String.fromCharCode(...bytes.slice(4,8))==="ftyp":bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view Stories."},401);
 await cleanupExpiredStories(env);
 const rows=await env.DB.prepare(`SELECT s.id,s.owner_id,s.caption,s.audience,s.object_key,'/api/media/'||s.object_key AS media_url,s.mime_type,s.byte_size,s.created_at,s.expires_at,p.username,p.display_name,p.avatar_key,
 (SELECT COUNT(*) FROM story_views v WHERE v.story_id=s.id AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=s.owner_id AND b.blocked_id=v.viewer_id) OR (b.blocker_id=v.viewer_id AND b.blocked_id=s.owner_id))) AS view_count,
 EXISTS(SELECT 1 FROM story_views v WHERE v.story_id=s.id AND v.viewer_id=?) AS viewed
 FROM stories s JOIN profiles p ON p.user_id=s.owner_id
 WHERE s.status='active' AND datetime(s.expires_at)>CURRENT_TIMESTAMP
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=s.owner_id) OR (b.blocker_id=s.owner_id AND b.blocked_id=?))
 AND (s.owner_id=? OR (s.audience='public' AND p.privacy='public') OR (s.audience='friends' AND EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=s.owner_id AND f.addressee_id=?) OR (f.addressee_id=s.owner_id AND f.requester_id=?)))))
 ORDER BY s.created_at DESC LIMIT 100`).bind(user.id,user.id,user.id,user.id,user.id,user.id).all();
 return json({stories:rows.results||[]});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to publish a Story."},401);
 await cleanupExpiredStories(env);
 if(!(await rateLimit(request,env,"create_story",10)))return json({error:"You are sharing Stories too quickly. Try again later."},429);
 let form:FormData;try{form=await request.formData();}catch{return json({error:"Choose a photo or video first."},400);}
 const file=form.get("media");const caption=String(form.get("caption")||"").trim();const audience=String(form.get("audience")||"friends");
 if(!(file instanceof File))return json({error:"Choose a photo or video first."},400);
 if(caption.length>500)return json({error:"Story captions must be 500 characters or fewer."},400);
 if(!["public","friends"].includes(audience))return json({error:"Choose a valid Story audience."},400);
 const type=file.type.toLowerCase(),spec=TYPES[type];if(!spec)return json({error:"Use JPG, PNG, WebP, MP4 or WebM media."},415);
 if(file.size<1||file.size>20*1024*1024)return json({error:"Story media must be 20 MB or smaller."},413);
 const bytes=new Uint8Array(await file.arrayBuffer());if(!validFile(bytes,type))return json({error:"The uploaded file does not match its media type."},415);
 const id=crypto.randomUUID(),key="story-"+id+"-"+crypto.randomUUID()+"."+spec.ext;
 await env.MEDIA.put(key,bytes.buffer,{httpMetadata:{contentType:type},customMetadata:{storyId:id,ownerId:user.id}});
 try{await env.DB.prepare("INSERT INTO stories(id,owner_id,caption,audience,object_key,mime_type,byte_size,expires_at) VALUES(?,?,?,?,?,?,?,datetime('now','+24 hours'))").bind(id,user.id,caption,audience,key,type,bytes.byteLength).run();}
 catch{await env.MEDIA.delete(key);return json({error:"Your Story could not be published. Please try again."},500);}
 return json({story:{id,owner_id:user.id,caption,audience,object_key:key,mime_type:type,byte_size:bytes.byteLength,expires_at:new Date(Date.now()+86400000).toISOString(),media_url:"/api/media/"+encodeURIComponent(key)}},201);
};
