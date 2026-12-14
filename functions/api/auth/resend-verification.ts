import { getAuthUser, json, randomToken, sameOrigin, sha256, sendAuthEmail, type PagesContext } from "../_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to continue." }, 401);
  if (user.emailVerified) return json({ ok: true, message: "Your email is already verified." });
  const recent = await env.DB.prepare("SELECT created_at FROM auth_email_delivery WHERE user_id=? AND purpose='email_verification' ORDER BY created_at DESC LIMIT 1")
    .bind(user.id).first<{created_at:string}>();
  if (recent && Date.now() - new Date(recent.created_at.replace(" ","T")+"Z").getTime() < 60000)
    return json({ error: "Please wait 60 seconds before requesting another code." }, 429);
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6,"0");
  const tokenId = crypto.randomUUID();
  const deliveryId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare("UPDATE auth_tokens SET consumed_at=CURRENT_TIMESTAMP WHERE user_id=? AND purpose='email_verification' AND consumed_at IS NULL").bind(user.id),
    env.DB.prepare("INSERT INTO auth_tokens(id,user_id,purpose,token_hash,expires_at) VALUES(?,?,'email_verification',?,?)")
      .bind(tokenId,user.id,await sha256(`${user.id}:${tokenId}:${code}`),new Date(Date.now()+15*60000).toISOString()),
    env.DB.prepare("INSERT INTO auth_email_delivery(id,user_id,purpose,status) VALUES(?,?,'email_verification','queued')").bind(deliveryId,user.id)
  ]);
  let sent=false;
  try { sent=await sendAuthEmail(env,user.email,"Your Circlo verification code",`Your Circlo verification code is ${code}. It expires in 15 minutes.`,`<h2>Verify your Circlo email</h2><p>Your code is <strong style="font-size:28px;letter-spacing:6px">${code}</strong></p><p>It expires in 15 minutes.</p>`); }
  catch { /* Delivery remains queued/failed for safe retry after domain setup. */ }
  await env.DB.prepare("UPDATE auth_email_delivery SET status=?,sent_at=CASE WHEN ?=1 THEN CURRENT_TIMESTAMP ELSE NULL END,last_error=CASE WHEN ?=1 THEN NULL ELSE 'Cloudflare Email Sending is not configured or delivery failed' END WHERE id=?")
    .bind(sent?"sent":"failed",sent?1:0,sent?1:0,deliveryId).run();
  return json({ ok: true, emailDeliveryReady: sent, message: sent ? "A new code has been sent." : "Email delivery is waiting for your Circlo domain to be connected." });
};
