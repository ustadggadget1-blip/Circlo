import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }
const TYPES:Record<string,{ext:string;mediaType:"image"|"video";limit:number}>={
 "image/jpeg":{ext:"jpg",mediaType:"image",limit:10*1024*1024},
 "image/png":{ext:"png",mediaType:"image",limit:10*1024*1024},
 "image/webp":{ext:"webp",mediaType:"image",limit:10*1024*1024},
 "video/mp4":{ext:"mp4",mediaType:"video",limit:50*1024*1024},
 "video/webm":{ext:"webm",mediaType:"video",limit:50*1024*1024},
 "video/quicktime":{ext:"mov",mediaType:"video",limit:50*1024*1024}
};
function matchesType(bytes:Uint8Array,type:string):boolean{
 if(type==="image/jpeg")return bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
 if(type==="image/png")return bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47;
 if(type==="image/webp")return bytes[0]===0x52&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x46&&bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50;
 if(type==="video/mp4"||type==="video/quicktime")return new TextDecoder().decode(bytes.slice(4,8))==="ftyp";
 if(type==="video/webm")return bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;
 return false;
}
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to upload post media."},401);
 if(!(await rateLimit(request,env,"post_media_upload",10)))return json({error:"Too many uploads. Try again later."},429);
 const post=await env.DB.prepare("SELECT id,author_id,status FROM posts WHERE id=?").bind(params.id).first<{id:string;author_id:string;status:string}>();
 if(!post||post.author_id!==user.id||post.status!=="published")return json({error:"Post not found or you cannot edit it."},404);
 const type=(request.headers.get("Content-Type")||"").split(";")[0].toLowerCase();
 const spec=TYPES[type];if(!spec)return json({error:"Use a JPG, PNG, WebP, MP4, WebM or MOV file."},415);
 const declared=Number(request.headers.get("Content-Length")||0);if(declared>spec.limit)return json({error:"This file is larger than the upload limit."},413);
 if(!request.body)return json({error:"No file was uploaded."},400);
 const reader=request.body.getReader();const chunks:Uint8Array[]=[];let total=0;
 try{while(true){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>spec.limit){await reader.cancel();return json({error:"This file is larger than the upload limit."},413);}chunks.push(part.value);}}
 finally{reader.releaseLock();}
 if(!total)return json({error:"The uploaded file is empty."},400);
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 if(!matchesType(bytes,type))return json({error:"The file contents do not match the selected media type."},415);
 const key="post-"+params.id+"-"+crypto.randomUUID()+"."+spec.ext;
 await env.MEDIA.put(key,bytes.buffer,{httpMetadata:{contentType:type},customMetadata:{postId:params.id,ownerId:user.id}});
 const id=crypto.randomUUID();
 try{
  const inserted=await env.DB.prepare(`INSERT INTO post_media(id,post_id,object_key,media_type,mime_type,byte_size,sort_order)
   SELECT ?,?,?,?,?,?,(SELECT COUNT(*) FROM post_media WHERE post_id=?) WHERE (SELECT COUNT(*) FROM post_media WHERE post_id=?)<4`)
   .bind(id,post.id,key,spec.mediaType,type,total,post.id,post.id).run();
  if(!inserted.meta?.changes){await env.MEDIA.delete(key);return json({error:"A post can contain up to four media files."},400);}
 }catch{await env.MEDIA.delete(key);return json({error:"The media could not be attached to this post."},500);}
 return json({ok:true,media:{id,key,type:spec.mediaType,mimeType:type,url:"/api/media/"+encodeURIComponent(key)}},201);
};