import { json, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext{params:{key:string};}
export const onRequestGet=async({env,params}:Context):Promise<Response>=>{
 const key=params.key||"";
 if(!/^marketplace-[0-9a-f-]{36}-[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(key))return json({error:"Image not found."},404);
 const object=await env.MEDIA.get(key);if(!object)return json({error:"Image not found."},404);
 const headers=new Headers({"Cache-Control":"public, max-age=3600, s-maxage=86400","X-Content-Type-Options":"nosniff"});
 headers.set("Content-Type",object.httpMetadata?.contentType||"application/octet-stream");
 return new Response(object.body,{headers});
};