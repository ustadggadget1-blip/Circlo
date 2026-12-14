import { getAuthUser, json, type PagesContext } from "../_shared/auth";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to check verification status." }, 401);
  return json({
    verified: user.verified === 1,
    verifiedUntil: user.verifiedUntil,
    verifiedSource: user.verifiedSource
  });
};
