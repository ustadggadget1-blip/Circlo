import { getAuthUser, json, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext{params:{key:string};}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const key=params.key||"";
 let privateGroupCover=false;\n const marketplace=/^marketplace-[0-9a-f-]{36}-[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(key);
 const groupMatch=key.match(/^group-cover-([0-9a-f-]{36})-[0-9a-f-]{36}\.(jpg|png|webp)$/i);
 if(!marketplace&&!groupMatch)return json({error:"Image not found."},404);
 if(groupMatch){
  const group=await env.DB.prepare("SELECT id,owner_id,privacy FROM groups WHERE id=? AND cover_key=? AND status='active'").bind(groupMatch[1],key).first<{id:string;owner_id:string;privacy:string}>();
  if(!group)return json({error:"Image not found."},404);
  if(group.privacy==="private"){\n   privateGroupCover=true;
   const user=await getAuthUser(request,env);if(!user)return json({error:"Image not found."},404);
   const member=await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(group.id,user.id).first();
   if(!member&&group.owner_id!==user.id)return json({error:"Image not found."},404);
  }
 }
 const object=await env.MEDIA.get(key);if(!object)return json({error:"Image not found."},404);
 const headers=new Headers({"Cache-Control":privateGroupCover?"private, no-store":"public, max-age=3600, s-maxage=86400","X-Content-Type-Options":"nosniff"});
 headers.set("Content-Type",object.httpMetadata?.contentType||"application/octet-stream");
 return new Response(object.body,{headers});
};
