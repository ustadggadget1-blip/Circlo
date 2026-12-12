import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update this group."},401);
 if(!(await rateLimit(request,env,"group_cover_upload",8)))return json({error:"Too many cover uploads. Try again later."},429);
 const group=await env.DB.prepare("SELECT id,privacy,cover_key FROM groups WHERE id=? AND owner_id=? AND status='active'").bind(params.id,user.id).first<{id:string;privacy:string;cover_key:string|null}>();
 if(!group)return json({error:"Only the group owner can update its cover photo."},403);
 let form:FormData;try{form=await request.formData();}catch{return json({error:"Choose a valid image file."},400);}
 const file=form.get("file");if(!(file instanceof File))return json({error:"Choose an image file."},400);
 if(file.size<1||file.size>5*1024*1024)return json({error:"Cover photos must be 5 MB or smaller."},400);
 const bytes=new Uint8Array(await file.arrayBuffer());
 let ext="",mime="";
 if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff){ext="jpg";mime="image/jpeg";}
 else if(bytes.length>=8&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a){ext="png";mime="image/png";}
 else if(bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==="RIFF"&&String.fromCharCode(...bytes.slice(8,12))==="WEBP"){ext="webp";mime="image/webp";}
 else return json({error:"Use a valid JPG, PNG, or WebP image."},400);
 const key="group-cover-"+params.id+"-"+crypto.randomUUID()+"."+ext;
 await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:mime,cacheControl:"public, max-age=3600"}});
 try{await env.DB.prepare("UPDATE groups SET cover_key=? WHERE id=? AND owner_id=?").bind(key,params.id,user.id).run();}
 catch{await env.MEDIA.delete(key);return json({error:"Could not save the group cover. Try again."},500);}
 if(group.cover_key&&group.cover_key.startsWith("group-cover-"+params.id+"-"))await env.MEDIA.delete(group.cover_key).catch(()=>{});
 return json({ok:true,cover_key:key,url:"/api/media/"+encodeURIComponent(key)});
};
