import { cookieHeader, getCookieToken, json, sha256, sameOrigin, type PagesContext } from "../_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const token = getCookieToken(request);
  if (token) {
    const tokenHash = await sha256(token);
    await env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE token_hash=? AND revoked_at IS NULL").bind(tokenHash).run();
  }
  return json({ ok: true }, 200, { "Set-Cookie": cookieHeader("", 0) });
};
