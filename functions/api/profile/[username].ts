import { getAuthUser, json, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext { params:{username:string}; }
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Sign in to view profiles."},401);
 const username=decodeURIComponent(params.username||"").trim().replace(/^@/,"");
 if(!username||username.length>30)return json({error:"Profile not found."},404);
 const target=await env.DB.prepare(`SELECT u.id,p.username,p.display_name,p.bio,p.avatar_key,p.cover_key,p.account_type,p.privacy,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_source ELSE NULL END AS verifiedSource,
 (SELECT COUNT(*) FROM friendships f WHERE f.status='accepted' AND (f.requester_id=u.id OR f.addressee_id=u.id)) AS friend_count,
 (SELECT COUNT(*) FROM follows f WHERE f.followed_user_id=u.id) AS follower_count,\n (SELECT COUNT(*) FROM follows f WHERE f.follower_id=u.id) AS following_count,\n EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=? AND f.followed_user_id=u.id) AS is_following,\n (SELECT f.id FROM friendships f WHERE ((f.requester_id=u.id AND f.addressee_id=?) OR (f.addressee_id=u.id AND f.requester_id=?)) AND f.status='pending' LIMIT 1) AS pending_friendship_id,\n CASE WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=u.id AND f.addressee_id=?) OR (f.addressee_id=u.id AND f.requester_id=?))) THEN 'friends' WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='pending' AND f.requester_id=? AND f.addressee_id=u.id) THEN 'request_sent' WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='pending' AND f.requester_id=u.id AND f.addressee_id=?) THEN 'request_received' ELSE 'none' END AS relationship_status,
 CASE WHEN u.id=? THEN 1 ELSE 0 END AS is_own_profile,
 EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=u.id AND f.addressee_id=?) OR (f.addressee_id=u.id AND f.requester_id=?))) AS is_friend
 FROM users u JOIN profiles p ON p.user_id=u.id
 WHERE p.username=? COLLATE NOCASE AND u.status='active'
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
 AND (u.id=? OR (COALESCE(p.privacy,'public')='public' AND COALESCE((SELECT json_extract(us.settings_json,'$.discoverable') FROM user_settings us WHERE us.user_id=u.id AND us.section='privacy'),1)=1) OR (COALESCE(p.privacy,'public')='friends' AND EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=u.id AND f.addressee_id=?) OR (f.addressee_id=u.id AND f.requester_id=?)))))
 LIMIT 1`).bind(viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,username,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id).first<any>();
 if(!target)return json({error:"This profile is unavailable."},404);
 return json({user:target});
};
