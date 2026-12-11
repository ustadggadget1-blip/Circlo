import { getAuthUser, json, type PagesContext } from "../../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 const admin=await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','support') LIMIT 1").bind(user.id).first();if(!admin)return json({error:"Support access required."},403);
 const key=new URL(request.url).searchParams.get("key")||"";if(!key.startsWith("support/")||key.includes(".."))return json({error:"Attachment not found."},404);
 const object=await env.MEDIA.get(key);if(!object)return json({error:"Attachment not found."},404);
 return new Response(object.body,{headers:{"Content-Type":object.httpMetadata?.contentType||"application/octet-stream","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
};
