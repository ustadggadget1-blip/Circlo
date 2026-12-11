import { getAuthUser, json, rateLimit, recordSecurityEvent, sameOrigin, sha256, type PagesContext } from "../_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  if (!(await rateLimit(request, env, "verify_email", 5))) return json({ error: "Too many attempts. Request a new code later." }, 429);
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to verify your email." }, 401);
  let body: { code?: string };
  try { body = await request.json(); } catch { return json({ error: "Enter the six-digit code." }, 400); }
  const code = (body.code || "").trim();
  if (!/^\d{6}$/.test(code)) return json({ error: "Enter the six-digit code." }, 400);
  const token = await env.DB.prepare(`SELECT id,token_hash FROM auth_tokens WHERE user_id=? AND purpose='email_verification'
    AND consumed_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP ORDER BY created_at DESC LIMIT 1`)
    .bind(user.id).first<{id:string;token_hash:string}>();
  if (!token || (await sha256(user.id + ":" + token.id + ":" + code)) !== token.token_hash)
    return json({ error: "That code is invalid or has expired. Request a new code." }, 400);
  const consumed = await env.DB.prepare("UPDATE auth_tokens SET consumed_at=CURRENT_TIMESTAMP WHERE id=? AND consumed_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP RETURNING id")
    .bind(token.id).first<{id:string}>();
  if (!consumed) return json({ error: "That code is invalid or has expired. Request a new code." }, 400);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET email_verified_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(user.id),
    env.DB.prepare("UPDATE profiles SET verified=1,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(user.id)
  ]);
  await recordSecurityEvent(request, env, user.id, "email_verified");
  return json({ ok: true, verified: true });
};
