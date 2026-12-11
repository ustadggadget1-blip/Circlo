import type { Env } from "./api/_shared/auth";
interface PagesContext {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
}
export const onRequest = async (context: PagesContext): Promise<Response> => {
  const response = await context.next();
  if (context.request.method === "GET" || context.request.method === "POST") {
    const cleanup = (async () => {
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
