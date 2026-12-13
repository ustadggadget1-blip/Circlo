export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success?: boolean }>;
  run(): Promise<unknown>;
}
export interface D1Database {
  prepare(sql: string): D1Statement;
  batch<T = unknown>(statements: D1Statement[]): Promise<T[]>;
}
export interface R2ObjectBody { body: ReadableStream; httpMetadata?: { contentType?: string }; }
export interface R2Bucket {
 put(key:string,value:ArrayBuffer|ArrayBufferView|ReadableStream,options?:{httpMetadata?:{contentType?:string};customMetadata?:Record<string,string>}):Promise<unknown>;
 get(key:string):Promise<R2ObjectBody|null>;
 delete(key:string):Promise<void>;
}
export interface Env { DB: D1Database; MEDIA: R2Bucket; CLOUDFLARE_EMAIL_API_TOKEN?: string; CLOUDFLARE_ACCOUNT_ID?: string; EMAIL_FROM?: string; FLW_SECRET_KEY?: string; FLW_SECRET_HASH?: string; PAYOUT_ENCRYPTION_KEY?: string; }
export interface PagesContext { request: Request; env: Env; }

const COOKIE = "__Host-circlo_session";
const SESSION_DAYS = 30;
// Cloudflare Workers currently rejects PBKDF2 iteration counts above 100,000.
// Store the count in each hash so parameters remain explicit and can be migrated later.
const PBKDF2_ITERATIONS = 100000;

const base64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};
const fromBase64 = (value: string): Uint8Array => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};
export const randomToken = (size = 32): string => base64(crypto.getRandomValues(new Uint8Array(size)));
export const sha256 = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(digest));
};
export const json = (data: unknown, status = 200, extraHeaders?: HeadersInit): Response => {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
};
export const sameOrigin = (request: Request): boolean => {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
};

