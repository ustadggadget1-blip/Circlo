import {
  decryptAdminTotpSecret, encryptAdminTotpSecret, generateTotpSecret,
  getAuthUser, json, randomToken, rateLimit, sameOrigin, sha256, verifyAdminTotp, type PagesContext
} from "../../_shared/auth";

async function guard(request: Request, env: any, statusCheck = false) {
  const user = await getAuthUser(request, env);
  if (!user) return { user: null, response: json({ error: "Sign in required." }, 401) };
  if (!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area='owner' LIMIT 1").bind(user.id).first())) {
    return { user: null, response: json({ error: "Owner access required." }, 403) };
  }
  // Status polling is read-only and has its own generous limit. It must never
  // consume the verification/change budget used by actual MFA operations.
  if (statusCheck && !(await rateLimit(request, env, "admin_mfa_status", 120))) {
    return { user: null, response: json({ error: "Security status is being requested too frequently. Wait a little and refresh." }, 429) };
  }
  return { user, response: null };
}

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const g = await guard(request, env, true);
  if (g.response) return g.response;
  const row = await env.DB.prepare("SELECT totp_enabled,pending_expires_at FROM admin_security_settings WHERE user_id=?").bind(g.user!.id).first<any>();
  return json({
    enabled: !!row?.totp_enabled,
    pending: !!row?.pending_expires_at && new Date(String(row.pending_expires_at).replace(" ", "T") + "Z").getTime() > Date.now(),
    encryptionConfigured: !!env.ADMIN_MFA_ENCRYPTION_KEY && env.ADMIN_MFA_ENCRYPTION_KEY.length >= 32
  });
};

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const g = await guard(request, env);
  if (g.response) return g.response;
  if (!env.ADMIN_MFA_ENCRYPTION_KEY || env.ADMIN_MFA_ENCRYPTION_KEY.length < 32) {
    return json({ error: "Owner MFA is not configured on the server. Add ADMIN_MFA_ENCRYPTION_KEY to the Circlo and Circlo Admin production secrets first." }, 503);
  }
  let body: any;
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const action = String(body?.action || "");
  // Rate-limit sensitive actions independently. The per-owner action key is
  // still combined with Cloudflare's connecting IP by rateLimit().
  if (action === "confirm") {
    if (!(await rateLimit(request, env, "admin_mfa_confirm:" + g.user!.id, 6))) {
      return json({ error: "Too many authenticator verification attempts. Wait 15 minutes before trying again." }, 429);
    }
  } else if (action === "setup" || action === "disable") {
    if (!(await rateLimit(request, env, "admin_mfa_change:" + g.user!.id, 8))) {
      return json({ error: "Too many MFA changes. Wait 15 minutes before trying again." }, 429);
    }
  }

  if (action === "setup") {
    const current = await env.DB.prepare("SELECT totp_enabled FROM admin_security_settings WHERE user_id=?").bind(g.user!.id).first<any>();
    if (current?.totp_enabled) return json({ error: "Authenticator MFA is already enabled." }, 409);
    const secret = generateTotpSecret();
    const encrypted = await encryptAdminTotpSecret(env, secret);
    await env.DB.prepare(`INSERT INTO admin_security_settings(user_id,pending_secret_encrypted,pending_expires_at,totp_enabled,updated_at)
      VALUES(?,?,datetime('now','+10 minutes'),0,CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET pending_secret_encrypted=excluded.pending_secret_encrypted,pending_expires_at=excluded.pending_expires_at,updated_at=CURRENT_TIMESTAMP`)
      .bind(g.user!.id, encrypted).run();
    const label = encodeURIComponent("Circlo Owner (" + g.user!.email + ")");
    const issuer = encodeURIComponent("Circlo");
    return json({ ok: true, secret, otpauthUri: "otpauth://totp/" + label + "?secret=" + secret + "&issuer=" + issuer + "&algorithm=SHA1&digits=6&period=30", expiresInSeconds: 600 });
  }

  if (action === "confirm") {
    const code = String(body?.code || "").trim();
    if (!/^\d{6}$/.test(code)) return json({ error: "Enter the six-digit code from your authenticator app." }, 400);
    const row = await env.DB.prepare("SELECT pending_secret_encrypted,pending_expires_at FROM admin_security_settings WHERE user_id=?").bind(g.user!.id).first<any>();
    if (!row?.pending_secret_encrypted || !row.pending_expires_at || new Date(String(row.pending_expires_at).replace(" ", "T") + "Z").getTime() <= Date.now()) {
      return json({ error: "Your setup code expired. Start MFA setup again." }, 409);
    }
    const secret = await decryptAdminTotpSecret(env, String(row.pending_secret_encrypted));
    const step = await verifyAdminTotp(secret, code);
    if (step === null) return json({ error: "That authenticator code is invalid or expired. Check your phone time and try again." }, 401);
    const recoveryCodes = Array.from({ length: 10 }, () => randomToken(12).toUpperCase());
    const recoveryHashes = await Promise.all(recoveryCodes.map(code => sha256(code)));
    const enabled = await env.DB.prepare(`UPDATE admin_security_settings SET totp_secret_encrypted=pending_secret_encrypted,pending_secret_encrypted=NULL,pending_expires_at=NULL,totp_enabled=1,last_used_step=?,recovery_codes_json=?,enabled_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND pending_secret_encrypted=? AND pending_expires_at>CURRENT_TIMESTAMP RETURNING user_id`)
      .bind(step, JSON.stringify(recoveryHashes), g.user!.id, row.pending_secret_encrypted).first<{ user_id: string }>();
    if (!enabled) return json({ error: "MFA setup expired or changed. Start setup again." }, 409);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), g.user!.id, "owner_mfa_enabled", "admin_security", g.user!.id, JSON.stringify({ totp_enabled: 0 }), JSON.stringify({ totp_enabled: 1 }), "Owner enabled authenticator-based MFA."),
      env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,metadata_json) VALUES(?,?,?,?)")
        .bind(crypto.randomUUID(), g.user!.id, "owner_mfa_enabled", JSON.stringify({ method: "totp" }))
    ]);
    return json({ ok: true, enabled: true, recoveryCodes });
  }

  if (action === "disable") {
    const code = String(body?.code || "").trim();
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
    if (reason.length < 8) return json({ error: "Provide a reason of at least 8 characters to disable MFA." }, 400);
    const row = await env.DB.prepare("SELECT totp_secret_encrypted,last_used_step,totp_enabled,recovery_codes_json FROM admin_security_settings WHERE user_id=?").bind(g.user!.id).first<any>();
    if (!row?.totp_enabled || !row.totp_secret_encrypted) return json({ error: "Authenticator MFA is not enabled." }, 409);
    const secret = await decryptAdminTotpSecret(env, String(row.totp_secret_encrypted));
    const step = await verifyAdminTotp(secret, code, Date.now(), row.last_used_step === null ? null : Number(row.last_used_step));
    if (step !== null) {
      const consumed = await env.DB.prepare("UPDATE admin_security_settings SET last_used_step=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND totp_enabled=1 AND (last_used_step IS NULL OR last_used_step<?) RETURNING user_id")
        .bind(step, g.user!.id, step).first<{ user_id: string }>();
      if (!consumed) return json({ error: "That authenticator code has already been used." }, 401);
    } else {
      const recoveryHash = await sha256(code.toUpperCase());
      let recoveryHashes: string[] = [];
      try { recoveryHashes = JSON.parse(String(row.recovery_codes_json || "[]")); } catch { recoveryHashes = []; }
      const index = Array.isArray(recoveryHashes) ? recoveryHashes.indexOf(recoveryHash) : -1;
      if (index < 0) return json({ error: "Authenticator or unused recovery code is invalid." }, 401);
      const nextHashes = recoveryHashes.filter((_: string, i: number) => i !== index);
      const consumedRecovery = await env.DB.prepare("UPDATE admin_security_settings SET recovery_codes_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND totp_enabled=1 AND recovery_codes_json=? RETURNING user_id")
        .bind(JSON.stringify(nextHashes), g.user!.id, String(row.recovery_codes_json || "[]")).first<{ user_id: string }>();
      if (!consumedRecovery) return json({ error: "That recovery code has already been used." }, 401);
    }
    await env.DB.batch([
      env.DB.prepare("UPDATE admin_security_settings SET totp_enabled=0,totp_secret_encrypted=NULL,pending_secret_encrypted=NULL,pending_expires_at=NULL,last_used_step=NULL,recovery_codes_json='[]',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND totp_enabled=1")
        .bind(g.user!.id),
      env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), g.user!.id, "owner_mfa_disabled", "admin_security", g.user!.id, JSON.stringify({ totp_enabled: 1 }), JSON.stringify({ totp_enabled: 0 }), reason),
      env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,metadata_json) VALUES(?,?,?,?)")
        .bind(crypto.randomUUID(), g.user!.id, "owner_mfa_disabled", JSON.stringify({ reason }))
    ]);
    return json({ ok: true, enabled: false });
  }

  return json({ error: "Unsupported MFA action." }, 400);
};
