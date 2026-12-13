import { getAuthUser, json, type PagesContext } from "../_shared/auth";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const user = await getAuthUser(request, env);
  if (!user) return json({ user: null }, 401);
  const [profile,account]=await Promise.all([env.DB.prepare("SELECT bio,cover_key,birthday FROM profiles WHERE user_id=?").bind(user.id).first<{bio:string;cover_key:string|null;birthday:string|null}>(),env.DB.prepare("SELECT phone FROM users WHERE id=?").bind(user.id).first<{phone:string|null}>()]);
  return json({ user: { ...user, bio:profile?.bio||"", cover_key:profile?.cover_key||null, birthday:profile?.birthday||"", phone:account?.phone||"", verified: !!user.verified } });
};
