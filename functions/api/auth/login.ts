import { cookieHeader, createSession, json, loginLockKey, checkLoginLock, recordLoginFailure, clearLoginFailures, sameOrigin, verifyPassword, decryptAdminTotpSecret, sha256, verifyAdminTotp, type PagesContext } from "../_shared/auth";
import { recordSecurityEventWithIp } from "../_shared/security-ip";

interface LoginRow { id: string; email: string; password_hash: string; status: string; username: string; display_name: string; account_type: string; verified: number; emailVerified:number; verifiedUntil:string|null; verifiedSource:string|null; }

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);

  let body: { email?: string; password?: string; keepSignedIn?: boolean; totpCode?: string };
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  if (!email || !password || email.length > 254 || password.length > 128) return json({ error: "Invalid email or password." }, 400);

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const lockKey = await loginLockKey(email, ip);
  if (!(await checkLoginLock(env, lockKey))) {
    await recordSecurityEventWithIp(request, env, null, "login_rate_limited");
    return json({ error: "Too many attempts. Try again in 10 minutes." }, 429);
  }

  const user = await env.DB.prepare(`SELECT u.id,u.email,u.password_hash,u.status,p.username,p.display_name,p.account_type,
    CASE WHEN u.email_verified_at IS NOT NULL THEN 1 ELSE 0 END AS emailVerified,
    CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
    CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,
    CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_source ELSE NULL END AS verifiedSource
    FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.email=? AND u.deactivated_at IS NULL LIMIT 1`).bind(email).first<LoginRow>();
  const isAdminAccount = user ? !!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? LIMIT 1").bind(user.id).first()) : false;
  if (!user || user.status !== "active" || !(await verifyPassword(password, user.password_hash))) {
    await recordSecurityEventWithIp(request, env, user?.id || null, isAdminAccount ? "admin_login_failed" : "login_failed");
    const locked = await recordLoginFailure(env, lockKey);
    return locked
      ? json({ error: "Too many attempts. Try again in 10 minutes." }, 429)
      : json({ error: "Email or password is incorrect" }, 401);
  }
  if (isAdminAccount) {
    const mfa = await env.DB.prepare("SELECT totp_enabled,totp_secret_encrypted,last_used_step,recovery_codes_json FROM admin_security_settings WHERE user_id=?").bind(user.id).first<any>();
    if (mfa?.totp_enabled) {
      if (!body.totpCode) {
        await recordSecurityEventWithIp(request, env, user.id, "admin_mfa_challenge_issued");
        return json({ ok: true, mfaRequired: true });
      }
      if (!env.ADMIN_MFA_ENCRYPTION_KEY || !mfa.totp_secret_encrypted) return json({ error: "Admin MFA is temporarily unavailable. Contact the platform owner." }, 503);
      let matchedStep: number | null = null;
      try {
        const secret = await decryptAdminTotpSecret(env, String(mfa.totp_secret_encrypted));
        matchedStep = await verifyAdminTotp(secret, String(body.totpCode).trim(), Date.now(), mfa.last_used_step === null ? null : Number(mfa.last_used_step));
      } catch {
        return json({ error: "Admin MFA verification is unavailable. Contact the platform owner." }, 503);
      }
      let recoveryUsed = false;
      if (matchedStep === null) {
        const suppliedHash = await sha256(String(body.totpCode).trim().toUpperCase());
        let recoveryHashes: string[] = [];
        try { recoveryHashes = JSON.parse(String(mfa.recovery_codes_json || "[]")); } catch { recoveryHashes = []; }
        const index = Array.isArray(recoveryHashes) ? recoveryHashes.indexOf(suppliedHash) : -1;
        if (index >= 0) {
          const nextHashes = recoveryHashes.filter((_: string, i: number) => i !== index);
          const consumedRecovery = await env.DB.prepare("UPDATE admin_security_settings SET recovery_codes_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND totp_enabled=1 AND recovery_codes_json=? RETURNING user_id")
            .bind(JSON.stringify(nextHashes), user.id, String(mfa.recovery_codes_json || "[]")).first<{ user_id: string }>();
          recoveryUsed = !!consumedRecovery;
        }
        if (!recoveryUsed) {
          await recordSecurityEventWithIp(request, env, user.id, "admin_mfa_failed");
          const locked = await recordLoginFailure(env, lockKey);
          return locked ? json({ error: "Too many attempts. Try again in 10 minutes." }, 429) : json({ error: "Authenticator or recovery code is invalid or has already been used." }, 401);
        }
        await recordSecurityEventWithIp(request, env, user.id, "admin_mfa_recovery_code_used");
      } else {
        const consumed = await env.DB.prepare("UPDATE admin_security_settings SET last_used_step=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND totp_enabled=1 AND (last_used_step IS NULL OR last_used_step<?) RETURNING user_id")
          .bind(matchedStep, user.id, matchedStep).first<{ user_id: string }>();
        if (!consumed) {
          await recordSecurityEventWithIp(request, env, user.id, "admin_mfa_replay_blocked");
          return json({ error: "That authenticator code has already been used. Wait for the next code." }, 401);
        }
        await recordSecurityEventWithIp(request, env, user.id, "admin_mfa_verified");
      }
    }
  }
  await clearLoginFailures(env, lockKey);
  const sessionDays = body.keepSignedIn === false ? 1 : 30;
  const session = await createSession(env, user.id, sessionDays);
  await recordSecurityEventWithIp(request, env, user.id, isAdminAccount ? "admin_login_succeeded" : "login_succeeded");
  return json({ ok: true, user: { id: user.id, email: user.email, username: user.username, display_name: user.display_name, account_type: user.account_type, emailVerified:!!user.emailVerified, verified: !!user.verified, verifiedUntil:user.verifiedUntil, verifiedSource:user.verifiedSource } }, 200, { "Set-Cookie": cookieHeader(session.token, sessionDays * 86400) });
};
