import { cookieHeader, createSession, hashPassword, json, rateLimit, recordSecurityEvent, sameOrigin, type PagesContext } from "../_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  if (!(await rateLimit(request, env, "register", 5))) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
  let body: { email?: string; password?: string; username?: string; displayName?: string };
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }

  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  const username = (body.username || `user${crypto.randomUUID().slice(0, 8)}`).trim().toLowerCase();
  const displayName = (body.displayName || username).trim().slice(0, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: "Enter a valid email address." }, 400);
  if (password.length < 12 || password.length > 128) return json({ error: "Password must contain 12–128 characters." }, 400);
  if (!/^[a-z0-9_]{3,24}$/.test(username)) return json({ error: "Username must be 3–24 characters using letters, numbers or underscores." }, 400);
  if (!displayName) return json({ error: "Enter a display name." }, 400);

  const userId = crypto.randomUUID();
  const walletId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const token = crypto.getRandomValues(new Uint8Array(32));
  const tokenText = btoa(String.fromCharCode(...token)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  const tokenHash = await (async () => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tokenText));
    return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  })();
  const passwordHash = await hashPassword(password);
  const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users(id,email,password_hash,status) VALUES(?,?,?,'active')").bind(userId, email, passwordHash),
      env.DB.prepare("INSERT INTO profiles(user_id,username,display_name) VALUES(?,?,?)").bind(userId, username, displayName),
      env.DB.prepare("INSERT INTO wallets(id,user_id,currency,balance_minor) VALUES(?,?,'COIN',0)").bind(walletId, userId),
      env.DB.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)").bind(sessionId, userId, tokenHash, expiresAt)
    ]);
    await recordSecurityEvent(request, env, userId, "account_registered");
    return json({ ok: true, user: { id: userId, email, username, display_name: displayName } }, 201, { "Set-Cookie": cookieHeader(tokenText) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/UNIQUE|constraint/i.test(message)) return json({ error: "That email or username is already in use." }, 409);
    return json({ error: "Account creation failed. Please try again." }, 500);
  }
};
