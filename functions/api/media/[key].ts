import { getAuthUser, json, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext{params:{key:string};}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const key=params.key||"";
 let privateGroupCover=false;
 let privateStory=false;
 let privatePost=false;
 let privateProfileCover=false;
 const marketplaceMatch=key.match(/^marketplace-([0-9a-f-]{36})-[0-9a-f-]{36}\.(jpg|png|webp)$/i);
 const marketplace=!!marketplaceMatch;
 const storyMatch=key.match(/^story-([0-9a-f-]{36})-([0-9a-f-]{36})\.(jpg|png|webp|mp4|webm|mov)$/i);
 const postMatch=key.match(/^post-([0-9a-f-]{36})-([0-9a-f-]{36})\.(jpg|png|webp|mp4|webm|mov)$/i);
 const profileCoverMatch=key.match(/^profile-cover-([0-9a-f-]{36})-([0-9a-f-]{36})\.(jpg|png|webp)$/i);
 const groupMatch=key.match(/^group-cover-([0-9a-f-]{36})-[0-9a-f-]{36}\.(jpg|png|webp)$/i);
 const messageMatch=key.match(/^message-([0-9a-f-]{36})-[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm|mov)$/i);
 const avatarProfile=await env.DB.prepare("SELECT user_id,privacy FROM profiles WHERE avatar_key=?").bind(key).first<{user_id:string;privacy:string}>();
 const privateProfileAvatar=!!avatarProfile;
 if(!marketplace&&!groupMatch&&!storyMatch&&!postMatch&&!profileCoverMatch&&!messageMatch&&!privateProfileAvatar)return json({error:"Media not found."},404);
 if(avatarProfile){
  const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Image not found."},404);
  if(avatarProfile.user_id!==viewer.id){
   const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewer.id,avatarProfile.user_id,avatarProfile.user_id,viewer.id).first();
   if(blocked||avatarProfile.privacy==="private")return json({error:"Image not found."},404);
   if(avatarProfile.privacy==="friends"){
    const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(avatarProfile.user_id,viewer.id,viewer.id,avatarProfile.user_id).first();
    if(!friend)return json({error:"Image not found."},404);
   }
  }
 }
 if(messageMatch){
  const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Media not found."},404);
  const attachment=await env.DB.prepare(`SELECT mm.object_key,m.conversation_id FROM message_media mm JOIN messages m ON m.id=mm.message_id
   JOIN conversation_members cm ON cm.conversation_id=m.conversation_id AND cm.user_id=?
   WHERE m.id=? AND mm.object_key=? AND m.deleted_at IS NULL`).bind(viewer.id,messageMatch[1],key).first<{object_key:string;conversation_id:string}>();
  if(!attachment)return json({error:"Media not found."},404);
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM conversation_members other JOIN blocks b ON ((b.blocker_id=? AND b.blocked_id=other.user_id) OR (b.blocker_id=other.user_id AND b.blocked_id=?)) WHERE other.conversation_id=? AND other.user_id<>?").bind(viewer.id,viewer.id,attachment.conversation_id,viewer.id).first();
  if(blocked)return json({error:"Media not found."},404);
 }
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
 if(storyMatch){
  privateStory=true;
  const user=await getAuthUser(request,env);if(!user)return json({error:"Media not found."},404);
  const story=await env.DB.prepare("SELECT id,author_id,audience FROM stories WHERE id=? AND media_key=? AND status='published' AND expires_at>CURRENT_TIMESTAMP").bind(storyMatch[1],key).first<{id:string;author_id:string;audience:string}>();
  if(!story)return json({error:"Media not found."},404);
  if(story.author_id!==user.id){
   const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,story.author_id,story.author_id,user.id).first();
   if(blocked)return json({error:"Media not found."},404);
   if(story.audience==="friends"){
    const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(story.author_id,user.id,user.id,story.author_id).first();
    if(!friend)return json({error:"Media not found."},404);
   }
  }
 }
 if(postMatch){
  privatePost=true;
  const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Media not found."},404);
  const post=await env.DB.prepare(`SELECT p.id,p.author_id,p.visibility,p.group_id FROM posts p
   JOIN post_media pm ON pm.post_id=p.id WHERE p.id=? AND pm.object_key=? AND p.status='published'`)
   .bind(postMatch[1],key).first<{id:string;author_id:string;visibility:string;group_id:string|null}>();
  if(!post)return json({error:"Media not found."},404);
  if(post.author_id!==viewer.id){
   const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewer.id,post.author_id,post.author_id,viewer.id).first();
   if(blocked||post.visibility==="private")return json({error:"Media not found."},404);
   if(post.visibility==="friends"){
    const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,viewer.id,viewer.id,post.author_id).first();
    if(!friend)return json({error:"Media not found."},404);
   }else if(post.visibility==="group"&&post.group_id){
    const group=await env.DB.prepare("SELECT privacy,owner_id FROM groups WHERE id=? AND status='active'").bind(post.group_id).first<{privacy:string;owner_id:string}>();
    const member=await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(post.group_id,viewer.id).first();
    if(!group||(group.privacy!=="public"&&group.owner_id!==viewer.id&&!member))return json({error:"Media not found."},404);
   }else if(post.visibility!=="public"&&post.visibility!=="group")return json({error:"Media not found."},404);
  }
 }
 if(profileCoverMatch){
  privateProfileCover=true;
  const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Image not found."},404);
  const profile=await env.DB.prepare("SELECT user_id,privacy FROM profiles WHERE user_id=? AND cover_key=?").bind(profileCoverMatch[1],key).first<{user_id:string;privacy:string}>();
  if(!profile)return json({error:"Image not found."},404);
  if(profile.user_id!==viewer.id){
   const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewer.id,profile.user_id,profile.user_id,viewer.id).first();
   if(blocked)return json({error:"Image not found."},404);
   if(profile.privacy==="private")return json({error:"Image not found."},404);
   if(profile.privacy==="friends"){
    const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(profile.user_id,viewer.id,viewer.id,profile.user_id).first();
    if(!friend)return json({error:"Image not found."},404);
   }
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
 const headers=new Headers({"Cache-Control":privateGroupCover||marketplace||privateStory||privatePost||privateProfileCover||privateProfileAvatar||messageMatch?"private, no-store":"public, max-age=3600, s-maxage=86400","X-Content-Type-Options":"nosniff"});
 headers.set("Content-Type",object.httpMetadata?.contentType||"application/octet-stream");
 return new Response(object.body,{headers});
};
