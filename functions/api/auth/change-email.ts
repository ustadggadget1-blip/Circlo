import { getAuthUser, json, rateLimit, randomToken, sameOrigin, sha256, sendAuthEmail, type PagesContext } from "../_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  if (!(await rateLimit(request, env, "change_email", 5))) return json({ error: "Too many attempts. Try again later." }, 429);
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to change your email." }, 401);
  let body: { email?: string };
  try { body = await request.json(); } catch { return json({ error: "Enter a valid email address." }, 400); }
  const email = (body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: "Enter a valid email address." }, 400);
  if (email === user.email) return json({ ok: true, email, message: "That is already your account email." });
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  const tokenId = crypto.randomUUID();
  const deliveryId = crypto.randomUUID();
  const tokenHash = await sha256(user.id + ":" + tokenId + ":" + code);
  try {
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET email=?,email_verified_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(email,user.id),
      env.DB.prepare("UPDATE profiles SET verified=0,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(user.id),
      env.DB.prepare("UPDATE auth_tokens SET consumed_at=CURRENT_TIMESTAMP WHERE user_id=? AND purpose='email_verification' AND consumed_at IS NULL").bind(user.id),
      env.DB.prepare("INSERT INTO auth_tokens(id,user_id,purpose,token_hash,expires_at) VALUES(?,?,'email_verification',?,?)").bind(tokenId,user.id,tokenHash,new Date(Date.now()+15*60000).toISOString()),
      env.DB.prepare("INSERT INTO auth_email_delivery(id,user_id,purpose,status) VALUES(?,?,'email_verification','queued')").bind(deliveryId,user.id)
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/UNIQUE|constraint/i.test(message)) return json({ error: "That email address is already in use. Try signing in instead." }, 409);
    return json({ error: "Email address could not be changed. Please try again." }, 500);
  }
  let sent = false;
  try {
    sent = await sendAuthEmail(env,email,"Your new Circlo verification code",
      `Your new Circlo verification code is ${code}. It expires in 15 minutes.`,
      `<h2>Verify your new Circlo email</h2><p>Your code is <strong style="font-size:28px;letter-spacing:6px">${code}</strong></p><p>It expires in 15 minutes.</p>`);
  } catch { /* Delivery is retried after email configuration is corrected. */ }
  await env.DB.prepare("UPDATE auth_email_delivery SET status=?,sent_at=CASE WHEN ?=1 THEN CURRENT_TIMESTAMP ELSE NULL END,last_error=CASE WHEN ?=1 THEN NULL ELSE 'Cloudflare Email Sending is not configured or delivery failed' END WHERE id=?")
    .bind(sent?"sent":"failed",sent?1:0,sent?1:0,deliveryId).run();
  return json({ ok: true, email, verified: false, emailDeliveryReady: sent,
    message: sent ? "A verification code has been sent to your new email." : "Your email was changed, but delivery is waiting for your Circlo domain and email settings." });
};
