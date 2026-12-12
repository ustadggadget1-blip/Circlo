import { getAuthUser, json, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext{params:{key:string};}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const key=params.key||"";
 let privateGroupCover=false;\n const storyMatch=key.match(/^story-([0-9a-f-]{36})-[0-9a-f-]{36}\\.(jpg|png|webp|mp4|webm)$/i);\n const reelMatch=key.match(/^reel-([0-9a-f-]{36})-[0-9a-f-]{36}\\.(mp4|webm)$/i);\n const shortMedia=!!storyMatch||!!reelMatch;
 const marketplaceMatch=key.match(/^marketplace-([0-9a-f-]{36})-[0-9a-f-]{36}\.(jpg|png|webp)$/i);
 const marketplace=!!marketplaceMatch;
 const groupMatch=key.match(/^group-cover-([0-9a-f-]{36})-[0-9a-f-]{36}\.(jpg|png|webp)$/i);
 if(!marketplace&&!groupMatch&&!shortMedia)return json({error:"Media not found."},404);
 if(groupMatch){
  privateGroupCover=true;
  const group=await env.DB.prepare("SELECT id,owner_id,privacy FROM groups WHERE id=? AND cover_key=? AND status='active'").bind(groupMatch[1],key).first<{id:string;owner_id:string;privacy:string}>();
  if(!group)return json({error:"Image not found."},404);
  if(group.privacy==="private"){
   const user=await getAuthUser(request,env);if(!user)return json({error:"Image not found."},404);
   const member=await env.DB.prepare("SELECT 1 AS ok FROM group_members gm WHERE gm.group_id=? AND gm.user_id=? AND gm.status='active' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=gm.user_id) OR (b.blocker_id=gm.user_id AND b.blocked_id=?))").bind(group.id,user.id,user.id,user.id).first();
   if(!member&&group.owner_id!==user.id)return json({error:"Image not found."},404);
  }
 }
 if(marketplace){
  const user=await getAuthUser(request,env);if(!user)return json({error:"Image not found."},404);
  const listing=await env.DB.prepare(`SELECT l.id FROM marketplace_listings l
   JOIN listing_media lm ON lm.listing_id=l.id
   WHERE l.id=? AND lm.object_key=? AND l.status='active'
   AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=l.seller_id) OR (b.blocker_id=l.seller_id AND b.blocked_id=?))`).bind(marketplaceMatch![1],key,user.id,user.id).first();
  if(!listing)return json({error:"Image not found."},404);
 }
 const object=await env.MEDIA.get(key);if(!object)return json({error:"Image not found."},404);
 const headers=new Headers({"Cache-Control":privateGroupCover||marketplace||shortMedia?"private, no-store":"public, max-age=3600, s-maxage=86400","X-Content-Type-Options":"nosniff"});
 headers.set("Content-Type",object.httpMetadata?.contentType||"application/octet-stream");
 return new Response(object.body,{headers});
};
