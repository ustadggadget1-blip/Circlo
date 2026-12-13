import { getAuthUser, json, type PagesContext } from "../_shared/auth";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const user = await getAuthUser(request, env);
  if (!user) return json({ user: null }, 401);
  const profile=await env.DB.prepare("SELECT bio,cover_key FROM profiles WHERE user_id=?").bind(user.id).first<{bio:string;cover_key:string|null}>();
  return json({ user: { ...user, bio:profile?.bio||"", cover_key:profile?.cover_key||null, verified: !!user.verified } });
};
