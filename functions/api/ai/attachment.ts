import { getAuthUser, json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 const key=new URL(request.url).searchParams.get("key")||"";
 if(!key.startsWith("circlo-ai/"+user.id+"/"))return json({error:"Attachment not found."},404);
 const rows=(await env.DB.prepare("SELECT attachments FROM ai_messages WHERE userId=? AND deletedAt IS NULL").bind(user.id).all<any>()).results||[];
 let allowed=false,contentType="image/jpeg";
 for(const row of rows){try{for(const a of JSON.parse(row.attachments||"[]"))if(a.key===key){allowed=true;contentType=a.contentType||contentType;break}}catch{}if(allowed)break}
 if(!allowed)return json({error:"Attachment not found."},404);
 const object=await env.MEDIA.get(key);if(!object)return json({error:"Attachment not found."},404);
 return new Response(object.body,{headers:{"Content-Type":contentType,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
};
