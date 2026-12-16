import { getAuthUser, json, rateLimit, type PagesContext } from "./_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to search Circlo."},401);
 if(!(await rateLimit(request,env,"people_search",90)))return json({error:"Search limit reached. Try again shortly."},429);
 const url=new URL(request.url);const q=(url.searchParams.get("q")||"").trim().replace(/[\\%_]/g,"");const type=url.searchParams.get("type")||"all";const offset=Math.max(0,Math.min(1000,Number(url.searchParams.get("offset")||0)||0));const limit=type==="all"?5:20;
 if(q.length<2||q.length>50)return json({users:[]});
 const pattern=`%${q}%`;
 const [people,groups,posts,marketplace]=await Promise.all([
  env.DB.prepare(`SELECT u.id,p.username,p.display_name,p.bio,p.avatar_key,p.cover_key,p.account_type,
   (SELECT f.id FROM friendships f WHERE f.status IN ('pending','accepted') AND ((f.requester_id=? AND f.addressee_id=u.id) OR (f.addressee_id=? AND f.requester_id=u.id)) ORDER BY CASE WHEN f.status='accepted' THEN 0 ELSE 1 END LIMIT 1) AS friendship_id,
   CASE WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=? AND f.addressee_id=u.id) OR (f.addressee_id=? AND f.requester_id=u.id))) THEN 'friends' WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='pending' AND f.requester_id=? AND f.addressee_id=u.id) THEN 'pending' WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='pending' AND f.requester_id=u.id AND f.addressee_id=?) THEN 'incoming' ELSE 'none' END AS relationship,
   CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
   CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,
   CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_source ELSE NULL END AS verifiedSource,
   (SELECT COUNT(*) FROM friendships f WHERE f.status='accepted' AND (f.requester_id=u.id OR f.addressee_id=u.id)) AS friend_count,
   (SELECT COUNT(*) FROM follows f WHERE f.followed_user_id=u.id) AS follower_count
   FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.status='active' AND u.id<>? AND COALESCE((SELECT json_extract(us.settings_json,'$.discoverable') FROM user_settings us WHERE us.user_id=u.id AND us.section='privacy'),1)=1 AND (p.username LIKE ? COLLATE NOCASE OR p.display_name LIKE ? COLLATE NOCASE)
   AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
   AND (COALESCE(p.privacy,'public')='public' OR (COALESCE(p.privacy,'public')='friends' AND EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=u.id AND f.addressee_id=?) OR (f.addressee_id=u.id AND f.requester_id=?)))))
   ORDER BY CASE WHEN p.username=? COLLATE NOCASE THEN 0 ELSE 1 END,p.display_name LIMIT ? OFFSET ?`).bind(user.id,user.id,user.id,user.id,user.id,user.id,user.id,pattern,pattern,user.id,user.id,user.id,user.id,q,limit,offset).all(),
  env.DB.prepare(`SELECT g.id,g.name,g.description,g.topic,g.privacy,g.cover_key,g.owner_id,p.username AS owner_username,p.display_name AS owner_name,CASE WHEN owner.verified=1 AND (owner.verified_until IS NULL OR datetime(owner.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS owner_verified,CASE WHEN owner.verified=1 AND (owner.verified_until IS NULL OR datetime(owner.verified_until)>CURRENT_TIMESTAMP) THEN owner.verified_until ELSE NULL END AS ownerVerifiedUntil
   FROM groups g JOIN profiles p ON p.user_id=g.owner_id JOIN users owner ON owner.id=g.owner_id WHERE g.status='active' AND (g.name LIKE ? COLLATE NOCASE OR g.description LIKE ? COLLATE NOCASE OR g.topic LIKE ? COLLATE NOCASE)
   AND (g.privacy='public' OR g.owner_id=? OR EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id=g.id AND gm.user_id=? AND gm.status='active'))
   AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=g.owner_id) OR (b.blocker_id=g.owner_id AND b.blocked_id=?))
   ORDER BY g.created_at DESC LIMIT ? OFFSET ?`).bind(pattern,pattern,pattern,user.id,user.id,user.id,user.id,limit,offset).all(),
  env.DB.prepare(`SELECT p.id,p.body,p.created_at,p.author_id,pr.username,pr.display_name,
   CASE WHEN au.verified=1 AND (au.verified_until IS NULL OR datetime(au.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
   CASE WHEN au.verified=1 AND (au.verified_until IS NULL OR datetime(au.verified_until)>CURRENT_TIMESTAMP) THEN au.verified_until ELSE NULL END AS verifiedUntil,
   CASE WHEN p.shared_post_id IS NULL THEN p.id ELSE COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=p.share_id),p.shared_post_id) END AS original_post_id,
   (SELECT COUNT(*) FROM shares sh WHERE sh.original_post_id=CASE WHEN p.shared_post_id IS NULL THEN p.id ELSE COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=p.share_id),p.shared_post_id) END AND sh.deleted_at IS NULL
   AND (sh.audience='public' OR sh.user_id=? OR EXISTS(SELECT 1 FROM posts original WHERE original.id=sh.original_post_id AND original.author_id=?) OR EXISTS(SELECT 1 FROM friendships sf WHERE sf.status='accepted' AND ((sf.requester_id=sh.user_id AND sf.addressee_id=?) OR (sf.addressee_id=sh.user_id AND sf.requester_id=?))))
   AND NOT EXISTS(SELECT 1 FROM blocks sb WHERE (sb.blocker_id=? AND sb.blocked_id=sh.user_id) OR (sb.blocker_id=sh.user_id AND sb.blocked_id=?))) AS share_count
   FROM posts p JOIN profiles pr ON pr.user_id=p.author_id JOIN users au ON au.id=p.author_id WHERE p.status='published' AND p.body LIKE ? COLLATE NOCASE
   AND (p.author_id=? OR p.visibility='public' OR (p.visibility='friends' AND EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=p.author_id AND f.addressee_id=?) OR (f.addressee_id=p.author_id AND f.requester_id=?)))) OR (p.visibility='group' AND p.group_id IS NOT NULL AND EXISTS(SELECT 1 FROM group_members gm WHERE gm.group_id=p.group_id AND gm.user_id=? AND gm.status='active')))
   AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=?))
   ORDER BY p.created_at DESC LIMIT ? OFFSET ?`).bind(user.id,user.id,user.id,user.id,user.id,user.id,pattern,user.id,user.id,user.id,user.id,user.id,user.id,limit,offset).all(),
  env.DB.prepare(`SELECT l.id,l.title,l.description,l.price_minor,l.currency,l.category,l.location_label,l.created_at
   FROM marketplace_listings l WHERE l.status='active' AND (l.title LIKE ? COLLATE NOCASE OR l.description LIKE ? COLLATE NOCASE OR l.category LIKE ? COLLATE NOCASE)
   AND l.seller_id<>? AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=l.seller_id) OR (b.blocker_id=l.seller_id AND b.blocked_id=?))
   ORDER BY l.created_at DESC LIMIT ? OFFSET ?`).bind(pattern,pattern,pattern,user.id,user.id,user.id,limit,offset).all()
 ]);
 return json({users:people.results||[],groups:groups.results||[],posts:posts.results||[],marketplace:marketplace.results||[]});
};
