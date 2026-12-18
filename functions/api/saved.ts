import { getAuthUser, json, type PagesContext } from "./_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view saved posts."},401);
 const rows=await env.DB.prepare(`SELECT p.id,p.author_id,p.body,p.visibility,p.created_at,p.edited_at,p.sharing_enabled,p.shared_post_id,p.share_id,
 pr.username,pr.display_name,pr.avatar_key,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 (SELECT COUNT(*) FROM post_reactions r WHERE r.post_id=p.id) AS reaction_count,
 (SELECT COUNT(*) FROM post_comments c WHERE c.post_id=p.id AND c.status='visible') AS comment_count,
 (SELECT COUNT(*) FROM shares s WHERE s.post_id=p.id AND s.deleted_at IS NULL) AS share_count,
 (SELECT r.reaction FROM post_reactions r WHERE r.post_id=p.id AND r.user_id=?) AS my_reaction,
 (SELECT json_group_array(json_object('key',m.object_key,'type',m.media_type,'mimeType',m.mime_type,'sortOrder',m.sort_order)) FROM post_media m WHERE m.post_id=p.id) AS media_json
 FROM saved_posts sp JOIN posts p ON p.id=sp.post_id JOIN profiles pr ON pr.user_id=p.author_id JOIN users u ON u.id=p.author_id
 WHERE sp.user_id=? AND p.status='published'
 AND (p.author_id=? OR p.visibility='public'
  OR (p.visibility='friends' AND EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=p.author_id AND f.addressee_id=?) OR (f.addressee_id=p.author_id AND f.requester_id=?))))
  OR (p.visibility='group' AND p.group_id IS NOT NULL AND EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id=p.group_id AND gm.user_id=? AND gm.status='active')))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=?))
 ORDER BY sp.saved_at DESC LIMIT 100`).bind(user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id).all<any>();
 const posts=(rows.results||[]).map(({media_json,...post}:any)=>({...post,media:(()=>{try{return JSON.parse(media_json||"[]");}catch{return [];}})()}));
 return json({posts});
};
