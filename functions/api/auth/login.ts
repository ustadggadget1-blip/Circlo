import { cookieHeader, createSession, json, rateLimit, recordSecurityEvent, sameOrigin, verifyPassword, type PagesContext } from "../_shared/auth";

interface LoginRow { id: string; email: string; password_hash: string; status: string; username: string; display_name: string; account_type: string; verified: number; }

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  if (!(await rateLimit(request, env, "login", 10))) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
  let body: { email?: string; password?: string };
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  if (!email || !password || email.length > 254 || password.length > 128) return json({ error: "Invalid email or password." }, 400);

  const user = await env.DB.prepare(`SELECT u.id,u.email,u.password_hash,u.status,p.username,p.display_name,p.account_type,p.verified
    FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.email=? LIMIT 1`).bind(email).first<LoginRow>();
  if (!user || user.status !== "active" || !(await verifyPassword(password, user.password_hash))) {
    await recordSecurityEvent(request, env, user?.id || null, "login_failed");
    return json({ error: "Email or password is incorrect." }, 401);
  }
  const session = await createSession(env, user.id);
  await recordSecurityEvent(request, env, user.id, "login_succeeded");
  return json({ ok: true, user: { id: user.id, email: user.email, username: user.username, display_name: user.display_name, account_type: user.account_type, verified: !!user.verified } }, 200, { "Set-Cookie": cookieHeader(session.token) });
};
