import { getAuthUser, json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view suggestions."},401);
 const rows=await env.DB.prepare(`WITH my_friends AS (
  SELECT CASE WHEN requester_id=? THEN addressee_id ELSE requester_id END AS friend_id
  FROM friendships WHERE status='accepted' AND (requester_id=? OR addressee_id=?)
 ), suggested AS (
  SELECT CASE WHEN f.requester_id=mf.friend_id THEN f.addressee_id ELSE f.requester_id END AS user_id,mf.friend_id
  FROM my_friends mf JOIN friendships f ON f.status='accepted' AND (f.requester_id=mf.friend_id OR f.addressee_id=mf.friend_id)
 )
 SELECT u.id AS user_id,p.username,p.display_name,p.avatar_key,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,
 EXISTS(SELECT 1 FROM follows fl WHERE fl.follower_id=? AND fl.followed_user_id=u.id) AS is_following,
 COUNT(DISTINCT s.friend_id) AS mutual_count
 FROM suggested s JOIN users u ON u.id=s.user_id JOIN profiles p ON p.user_id=u.id
 WHERE u.id<>? AND u.status='active'
 AND NOT EXISTS(SELECT 1 FROM friendships f WHERE (f.requester_id=? AND f.addressee_id=u.id) OR (f.requester_id=u.id AND f.addressee_id=?))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
 GROUP BY u.id ORDER BY mutual_count DESC,p.display_name LIMIT 20`).bind(user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id).all();
 return json({suggestions:rows.results||[]});
};
