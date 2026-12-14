import { getAuthUser, json, type PagesContext } from "../_shared/auth";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const user = await getAuthUser(request, env);
  if (!user) return json({ user: null }, 401);
  await env.DB.prepare("UPDATE users SET last_active_at=CURRENT_TIMESTAMP WHERE id=? AND (last_active_at IS NULL OR last_active_at<=datetime('now','-30 seconds'))").bind(user.id).run();
  const badgeExpiry=await env.DB.prepare("SELECT verified_until,CAST(julianday(date(verified_until))-julianday(date('now')) AS INTEGER) AS days_left,CASE WHEN datetime(verified_until)<=CURRENT_TIMESTAMP THEN 'verification_expired' WHEN datetime(verified_until)<=datetime('now','+3 days') THEN 'verification_expiring' ELSE NULL END AS notice_type FROM users WHERE id=? AND verified=1 AND verified_until IS NOT NULL").bind(user.id).first<{verified_until:string;days_left:number;notice_type:string|null}>();
  if(badgeExpiry?.notice_type){
   const message=badgeExpiry.notice_type==="verification_expired"?"Your verification badge has expired":badgeExpiry.days_left===1?"Your verification badge expires in 1 day":badgeExpiry.days_left===0?"Your verification badge expires today":`Your verification badge expires in ${badgeExpiry.days_left} days`;
   await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO verification_notice_log(user_id,event_type,verified_until) VALUES(?,?,?)").bind(user.id,badgeExpiry.notice_type,badgeExpiry.verified_until),
    env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) SELECT ?,?,NULL,?,'user',?,? WHERE changes()=1").bind(crypto.randomUUID(),user.id,badgeExpiry.notice_type,user.id,JSON.stringify({message,verifiedUntil:badgeExpiry.verified_until}))
   ]);
  }
  const [profile,account,counts]=await Promise.all([env.DB.prepare("SELECT bio,cover_key,birthday FROM profiles WHERE user_id=?").bind(user.id).first<{bio:string;cover_key:string|null;birthday:string|null}>(),env.DB.prepare("SELECT phone FROM users WHERE id=?").bind(user.id).first<{phone:string|null}>(),env.DB.prepare("SELECT (SELECT COUNT(*) FROM friendships f WHERE f.status='accepted' AND (f.requester_id=? OR f.addressee_id=?)) AS friend_count,(SELECT COUNT(*) FROM follows f WHERE f.followed_user_id=?) AS follower_count").bind(user.id,user.id,user.id).first<{friend_count:number;follower_count:number}>()]);
  return json({ user: { ...user, bio:profile?.bio||"", cover_key:profile?.cover_key||null, birthday:profile?.birthday||"", phone:account?.phone||"", friend_count:counts?.friend_count||0, follower_count:counts?.follower_count||0, verified: !!user.verified } });
};