export const hashPassword = async (password: string): Promise<string> => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, key, 256);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${base64(salt)}$${base64(new Uint8Array(bits))}`;
};
const equalBytes = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
};
export const verifyPassword = async (password: string, encoded: string): Promise<boolean> => {
  const [algorithm, roundsText, saltText, hashText] = encoded.split("$");
  const rounds = Number(roundsText);
  if (algorithm !== "pbkdf2" || !Number.isInteger(rounds) || rounds < 100000 || rounds > 100000 || !saltText || !hashText) return false;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromBase64(saltText), iterations: rounds, hash: "SHA-256" }, key, 256);
    return equalBytes(new Uint8Array(bits), fromBase64(hashText));
  } catch {
    return false;
  }
};

export const getCookieToken = (request: Request): string | null => {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === COOKIE) return value.join("=") || null;
  }
  return null;
};
export const cookieHeader = (token: string, maxAge = SESSION_DAYS * 86400): string =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export const createSession = async (env: Env, userId: string, sessionDays = SESSION_DAYS): Promise<{ token: string; sessionId: string }> => {
  const token = randomToken(32);
  const sessionId = crypto.randomUUID();
  const tokenHash = await sha256(token);
  const expiresAt = new Date(Date.now() + sessionDays * 86400000).toISOString();
  await env.DB.prepare("INSERT INTO sessions(id,user_id,token_hash,expires_at,last_seen_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP)")
    .bind(sessionId, userId, tokenHash, expiresAt).run();
  return { token, sessionId };
};

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  display_name: string;
  account_type: string;
  verified: number;
}
export const getAuthUser = async (request: Request, env: Env): Promise<AuthUser | null> => {
  const token = getCookieToken(request);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const user=await env.DB.prepare(`SELECT u.id,u.email,p.username,p.display_name,p.account_type,p.verified
    FROM sessions s JOIN users u ON u.id=s.user_id
    JOIN profiles p ON p.user_id=u.id
    WHERE s.token_hash=? AND s.revoked_at IS NULL AND datetime(s.expires_at)>CURRENT_TIMESTAMP AND u.status='active' AND u.deactivated_at IS NULL
    AND (NOT EXISTS(SELECT 1 FROM admin_roles ar WHERE ar.user_id=u.id) OR datetime(coalesce(s.last_seen_at,s.created_at))>datetime('now','-30 minutes'))`)
    .bind(tokenHash).first<AuthUser>();
  if(user)await env.DB.prepare("UPDATE sessions SET last_seen_at=CURRENT_TIMESTAMP WHERE token_hash=? AND revoked_at IS NULL").bind(tokenHash).run();
  return user;
};

export const rateLimit = async (request: Request, env: Env, action: string, maxAttempts: number): Promise<boolean> => {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const keyHash = await sha256(`${action}:${ip}`);
  await env.DB.prepare(`INSERT INTO auth_rate_limits(key_hash,action,window_started_at,attempts)
    VALUES(?,?,CURRENT_TIMESTAMP,1)
    ON CONFLICT(key_hash,action) DO UPDATE SET
      attempts=CASE WHEN auth_rate_limits.window_started_at<=datetime('now','-15 minutes') THEN 1 ELSE auth_rate_limits.attempts+1 END,
      window_started_at=CASE WHEN auth_rate_limits.window_started_at<=datetime('now','-15 minutes') THEN CURRENT_TIMESTAMP ELSE auth_rate_limits.window_started_at END,
      blocked_until=CASE WHEN auth_rate_limits.window_started_at<=datetime('now','-15 minutes') THEN NULL ELSE auth_rate_limits.blocked_until END`)
    .bind(keyHash, action).run();
  const row = await env.DB.prepare("SELECT attempts,blocked_until FROM auth_rate_limits WHERE key_hash=? AND action=?")
    .bind(keyHash, action).first<{ attempts: number; blocked_until: string | null }>();
  if (!row) return false;
  if (row.blocked_until && new Date(row.blocked_until.replace(" ", "T") + "Z").getTime() > Date.now()) return false;
  if (row.attempts > maxAttempts) {
    await env.DB.prepare("UPDATE auth_rate_limits SET blocked_until=datetime('now','+15 minutes') WHERE key_hash=? AND action=?")
      .bind(keyHash, action).run();
    return false;
  }
  return true;
};

export const recordSecurityEvent = async (request: Request, env: Env, userId: string | null, eventType: string): Promise<void> => {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const agent = request.headers.get("User-Agent") || "";
  await env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,ip_hash,user_agent_hash) VALUES(?,?,?,?,?)")
    .bind(crypto.randomUUID(), userId, eventType, ip ? await sha256(ip) : null, agent ? await sha256(agent) : null).run();
};

export const loginLockKey = async (email: string, ip: string): Promise<string> =>
  sha256(`login-failure:${email.toLowerCase()}: ${ip}`);

export const checkLoginLock = async (env: Env, key: string): Promise<boolean> => {
  const row = await env.DB.prepare("SELECT blocked_until FROM auth_login_failures WHERE key_hash=?")
    .bind(key).first<{ blocked_until: string | null }>();
  return !row?.blocked_until || new Date(row.blocked_until.replace(" ", "T") + "Z").getTime() <= Date.now();
};

export const recordLoginFailure = async (env: Env, key: string): Promise<boolean> => {
  await env.DB.prepare(`INSERT INTO auth_login_failures(key_hash,attempts,window_started_at,updated_at)
    VALUES(?,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
    ON CONFLICT(key_hash) DO UPDATE SET
      attempts=CASE WHEN auth_login_failures.window_started_at<=datetime('now','-10 minutes') THEN 1 ELSE auth_login_failures.attempts+1 END,
      window_started_at=CASE WHEN auth_login_failures.window_started_at<=datetime('now','-10 minutes') THEN CURRENT_TIMESTAMP ELSE auth_login_failures.window_started_at END,
      blocked_until=CASE WHEN auth_login_failures.window_started_at<=datetime('now','-10 minutes') THEN NULL
        WHEN auth_login_failures.attempts+1>=5 THEN datetime('now','+10 minutes') ELSE auth_login_failures.blocked_until END,
      updated_at=CURRENT_TIMESTAMP`).bind(key).run();
  const row = await env.DB.prepare("SELECT blocked_until FROM auth_login_failures WHERE key_hash=?")
    .bind(key).first<{ blocked_until: string | null }>();
  return !!row?.blocked_until && new Date(row.blocked_until.replace(" ", "T") + "Z").getTime() > Date.now();
};

export const clearLoginFailures = async (env: Env, key: string): Promise<void> => {
  await env.DB.prepare("DELETE FROM auth_login_failures WHERE key_hash=?").bind(key).run();
};

export const sendAuthEmail = async (env: Env, to: string, subject: string, textBody: string, htmlBody: string): Promise<boolean> => {
  const token = env.CLOUDFLARE_EMAIL_API_TOKEN;
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const from = env.EMAIL_FROM;
  if (!token || !accountId || !from) return false;
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/email/sending/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, from, subject, text: textBody, html: htmlBody })
  });
  const result = await response.json().catch(() => null) as { success?: boolean; result?: { delivered?: string[]; queued?: string[]; suppressed_recipients?: string[] }; errors?: Array<{message?:string}> } | null;
  if (!response.ok || !result?.success) throw new Error(result?.errors?.[0]?.message || "Cloudflare Email Sending failed.");
  return !!(result.result?.delivered?.includes(to) || result.result?.queued?.includes(to));
};
