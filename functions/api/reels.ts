import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";
const cleanupRemovedReels=async(env:PagesContext["env"]):Promise<void>=>{
 const removed=await env.DB.prepare("SELECT id,object_key FROM reels WHERE status='removed' ORDER BY created_at ASC LIMIT 20").all<{id:string;object_key:string}>();
 for(const reel of removed.results||[]){
  try{
   await env.MEDIA.delete(reel.object_key);
   await env.DB.prepare("DELETE FROM reels WHERE id=? AND object_key=? AND status='removed'").bind(reel.id,reel.object_key).run();
  }catch{
   // Keep the row eligible for another cleanup attempt if object deletion fails.
  }
 }
};

const TYPES:Record<string,{ext:string}>={"video/mp4":{ext:"mp4"},"video/webm":{ext:"webm"}};
const validFile=(bytes:Uint8Array,type:string):boolean=>type==="video/mp4"?bytes.length>12&&String.fromCharCode(...bytes.slice(4,8))==="ftyp":bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view Reels."},401);
 await cleanupRemovedReels(env);
 const url=new URL(request.url),cursor=url.searchParams.get("before");let beforeAt:string|null=null,beforeId:string|null=null;
 if(cursor){const split=cursor.indexOf("~");if(split<1||cursor.length>120)return json({error:"Invalid Reels cursor."},400);beforeAt=cursor.slice(0,split);beforeId=cursor.slice(split+1);if(!beforeId||!/^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$/.test(beforeAt)||!/^[0-9a-f-]{36}$/i.test(beforeId))return json({error:"Invalid Reels cursor."},400);}
 const requestedLimit=Number(url.searchParams.get("limit"));
 const limit=Number.isFinite(requestedLimit)?Math.min(30,Math.max(1,Math.trunc(requestedLimit))):20;
 const rows=await env.DB.prepare(`SELECT r.id,r.creator_id,r.caption,r.audience,r.object_key,'/api/media/'||r.object_key AS media_url,r.mime_type,r.byte_size,r.duration_ms,r.created_at,p.username,p.display_name,p.avatar_key,
 (SELECT COUNT(*) FROM reel_views v WHERE v.reel_id=r.id AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=r.creator_id AND b.blocked_id=v.viewer_id) OR (b.blocker_id=v.viewer_id AND b.blocked_id=r.creator_id))) AS view_count,
 (SELECT COUNT(*) FROM reel_reactions x WHERE x.reel_id=r.id AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=r.creator_id AND b.blocked_id=x.user_id) OR (b.blocker_id=x.user_id AND b.blocked_id=r.creator_id))) AS reaction_count,
 (SELECT x.reaction FROM reel_reactions x WHERE x.reel_id=r.id AND x.user_id=? LIMIT 1) AS my_reaction
 FROM reels r JOIN profiles p ON p.user_id=r.creator_id
 WHERE r.status='published' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=r.creator_id) OR (b.blocker_id=r.creator_id AND b.blocked_id=?))
 AND (r.creator_id=? OR (r.audience='public' AND p.privacy='public') OR (r.audience='friends' AND EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=r.creator_id AND f.addressee_id=?) OR (f.addressee_id=r.creator_id AND f.requester_id=?)))))
 AND (? IS NULL OR r.created_at<? OR (r.created_at=? AND r.id<?))
 ORDER BY r.created_at DESC,r.id DESC LIMIT ?`).bind(user.id,user.id,user.id,user.id,user.id,user.id,beforeAt,beforeAt,beforeAt,beforeId,limit).all();
 const items=rows.results||[],last=items[items.length-1] as {created_at:string;id:string}|undefined;
 return json({reels:items,nextCursor:items.length===limit&&last?last.created_at+"~"+last.id:null});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to publish a Reel."},401);
 await cleanupRemovedReels(env);
 if(!(await rateLimit(request,env,"create_reel",5)))return json({error:"You are publishing Reels too quickly. Try again later."},429);
 let form:FormData;try{form=await request.formData();}catch{return json({error:"Choose a video first."},400);}
 const file=form.get("media"),caption=String(form.get("caption")||"").trim(),audience=String(form.get("audience")||"public"),duration=Number(form.get("durationMs"));
 if(!(file instanceof File))return json({error:"Choose a video first."},400);
 if(caption.length>1000)return json({error:"Reel captions must be 1,000 characters or fewer."},400);
 if(!["public","friends"].includes(audience))return json({error:"Choose a valid Reel audience."},400);
 if(!Number.isInteger(duration)||duration<1000||duration>90000)return json({error:"Reels must be between 1 and 90 seconds."},400);
 const type=file.type.toLowerCase(),spec=TYPES[type];if(!spec)return json({error:"Use an MP4 or WebM video."},415);
 if(file.size<1||file.size>50*1024*1024)return json({error:"Reel videos must be 50 MB or smaller."},413);
 const bytes=new Uint8Array(await file.arrayBuffer());if(!validFile(bytes,type))return json({error:"The uploaded file does not match its video type."},415);
 const id=crypto.randomUUID(),key="reel-"+id+"-"+crypto.randomUUID()+"."+spec.ext;
 await env.MEDIA.put(key,bytes.buffer,{httpMetadata:{contentType:type},customMetadata:{reelId:id,ownerId:user.id}});
 try{await env.DB.prepare("INSERT INTO reels(id,creator_id,caption,audience,object_key,mime_type,byte_size,duration_ms) VALUES(?,?,?,?,?,?,?,?)").bind(id,user.id,caption,audience,key,type,bytes.byteLength,duration).run();}
 catch{await env.MEDIA.delete(key);return json({error:"Your Reel could not be published. Please try again."},500);}
 return json({reel:{id,creator_id:user.id,caption,audience,object_key:key,mime_type:type,byte_size:bytes.byteLength,duration_ms:duration,media_url:"/api/media/"+encodeURIComponent(key)}},201);
};
