import { getAuthUser, json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view suggestions."},401);
 const rows=await env.DB.prepare(`SELECT u.id AS user_id,p.username,p.display_name,p.avatar_key,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,
 (SELECT COUNT(*) FROM friendships mf JOIN friendships mine ON mine.status='accepted' AND ((mine.requester_id=? AND mine.addressee_id=mf.requester_id) OR (mine.addressee_id=? AND mine.requester_id=mf.requester_id) OR (mine.requester_id=? AND mine.addressee_id=mf.addressee_id) OR (mine.addressee_id=? AND mine.requester_id=mf.addressee_id)) WHERE mf.status='accepted' AND (mf.requester_id=u.id OR mf.addressee_id=u.id)) AS mutual_count
 FROM friendships first_friend
 JOIN friendships mutual ON mutual.status='accepted' AND (mutual.requester_id=CASE WHEN first_friend.requester_id=? THEN first_friend.addressee_id ELSE first_friend.requester_id END OR mutual.addressee_id=CASE WHEN first_friend.requester_id=? THEN first_friend.addressee_id ELSE first_friend.requester_id END)
 JOIN users u ON u.id=CASE WHEN mutual.requester_id=CASE WHEN first_friend.requester_id=? THEN first_friend.addressee_id ELSE first_friend.requester_id END THEN mutual.addressee_id ELSE mutual.requester_id END
 JOIN profiles p ON p.user_id=u.id
 WHERE first_friend.status='accepted' AND (first_friend.requester_id=? OR first_friend.addressee_id=?)
 AND u.id<>? AND u.status='active'
 AND NOT EXISTS(SELECT 1 FROM friendships f WHERE (f.requester_id=? AND f.addressee_id=u.id) OR (f.requester_id=u.id AND f.addressee_id=?))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
 GROUP BY u.id ORDER BY mutual_count DESC,p.display_name LIMIT 20`).bind(user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id).all();
 return json({suggestions:rows.results||[]});
};
