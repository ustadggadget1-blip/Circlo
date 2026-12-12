import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
const TYPES:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to upload listing photos."},401);
 if(!(await rateLimit(request,env,"listing_image_upload",20)))return json({error:"Too many image uploads. Try again later."},429);
 const listing=await env.DB.prepare("SELECT id FROM marketplace_listings WHERE id=? AND seller_id=? AND status='active'").bind(params.id,user.id).first();
 if(!listing)return json({error:"Listing not found."},404);
 const type=(request.headers.get("Content-Type")||"").split(";")[0].toLowerCase();
 const ext=TYPES[type];if(!ext)return json({error:"Use a JPG, PNG or WebP image."},415);
 const declared=Number(request.headers.get("Content-Length")||0);if(declared>5*1024*1024)return json({error:"Images must be smaller than 5 MB."},413);
 if(!request.body)return json({error:"No image was uploaded."},400);
 const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
 try{while(true){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>5*1024*1024){await reader.cancel();return json({error:"Images must be smaller than 5 MB."},413);}chunks.push(part.value);}}
 finally{reader.releaseLock();}
 if(!total)return json({error:"No image was uploaded."},400);
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 const head=new Uint8Array(bytes.slice(0,12));
 const valid=type==="image/jpeg"?head[0]===0xff&&head[1]===0xd8&&head[2]===0xff:type==="image/png"?head[0]===0x89&&head[1]===0x50&&head[2]===0x4e&&head[3]===0x47:head[0]===0x52&&head[1]===0x49&&head[2]===0x46&&head[3]===0x46&&head[8]===0x57&&head[9]===0x45&&head[10]===0x42&&head[11]===0x50;
 if(!valid)return json({error:"The uploaded file does not match its image type."},415);
 const key="marketplace-"+params.id+"-"+crypto.randomUUID()+"."+ext;
 await env.MEDIA.put(key,bytes.buffer,{httpMetadata:{contentType:type},customMetadata:{listingId:params.id,ownerId:user.id}});
 const mediaId=crypto.randomUUID();
 try{
  const inserted=await env.DB.prepare(`INSERT INTO listing_media(id,listing_id,object_key,sort_order)
   SELECT ?,l.id,?,(SELECT COUNT(*) FROM listing_media WHERE listing_id=l.id)
   FROM marketplace_listings l
   WHERE l.id=? AND l.seller_id=? AND l.status='active'
   AND (SELECT COUNT(*) FROM listing_media WHERE listing_id=l.id)<7`).bind(mediaId,key,params.id,user.id).run();
  if(!inserted.meta?.changes){await env.MEDIA.delete(key);return json({error:"The listing is no longer available or already has 7 photos."},409);}
 }catch(e){await env.MEDIA.delete(key);throw e;}
 return json({media:{id:mediaId,object_key:key,url:"/api/media/"+encodeURIComponent(key)}},201);
};
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to remove listing photos."},401);
 if(!(await rateLimit(request,env,"listing_image_delete",30)))return json({error:"Too many photo removal requests. Try again later."},429);
 let body:unknown;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body)||typeof (body as {mediaId?:unknown}).mediaId!=="string"||(body as {mediaId:string}).mediaId.length>100)return json({error:"A valid photo ID is required."},400);
 const mediaId=(body as {mediaId:string}).mediaId;
 const row=await env.DB.prepare("SELECT lm.id,lm.object_key FROM listing_media lm JOIN marketplace_listings l ON l.id=lm.listing_id WHERE lm.id=? AND lm.listing_id=? AND l.seller_id=? AND l.status='active'").bind(mediaId,params.id,user.id).first<{id:string;object_key:string}>();
 if(!row)return json({error:"Photo not found."},404);
 try{await env.MEDIA.delete(row.object_key);}
 catch{return json({error:"The photo could not be removed from storage. Please try again."},502);}
 const removed=await env.DB.prepare("DELETE FROM listing_media WHERE id=? AND listing_id=?").bind(row.id,params.id).run();
 if(!removed.meta?.changes)return json({error:"The photo was removed from storage, but its listing record needs cleanup."},500);
 return json({ok:true});
};