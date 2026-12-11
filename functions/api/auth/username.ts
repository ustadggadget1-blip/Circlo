import { json, rateLimit, type PagesContext } from "../_shared/auth";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!(await rateLimit(request, env, "username_check", 30))) return json({ error: "Please wait before checking again." }, 429);
  const username = (new URL(request.url).searchParams.get("username") || "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(username)) return json({ available: false, valid: false });
  const row = await env.DB.prepare("SELECT 1 AS found FROM profiles WHERE username=? COLLATE NOCASE LIMIT 1").bind(username).first<{found:number}>();
  return json({ available: !row, valid: true });
};
