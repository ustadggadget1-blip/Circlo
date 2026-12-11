import { getAuthUser, json, type PagesContext } from "../_shared/auth";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const user = await getAuthUser(request, env);
  if (!user) return json({ user: null }, 401);
  return json({ user: { ...user, verified: !!user.verified } });
};
