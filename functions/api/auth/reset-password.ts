import { hashPassword, json, sameOrigin, sha256, type PagesContext } from "../_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  let body: { token?: string; password?: string };
  try { body = await request.json(); } catch { return json({ error: "Invalid or expired reset link." }, 400); }
  const token = (body.token || "").trim();
  const password = body.password || "";
  if (password.length < 12 || password.length > 128) return json({ error: "Password must contain 12–128 characters." }, 400);
  if (!token || token.length > 200) return json({ error: "Invalid or expired reset link." }, 400);
  const tokenHash = await sha256(token);
  const hash = await hashPassword(password);
  const consumed = await env.DB.prepare(`UPDATE auth_tokens SET consumed_at=CURRENT_TIMESTAMP
    WHERE token_hash=? AND purpose='password_reset' AND consumed_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP
    RETURNING user_id`).bind(tokenHash).first<{user_id:string}>();
  if (!consumed) return json({ error: "Invalid or expired reset link." }, 400);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET password_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(hash,consumed.user_id),
    env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL").bind(consumed.user_id)
  ]);
  return json({ ok: true, message: "Password updated. Please sign in with your new password." });
};
