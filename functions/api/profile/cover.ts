import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";
const TYPES:Record<string,string>={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update your cover photo."},401);
 if(!(await rateLimit(request,env,"profile_cover_upload",8)))return json({error:"Too many cover uploads. Try again later."},429);
 let form:FormData;try{form=await request.formData();}catch{return json({error:"Choose a cover photo."},400);}
 const file=form.get("file");if(!(file instanceof File))return json({error:"Choose a JPG, PNG or WebP cover photo."},400);
 const ext=TYPES[file.type];if(!ext)return json({error:"Use a JPG, PNG or WebP cover photo."},415);
 if(file.size<1||file.size>10*1024*1024)return json({error:"Cover photos must be 10 MB or smaller."},413);
 const bytes=new Uint8Array(await file.arrayBuffer());
 const valid=file.type==="image/jpeg"?bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff:file.type==="image/png"?bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47:bytes[0]===0x52&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x46&&bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50;
 if(!valid)return json({error:"The file contents do not match the selected image type."},415);
 const old=await env.DB.prepare("SELECT cover_key FROM profiles WHERE user_id=?").bind(user.id).first<{cover_key:string|null}>();
 const key="profile-cover-"+user.id+"-"+crypto.randomUUID()+"."+ext;
 await env.MEDIA.put(key,bytes.buffer,{httpMetadata:{contentType:file.type},customMetadata:{ownerId:user.id,kind:"profile-cover"}});
 const updated=await env.DB.prepare("UPDATE profiles SET cover_key=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(key,user.id).run();
 if(!updated.meta?.changes){await env.MEDIA.delete(key);return json({error:"Could not save your cover photo."},500);}
 if(old?.cover_key)await env.MEDIA.delete(old.cover_key).catch(()=>{});
 return json({cover_key:key});
};
