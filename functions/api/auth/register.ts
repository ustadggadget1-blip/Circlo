import { cookieHeader, hashPassword, json, randomToken, sha256, rateLimit, sameOrigin, sendAuthEmail, type PagesContext } from "../_shared/auth";
import { recordSecurityEventWithIp } from "../_shared/security-ip";

const ageOn = (birthday: string, now = new Date()): number => {
  const date = new Date(`${birthday}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== birthday) return -1;
  let age = now.getUTCFullYear() - date.getUTCFullYear();
  const beforeBirthday = now.getUTCMonth() < date.getUTCMonth() ||
    (now.getUTCMonth() === date.getUTCMonth() && now.getUTCDate() < date.getUTCDate());
  if (beforeBirthday) age--;
  return age;
};

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  let stage = "origin-check";
  try {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  stage = "rate-limit";
  if (!(await rateLimit(request, env, "register", 5))) return json({ error: "Too many attempts. Try again in 15 minutes." }, 429);
  stage = "read-request";
  let body: { email?: string; password?: string; username?: string; displayName?: string; birthday?: string; termsAccepted?: boolean };
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }

  stage = "validate-input";
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  const username = (body.username || "").trim().toLowerCase();
  const displayName = (body.displayName || "").trim().slice(0, 80);
  const birthday = body.birthday || "";
  const age = ageOn(birthday);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: "Enter a valid email address." }, 400);
  if (password.length < 12 || password.length > 128) return json({ error: "Password must contain 12–128 characters." }, 400);
  if (!/^[a-z0-9_]{3,30}$/.test(username)) return json({ error: "Username must be 3–30 characters using lowercase letters, numbers or underscores." }, 400);
  if (!displayName) return json({ error: "Enter your name." }, 400);
  if (age < 0) return json({ error: "Enter a valid birthday." }, 400);
  if (age < 13) return json({ error: "You must be at least 13 to use Circlo." }, 403);
  if (body.termsAccepted !== true) return json({ error: "You must agree to the Terms and Privacy Policy." }, 400);

  stage = "check-username";
  const existingUsername = await env.DB.prepare("SELECT 1 AS found FROM profiles WHERE username=? COLLATE NOCASE LIMIT 1").bind(username).first<{found:number}>();
  if (existingUsername) return json({ error: "That username is already taken." }, 409);
  stage = "prepare-account";
  const userId = crypto.randomUUID();
  const walletId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const sessionToken = randomToken(32);
  stage = "hash-session";
  const sessionHash = await sha256(sessionToken);
  stage = "hash-password";
  const passwordHash = await hashPassword(password);
  const sessionExpires = new Date(Date.now() + 30 * 86400000).toISOString();
  const tokenId = crypto.randomUUID();
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  stage = "hash-verification-code";
  const codeHash = await sha256(`${userId}:${tokenId}:${code}`);
  const tokenExpires = new Date(Date.now() + 15 * 60000).toISOString();

  try {
    stage = "database-create-account";
    const currentTerms = await env.DB.prepare("SELECT version FROM policy_versions WHERE document_key='terms' ORDER BY version DESC LIMIT 1").first<{version:number}>();
  const currentPrivacy = await env.DB.prepare("SELECT version FROM policy_versions WHERE document_key='privacy' ORDER BY version DESC LIMIT 1").first<{version:number}>();
  const termsVersion = currentTerms?.version || 1;
  const privacyVersion = currentPrivacy?.version || 1;
  const acceptedIp = request.headers.get("CF-Connecting-IP") || null;
  const acceptedAgent = request.headers.get("User-Agent") || null;
  await env.DB.batch([
      env.DB.prepare("INSERT INTO users(id,email,password_hash,status) VALUES(?,?,?,'active')").bind(userId, email, passwordHash),
      env.DB.prepare("INSERT INTO profiles(user_id,username,display_name,birthday,terms_accepted_at,accepted_terms_version,accepted_privacy_version) VALUES(?,?,?,?,CURRENT_TIMESTAMP,?,?)").bind(userId, username, displayName, birthday, termsVersion, privacyVersion),
      env.DB.prepare("INSERT INTO policy_acceptances(id,user_id,document_key,version,ip_address,user_agent) VALUES(?,?,'terms',?,?,?)").bind(crypto.randomUUID(),userId,termsVersion,acceptedIp,acceptedAgent),
      env.DB.prepare("INSERT INTO policy_acceptances(id,user_id,document_key,version,ip_address,user_agent) VALUES(?,?,'privacy',?,?,?)").bind(crypto.randomUUID(),userId,privacyVersion,acceptedIp,acceptedAgent),
      env.DB.prepare("INSERT INTO wallets(id,user_id,currency,balance_minor) VALUES(?,?,'USD',0)").bind(walletId, userId),
      env.DB.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)").bind(sessionId, userId, sessionHash, sessionExpires),
      env.DB.prepare("INSERT INTO auth_tokens(id,user_id,purpose,token_hash,expires_at) VALUES(?,?,'email_verification',?,?)").bind(tokenId, userId, codeHash, tokenExpires),
      env.DB.prepare("INSERT INTO auth_email_delivery(id,user_id,purpose,status) VALUES(?,?,'email_verification','queued')").bind(crypto.randomUUID(), userId)
    ]);
    stage = "send-verification-email";
    let emailSent = false;
    try {
      emailSent = await sendAuthEmail(env, email, "Your Circlo verification code",
        `Your Circlo verification code is ${code}. It expires in 15 minutes. If you did not create this account, ignore this email.`,
        `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto"><h2>Verify your Circlo email</h2><p>Enter this code in Circlo:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px">${code}</p><p>This code expires in 15 minutes.</p><p>If you did not create this account, ignore this email.</p></div>`);
      await env.DB.prepare("UPDATE auth_email_delivery SET status=?,sent_at=CASE WHEN ?=1 THEN CURRENT_TIMESTAMP ELSE NULL END,last_error=CASE WHEN ?=1 THEN NULL ELSE 'Cloudflare Email Sending is not configured' END WHERE user_id=? AND purpose='email_verification' AND status='queued'").bind(emailSent?"sent":"failed",emailSent?1:0,emailSent?1:0,userId).run();
    } catch {
      await env.DB.prepare("UPDATE auth_email_delivery SET status='failed',last_error='Cloudflare Email Sending is not configured or delivery failed' WHERE user_id=? AND purpose='email_verification' AND status='queued'").bind(userId).run();
    }
    stage = "record-security-event";
    await recordSecurityEventWithIp(request, env, userId, "account_registered");
    return json({
      ok: true,
      verificationRequired: true,
      emailDeliveryReady: emailSent,
      message: emailSent ? "Check your email for a six-digit verification code." : "Your account is created, but email delivery is waiting for your Circlo domain to be connected.",
      user: { id: userId, email, username, display_name: displayName, emailVerified:false, verified:false, verifiedUntil:null, verifiedSource:null }
    }, 201, { "Set-Cookie": cookieHeader(sessionToken) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/UNIQUE|constraint/i.test(message)) {
      const usernameTaken = await env.DB.prepare("SELECT 1 AS found FROM profiles WHERE username=? COLLATE NOCASE LIMIT 1").bind(username).first<{found:number}>();
      if (usernameTaken) return json({ error: "That username is already taken." }, 409);
      return json({ error: "Account could not be created. If you already have an account, try signing in instead." }, 409);
    }
    console.error("Circlo account creation failed at stage:", stage, error);
    return json({ error: "Account creation failed. Please try again.", reference: stage }, 500);
  }
  } catch (error) {
    console.error("Circlo registration request failed at stage:", stage, error);
    return json({ error: "Registration service is temporarily unavailable. Please try again.", reference: stage }, 500);
  }
};
