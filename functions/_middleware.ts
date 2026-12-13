import { getAuthUser, rateLimit, sha256, type Env } from "./api/_shared/auth";
import { encryptSecurityIp, hashSecurityIp } from "./api/_shared/security-ip";
interface PagesContext {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
}

async function recordIncident(context: PagesContext, source: string, severity: string, status: number, message: string, userId: string | null): Promise<void> {
  const request = context.request;
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const agent = request.headers.get("User-Agent") || "";
  const encryptedIp = ip ? await encryptSecurityIp(context.env,ip) : null;
  const encryptedIpExpiresAt = new Date(Date.now()+30*86400000).toISOString();
  const metadata = {
    rayId: request.headers.get("CF-Ray") || null,
    colo: (request as Request & { cf?: { colo?: string } }).cf?.colo || null
  };
  await context.env.DB.prepare(`INSERT INTO system_incidents(id,source,severity,status,user_id,route,method,response_status,message,ip_hash,ip_encrypted,ip_encrypted_expires_at,user_agent_hash,metadata_json)
    VALUES(?,?,?,'open',?,?,?,?,?,?,?,?,?,?)`)
    .bind(
      crypto.randomUUID(), source, severity, userId,
      new URL(request.url).pathname.slice(0, 300),
      request.method.slice(0, 12), status, message.slice(0, 300),
      ip ? await sha256(ip) : null,
      encryptedIp,
      encryptedIpExpiresAt,
      agent ? await sha256(agent) : null,
      JSON.stringify(metadata)
    ).run();
}

export const onRequest = async (context: PagesContext): Promise<Response> => {
  let response: Response;
  const path = new URL(context.request.url).pathname;
  const clientIp = context.request.headers.get("CF-Connecting-IP") || "";
  if(clientIp){
    try{
      const ipHash=await hashSecurityIp(clientIp);
      const activeBlock=await context.env.DB.prepare("SELECT id,expires_at FROM security_ip_blocks WHERE ip_hash=? AND status='active' AND datetime(expires_at)>CURRENT_TIMESTAMP LIMIT 1").bind(ipHash).first<{id:string;expires_at:string}>();
      if(activeBlock){
        context.waitUntil((async()=>{
          await context.env.DB.prepare("INSERT INTO security_events(id,event_type,ip_hash,metadata_json) VALUES(?,?,?,?)").bind(crypto.randomUUID(),"blocked_ip_request",await sha256(clientIp),JSON.stringify({block_id:activeBlock.id,route:path,method:context.request.method})).run();
          await recordIncident(context,"security_alert","high",403,"Request denied by an active temporary IP block.",null);
        })().catch(()=>undefined));
        const response=new Response(JSON.stringify({error:"Access from this network address is temporarily restricted."}),{status:403,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
        const headers=new Headers(response.headers);
        headers.set("X-Content-Type-Options","nosniff");headers.set("Referrer-Policy","strict-origin-when-cross-origin");headers.set("X-Frame-Options","DENY");
        headers.set("Permissions-Policy","camera=(), microphone=(), geolocation=()");headers.set("Strict-Transport-Security","max-age=31536000; includeSubDomains");
        headers.set("Content-Security-Policy","default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'");
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }
    }catch{ /* Keep the site available if the optional block lookup is unavailable. */ }
  }
  const adminApi = path.startsWith("/api/admin/");
  if (adminApi) {
    try {
      const adminUser = await getAuthUser(context.request, context.env);
      if (!adminUser) {
        response = new Response(JSON.stringify({ error: "Sign in required." }), {
          status: 401,
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
        });
      } else {
        const hasAdminRole = await context.env.DB.prepare(
          "SELECT 1 AS ok FROM admin_roles WHERE user_id=? LIMIT 1"
        ).bind(adminUser.id).first<{ ok: number }>();
        if (!hasAdminRole) {
          response = new Response(JSON.stringify({ error: "Administrator access required." }), {
            status: 403,
            headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
          });
        } else if (!(await rateLimit(context.request, context.env, "admin_api_global", 300))) {
          context.waitUntil(recordIncident(context, "security_alert", "medium", 429, "Admin API rate limit exceeded.", adminUser.id).catch(() => undefined));
          response = new Response(JSON.stringify({ error: "Too many admin requests. Try again in 15 minutes." }), {
            status: 429,
            headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "900" }
          });
        } else {
          response = await context.next();
        }
      }
    } catch {
      response = new Response(JSON.stringify({ error: "Admin security check is temporarily unavailable." }), {
        status: 503,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "60" }
      });
    }
  } else {
    try {
      response = await context.next();
    } catch {
    context.waitUntil(recordIncident(context, "middleware_error", "critical", 500, "Unhandled request pipeline exception.", null).catch(() => undefined));
    response = new Response(JSON.stringify({ error: "An unexpected server error occurred." }), {
      status: 500,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
    });
    }
  }

  if (response.status >= 500 || (adminApi && (response.status === 401 || response.status === 403))) {
    const source = response.status >= 500 ? "http_error" : "admin_access_denied";
    const severity = response.status >= 500 ? "high" : response.status === 403 ? "medium" : "high";
    const message = response.status >= 500 ? "Server endpoint returned an error." : "Admin endpoint denied access.";
    const task = (async () => {
      const user = adminApi ? await getAuthUser(context.request, context.env).catch(() => null) : null;
      await recordIncident(context, source, severity, response.status, message, user?.id || null);
    })().catch(() => undefined);
    context.waitUntil(task);
  }

  if (context.request.method === "GET" || context.request.method === "POST") {
    const cleanup = (async () => {
      await context.env.DB.batch([context.env.DB.prepare("UPDATE system_incidents SET ip_encrypted=NULL WHERE ip_encrypted IS NOT NULL AND ip_encrypted_expires_at IS NOT NULL AND datetime(ip_encrypted_expires_at)<=CURRENT_TIMESTAMP"),context.env.DB.prepare("UPDATE security_ip_blocks SET ip_encrypted=NULL WHERE ip_encrypted IS NOT NULL AND datetime(expires_at)<=CURRENT_TIMESTAMP"),context.env.DB.prepare("UPDATE security_events SET ip_encrypted=NULL WHERE ip_encrypted IS NOT NULL AND ip_encrypted_expires_at IS NOT NULL AND datetime(ip_encrypted_expires_at)<=CURRENT_TIMESTAMP")]).catch(()=>undefined);
      const due = (await context.env.DB.prepare("SELECT id,user_id FROM account_deletion_requests WHERE status='pending' AND datetime(scheduled_for)<=CURRENT_TIMESTAMP ORDER BY scheduled_for LIMIT 10").all<{id:string;user_id:string}>()).results;
      for (const item of due) {
        await context.env.DB.prepare("DELETE FROM users WHERE id=? AND EXISTS(SELECT 1 FROM account_deletion_requests WHERE id=? AND user_id=? AND status='pending' AND datetime(scheduled_for)<=CURRENT_TIMESTAMP)").bind(item.user_id,item.id,item.user_id).run();
      }
    })().catch(() => undefined);
    context.waitUntil(cleanup);
  }
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("Content-Security-Policy", "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};
