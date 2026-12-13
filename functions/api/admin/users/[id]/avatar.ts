import { getAuthUser, json, type PagesContext } from "../../../_shared/auth";

interface Context extends PagesContext { params: { id: string }; }

export const onRequestGet = async ({ request, env, params }: Context): Promise<Response> => {
  const admin = await getAuthUser(request, env);
  if (!admin) return json({ error: "Sign in required." }, 401);
  const allowed = await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','users') LIMIT 1").bind(admin.id).first();
  if (!allowed) return json({ error: "User administration access required." }, 403);
  const profile = await env.DB.prepare("SELECT avatar_key FROM profiles WHERE user_id=?").bind(params.id).first<{ avatar_key: string | null }>();
  if (!profile?.avatar_key) return json({ error: "Profile picture not found." }, 404);
  const object = await env.MEDIA.get(profile.avatar_key);
  if (!object) return json({ error: "Profile picture not found." }, 404);
  const type = object.httpMetadata?.contentType || "application/octet-stream";
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(type)) return json({ error: "Unsupported profile picture type." }, 415);
  return new Response(object.body, { headers: {
    "Content-Type": type,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox"
  }});
};
