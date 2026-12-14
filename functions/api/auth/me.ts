import { getAuthUser, json, type PagesContext } from "../_shared/auth";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const user = await getAuthUser(request, env);
  if (!user) return json({ user: null }, 401);
  const [profile,account,counts]=await Promise.all([env.DB.prepare("SELECT bio,cover_key,birthday FROM profiles WHERE user_id=?").bind(user.id).first<{bio:string;cover_key:string|null;birthday:string|null}>(),env.DB.prepare("SELECT phone FROM users WHERE id=?").bind(user.id).first<{phone:string|null}>(),env.DB.prepare("SELECT (SELECT COUNT(*) FROM friendships f WHERE f.status='accepted' AND (f.requester_id=? OR f.addressee_id=?)) AS friend_count,(SELECT COUNT(*) FROM follows f WHERE f.followed_user_id=?) AS follower_count").bind(user.id,user.id,user.id).first<{friend_count:number;follower_count:number}>()]);
  return json({ user: { ...user, bio:profile?.bio||"", cover_key:profile?.cover_key||null, birthday:profile?.birthday||"", phone:account?.phone||"", friend_count:counts?.friend_count||0, follower_count:counts?.follower_count||0, verified: !!user.verified } });
};
