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
export interface Env { DB: D1Database; MEDIA: R2Bucket; AI?: { run(model:string,input:unknown):Promise<unknown> }; CLOUDFLARE_EMAIL_API_TOKEN?: string; CLOUDFLARE_ACCOUNT_ID?: string; EMAIL_FROM?: string; FLW_SECRET_KEY?: string; FLW_SECRET_HASH?: string; PAYOUT_ENCRYPTION_KEY?: string; ADMIN_MFA_ENCRYPTION_KEY?: string; }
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
  emailVerified: number;
  verifiedUntil: string | null;
  verifiedSource: string | null;
  verifiedGrantedBy: string | null;
}
export const getAuthUser = async (request: Request, env: Env): Promise<AuthUser | null> => {
  const token = getCookieToken(request);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const user=await env.DB.prepare(`SELECT u.id,u.email,p.username,p.display_name,p.account_type,
    CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
    CASE WHEN u.email_verified_at IS NOT NULL THEN 1 ELSE 0 END AS emailVerified,
    CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,
    CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_source ELSE NULL END AS verifiedSource,
    u.verified_granted_by AS verifiedGrantedBy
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


const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const generateTotpSecret = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let bits = 0, value = 0, output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += base32Alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += base32Alphabet[(value << (5 - bits)) & 31];
  return output;
};
const decodeBase32 = (input: string): Uint8Array => {
  const normalized = input.toUpperCase().replace(/=+$/g, "").replace(/\s+/g, "");
  let bits = 0, value = 0;
  const output: number[] = [];
  for (const char of normalized) {
    const index = base32Alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid authenticator secret.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(output);
};
const mfaAesKey = async (env: Env): Promise<CryptoKey> => {
  const secret = env.ADMIN_MFA_ENCRYPTION_KEY;
  if (!secret || secret.length < 32) throw new Error("ADMIN_MFA_ENCRYPTION_KEY must be configured with at least 32 characters.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
};
export const encryptAdminTotpSecret = async (env: Env, secret: string): Promise<string> => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await mfaAesKey(env), new TextEncoder().encode(secret));
  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(encrypted), iv.length);
  return base64(combined);
};
export const decryptAdminTotpSecret = async (env: Env, encoded: string): Promise<string> => {
  const combined = fromBase64(encoded);
  if (combined.length < 29) throw new Error("Stored authenticator secret is invalid.");
  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await mfaAesKey(env), ciphertext);
  return new TextDecoder().decode(decrypted);
};
const totpAtStep = async (secret: string, step: number): Promise<string> => {
  const key = await crypto.subtle.importKey("raw", decodeBase32(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const counter = new Uint8Array(8);
  let value = BigInt(step);
  for (let index = 7; index >= 0; index--) {
    counter[index] = Number(value & 255n);
    value >>= 8n;
  }
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const offset = digest[digest.length - 1] & 15;
  const binary = ((digest[offset] & 127) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];
  return String(binary % 1000000).padStart(6, "0");
};
export const verifyAdminTotp = async (secret: string, supplied: string, now = Date.now(), lastUsedStep: number | null = null): Promise<number | null> => {
  if (!/^\d{6}$/.test(supplied)) return null;
  const currentStep = Math.floor(now / 30000);
  for (const step of [currentStep - 1, currentStep, currentStep + 1]) {
    if (step < 0 || (lastUsedStep !== null && step <= lastUsedStep)) continue;
    const expected = await totpAtStep(secret, step);
    let difference = 0;
    for (let i = 0; i < 6; i++) difference |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
    if (difference === 0) return step;
  }
  return null;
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
