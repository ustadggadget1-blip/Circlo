import { getAuthUser, json, type PagesContext } from "./_shared/auth";

interface FeedRow {
  id: string; author_id: string; body: string; visibility: string; created_at: string; edited_at: string | null;
  username: string; display_name: string; avatar_key: string | null; account_type: string; verified:number; verifiedUntil:string|null; verifiedSource:string|null;
  reaction_count: number; comment_count: number; my_reaction: string | null; media_json:string;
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
 SELECT p.id,p.author_id,p.body,p.visibility,p.created_at,p.edited_at,
  pr.username,pr.display_name,pr.avatar_key,pr.account_type,
  CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
  CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,
  CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_source ELSE NULL END AS verifiedSource,
  (SELECT COUNT(*) FROM post_reactions r JOIN users ru ON ru.id=r.user_id AND ru.status='active' AND ru.deactivated_at IS NULL WHERE r.post_id=p.id
   AND NOT EXISTS(SELECT 1 FROM blocks rb WHERE (rb.blocker_id=? AND rb.blocked_id=r.user_id) OR (rb.blocker_id=r.user_id AND rb.blocked_id=?))) AS reaction_count,
  (SELECT COUNT(*) FROM post_comments c JOIN users cu ON cu.id=c.author_id AND cu.status='active' AND cu.deactivated_at IS NULL WHERE c.post_id=p.id AND c.status='visible'
   AND NOT EXISTS(SELECT 1 FROM blocks cb WHERE (cb.blocker_id=? AND cb.blocked_id=c.author_id) OR (cb.blocker_id=c.author_id AND cb.blocked_id=?))) AS comment_count,
  (SELECT r.reaction FROM post_reactions r WHERE r.post_id=p.id AND r.user_id=? LIMIT 1) AS my_reaction,
  (SELECT json_group_array(json_object('key',pm.object_key,'type',pm.media_type,'mimeType',pm.mime_type,'sortOrder',pm.sort_order))
   FROM post_media pm WHERE pm.post_id=p.id) AS media_json
 FROM posts p JOIN profiles pr ON pr.user_id=p.author_id JOIN users u ON u.id=p.author_id
 WHERE p.status='published'
  AND (p.author_id=? OR p.visibility='public'
   OR (p.visibility='friends' AND EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=p.author_id AND f.addressee_id=?) OR (f.addressee_id=p.author_id AND f.requester_id=?))))
   OR (p.visibility='group' AND p.group_id IS NOT NULL AND EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id=p.group_id AND gm.user_id=? AND gm.status='active')))
  AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=?))
  AND (? IS NULL OR pr.username=? COLLATE NOCASE)
  AND (? IS NULL OR EXISTS(SELECT 1 FROM post_media pmf WHERE pmf.post_id=p.id AND pmf.media_type=?))
  AND (?=0 OR p.author_id=? OR EXISTS(SELECT 1 FROM follows fl WHERE fl.follower_id=? AND fl.followed_user_id=p.author_id))
  AND (? IS NULL OR p.created_at<? OR (p.created_at=? AND p.id<?))
 ORDER BY p.created_at DESC,p.id DESC LIMIT ?
 `).bind(viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,url.searchParams.get("author"),url.searchParams.get("author"),mediaType,mediaType,followingOnly?1:0,viewer.id,viewer.id,beforeAt,beforeAt,beforeAt,beforeId,limit).all<FeedRow>();
 const rawPosts=rows.results||[];
 const posts=rawPosts.map(({media_json,...post})=>({...post,media:(()=>{try{return JSON.parse(media_json||"[]");}catch{return [];}})()}));
 const last=rawPosts[rawPosts.length-1];
 return json({posts,nextCursor:rawPosts.length===limit&&last?last.created_at+"~"+last.id:null});
};
