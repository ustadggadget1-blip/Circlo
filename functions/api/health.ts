interface Env {
  DB: D1Database;
}

interface PagesContext {
  env: Env;
}

export const onRequestGet = async ({ env }: PagesContext): Promise<Response> => {
  try {
    const result = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    if (result?.ok !== 1) throw new Error("D1 health check returned an unexpected result");
    return Response.json({ ok: true, service: "circlo-api", database: "connected" }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch {
    return Response.json({ ok: false, service: "circlo-api", database: "unavailable" }, {
      status: 503,
      headers: { "Cache-Control": "no-store" }
    });
  }
};
