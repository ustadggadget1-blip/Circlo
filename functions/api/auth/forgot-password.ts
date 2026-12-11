import { json, randomToken, rateLimit, sameOrigin, sha256, sendAuthEmail, type PagesContext } from "../_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const generic = { ok: true, message: "If an account matches that email, password reset instructions will be sent." };
  if (!(await rateLimit(request, env, "forgot_password", 5))) return json(generic);
  let body: { email?: string };
  try { body = await request.json(); } catch { return json(generic); }
  const email = (body.email || "").trim().toLowerCase();
  if (!email || email.length > 254) return json(generic);
  const user = await env.DB.prepare("SELECT id,email FROM users WHERE email=? AND status='active' LIMIT 1").bind(email).first<{id:string;email:string}>();
  if (!user) return json(generic);
  const token = randomToken(32);
  const tokenId = crypto.randomUUID();
  const deliveryId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("UPDATE auth_tokens SET consumed_at=CURRENT_TIMESTAMP WHERE user_id=? AND purpose='password_reset' AND consumed_at IS NULL").bind(user.id),
    env.DB.prepare("INSERT INTO auth_tokens(id,user_id,purpose,token_hash,expires_at) VALUES(?,?,'password_reset',?,?)")
      .bind(tokenId,user.id,await sha256(token),new Date(Date.now()+30*60000).toISOString()),
    env.DB.prepare("INSERT INTO auth_email_delivery(id,user_id,purpose,status) VALUES(?,?,'password_reset','queued')").bind(deliveryId,user.id)
  ]);
  const resetUrl = new URL("/reset-password",request.url);
  resetUrl.searchParams.set("token",token);
  let sent=false;
  try { sent=await sendAuthEmail(env,email,"Reset your Circlo password",`Use this one-time link within 30 minutes to reset your Circlo password: ${resetUrl.toString()}\nIf you did not request this, ignore this email.`,`<h2>Reset your Circlo password</h2><p><a href="${resetUrl.toString()}">Reset password</a></p><p>This one-time link expires in 30 minutes.</p><p>If you did not request this, ignore this email.</p>`); }
  catch { /* Do not reveal account existence or delivery state. */ }
  await env.DB.prepare("UPDATE auth_email_delivery SET status=?,sent_at=CASE WHEN ?=1 THEN CURRENT_TIMESTAMP ELSE NULL END,last_error=CASE WHEN ?=1 THEN NULL ELSE 'Cloudflare Email Sending is not configured or delivery failed' END WHERE id=?")
    .bind(sent?"sent":"failed",sent?1:0,sent?1:0,deliveryId).run();
  return json(generic);
};
