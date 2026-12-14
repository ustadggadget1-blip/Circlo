import { getAuthUser, json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view birthdays."},401);
 const rows=await env.DB.prepare(`SELECT u.id AS user_id,p.username,p.display_name,p.avatar_key,p.birthday,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil
 FROM friendships f JOIN users u ON u.id=CASE WHEN f.requester_id=? THEN f.addressee_id ELSE f.requester_id END
 JOIN profiles p ON p.user_id=u.id
 WHERE (f.requester_id=? OR f.addressee_id=?) AND f.status='accepted' AND p.birthday IS NOT NULL
 AND ((strftime('%m-%d','now')<=strftime('%m-%d','now','+7 days') AND strftime('%m-%d',p.birthday) BETWEEN strftime('%m-%d','now') AND strftime('%m-%d','now','+7 days'))
 OR (strftime('%m-%d','now')>strftime('%m-%d','now','+7 days') AND (strftime('%m-%d',p.birthday)>=strftime('%m-%d','now') OR strftime('%m-%d',p.birthday)<=strftime('%m-%d','now','+7 days'))))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
 ORDER BY strftime('%m-%d',p.birthday) LIMIT 100`).bind(user.id,user.id,user.id,user.id,user.id).all();
 return json({birthdays:rows.results||[]});
};
