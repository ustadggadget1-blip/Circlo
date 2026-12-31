import { getAuthUser, json, type PagesContext } from "./_shared/auth";

interface FeedRow {
  id: string; author_id: string; body: string; visibility: string; created_at: string; edited_at: string | null; pinned_at:string|null;
  username: string; display_name: string; avatar_key: string | null; account_type: string; verified:number; verifiedUntil:string|null; verifiedSource:string|null;
  reaction_count: number; comment_count: number; share_count:number; my_reaction: string | null; media_json:string; shared_post_id:string|null; share_id:string|null; sharing_enabled:number; original_post_id:string; shared_id:string|null; shared_author_id:string|null; shared_body:string|null; shared_created_at:string|null; shared_visibility:string|null; shared_username:string|null; shared_display_name:string|null; shared_avatar_key:string|null; shared_verified:number|null; shared_media_json:string|null;
}
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const viewer=await getAuthUser(request,env);
 if(!viewer) return json({error:"Sign in to view your feed."},401);
 const url=new URL(request.url);
 const limit=Math.min(30,Math.max(1,Number(url.searchParams.get("limit"))||20));
 const cursor=url.searchParams.get("before");
 const mediaType=url.searchParams.get("media");
 const followingOnly=url.searchParams.get("following")==="1";
 if(mediaType&&mediaType!=="image"&&mediaType!=="video")return json({error:"Invalid media filter."},400);
 let beforeAt:string|null=null,beforeId:string|null=null;
 if(cursor){
  const split=cursor.indexOf("~");
  if(split<1||cursor.length>120) return json({error:"Invalid feed cursor."},400);
  beforeAt=cursor.slice(0,split); beforeId=cursor.slice(split+1);
  if(!beforeId||!/^\d{4}-\d{2}-\d{2} /.test(beforeAt)) return json({error:"Invalid feed cursor."},400);
 }
 const rows=await env.DB.prepare(`
 SELECT p.id,p.author_id,p.body,p.visibility,p.created_at,p.edited_at,p.pinned_at,
  pr.username,pr.display_name,pr.avatar_key,pr.account_type,
  CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
  CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,
  CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_source ELSE NULL END AS verifiedSource,
  (SELECT COUNT(*) FROM post_reactions r JOIN users ru ON ru.id=r.user_id AND ru.status='active' AND ru.deactivated_at IS NULL WHERE r.post_id=p.id
   AND NOT EXISTS(SELECT 1 FROM blocks rb WHERE (rb.blocker_id=? AND rb.blocked_id=r.user_id) OR (rb.blocker_id=r.user_id AND rb.blocked_id=?))) AS reaction_count,
  (SELECT COUNT(*) FROM post_comments c JOIN users cu ON cu.id=c.author_id AND cu.status='active' AND cu.deactivated_at IS NULL WHERE c.post_id=p.id AND c.status='visible' AND c.parent_id IS NULL
   AND NOT EXISTS(SELECT 1 FROM blocks cb WHERE (cb.blocker_id=? AND cb.blocked_id=c.author_id) OR (cb.blocker_id=c.author_id AND cb.blocked_id=?))) AS comment_count,
  (SELECT r.reaction FROM post_reactions r WHERE r.post_id=p.id AND r.user_id=? LIMIT 1) AS my_reaction,
  (SELECT COUNT(*) FROM shares s WHERE s.post_id=p.id AND s.deleted_at IS NULL
   AND (s.audience='public' OR s.user_id=? OR EXISTS(SELECT 1 FROM posts original WHERE original.id=s.original_post_id AND original.author_id=?)
   OR EXISTS(SELECT 1 FROM friendships sf WHERE sf.status='accepted' AND ((sf.requester_id=s.user_id AND sf.addressee_id=?) OR (sf.addressee_id=s.user_id AND sf.requester_id=?))))
   AND NOT EXISTS(SELECT 1 FROM blocks sb WHERE (sb.blocker_id=? AND sb.blocked_id=s.user_id) OR (sb.blocker_id=s.user_id AND sb.blocked_id=?))) AS share_count,
  p.shared_post_id,p.share_id,CASE WHEN p.shared_post_id IS NULL THEN p.sharing_enabled ELSE MIN(p.sharing_enabled,COALESCE((SELECT CASE WHEN root.status='published' THEN root.sharing_enabled ELSE 0 END FROM posts root WHERE root.id=COALESCE((SELECT rootshare.original_post_id FROM shares rootshare WHERE rootshare.id=p.share_id),p.shared_post_id)),0)) END AS sharing_enabled,CASE WHEN p.shared_post_id IS NULL THEN p.id ELSE COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=p.share_id),p.shared_post_id) END AS original_post_id,
  op.id AS shared_id,op.author_id AS shared_author_id,op.body AS shared_body,op.created_at AS shared_created_at,op.visibility AS shared_visibility,
  opr.username AS shared_username,opr.display_name AS shared_display_name,opr.avatar_key AS shared_avatar_key,
  CASE WHEN ou.verified=1 AND (ou.verified_until IS NULL OR datetime(ou.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS shared_verified,
  (SELECT json_group_array(json_object('key',spm.object_key,'type',spm.media_type,'mimeType',spm.mime_type,'sortOrder',spm.sort_order)) FROM post_media spm WHERE spm.post_id=op.id) AS shared_media_json,
  (SELECT json_group_array(json_object('key',pm.object_key,'type',pm.media_type,'mimeType',pm.mime_type,'sortOrder',pm.sort_order))
   FROM post_media pm WHERE pm.post_id=p.id) AS media_json
 FROM posts p JOIN profiles pr ON pr.user_id=p.author_id JOIN users u ON u.id=p.author_id
 LEFT JOIN posts op ON op.id=COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=p.share_id),p.shared_post_id) AND op.status='published'
 LEFT JOIN profiles opr ON opr.user_id=op.author_id
 LEFT JOIN users ou ON ou.id=op.author_id
 WHERE p.status='published'
  AND (p.author_id=? OR p.visibility='public'
   OR (p.visibility='friends' AND EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=p.author_id AND f.addressee_id=?) OR (f.addressee_id=p.author_id AND f.requester_id=?))))
   OR (p.visibility='group' AND p.group_id IS NOT NULL AND EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id=p.group_id AND gm.user_id=? AND gm.status='active')))
  AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=?))
  AND NOT EXISTS(SELECT 1 FROM post_user_preferences hp WHERE hp.user_id=? AND hp.post_id=p.id AND hp.hidden_at IS NOT NULL)
  AND NOT EXISTS(SELECT 1 FROM snoozed_users su WHERE su.user_id=? AND su.author_id=p.author_id AND datetime(su.snoozed_until)>CURRENT_TIMESTAMP)
  AND (? IS NULL OR pr.username=? COLLATE NOCASE)
  AND (? IS NOT NULL OR NOT EXISTS(SELECT 1 FROM follows muted_follow WHERE muted_follow.follower_id=? AND muted_follow.followed_user_id=p.author_id AND muted_follow.muted_at IS NOT NULL))
  AND (? IS NULL OR EXISTS(SELECT 1 FROM post_media pmf WHERE pmf.post_id=p.id AND pmf.media_type=?))
  AND (?=0 OR p.author_id=? OR EXISTS(SELECT 1 FROM follows fl WHERE fl.follower_id=? AND fl.followed_user_id=p.author_id))
  AND (? IS NULL OR p.created_at<? OR (p.created_at=? AND p.id<?))
 ORDER BY CASE WHEN ? IS NOT NULL AND ? IS NULL AND p.pinned_at IS NOT NULL THEN 0 ELSE 1 END,p.created_at DESC,p.id DESC LIMIT ?
 `).bind(viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,url.searchParams.get("author"),url.searchParams.get("author"),url.searchParams.get("author"),viewer.id,mediaType,mediaType,followingOnly?1:0,viewer.id,viewer.id,beforeAt,beforeAt,beforeAt,beforeId,url.searchParams.get("author"),beforeAt,limit).all<FeedRow>();
 const rawPosts=rows.results||[];
 // When a share and its original both land in this feed page, render the original only inside the share card.
 const sharedOriginalIds=new Set(rawPosts.filter(post=>!!(post.shared_post_id||post.share_id)).map(post=>post.original_post_id));
 // Keep the newest share per sharer and original post; repeated shares otherwise render
 // identical content as separate cards with separate reaction state.
 const seenSharedByAuthor=new Set<string>();
 const feedRows=rawPosts.filter(post=>{
  if(!(post.shared_post_id||post.share_id))return !sharedOriginalIds.has(post.id);
  const key=post.author_id+":"+post.original_post_id;
  if(seenSharedByAuthor.has(key))return false;
  seenSharedByAuthor.add(key);
  return true;
 });
 const posts=feedRows.map(({media_json,shared_media_json,...post})=>({
  ...post,
  media:(()=>{try{return JSON.parse(media_json||"[]");}catch{return [];}})(),
  shared_post_id:post.shared_post_id||null,
  shared_unavailable:!!post.shared_post_id&&!post.shared_id,
  shared_post:post.shared_id?{id:post.shared_id,author_id:post.shared_author_id,body:post.shared_body,created_at:post.shared_created_at,visibility:post.shared_visibility,username:post.shared_username,display_name:post.shared_display_name,avatar_key:post.shared_avatar_key,verified:post.shared_verified,media:(()=>{try{return JSON.parse(shared_media_json||"[]");}catch{return [];}})()}:null
 }));
 const last=rawPosts[rawPosts.length-1];
 return json({posts,nextCursor:rawPosts.length===limit&&last?last.created_at+"~"+last.id:null});
};
