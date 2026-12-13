import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";

async function owner(request: Request, env: any) {
  const user = await getAuthUser(request, env);
  if (!user) return { user: null, error: json({ error: "Sign in required." }, 401) };
  const role = await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area='owner' LIMIT 1").bind(user.id).first();
  if (!role) return { user: null, error: json({ error: "Owner access required." }, 403) };
  return { user, error: null };
}
export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const auth = await owner(request, env); if (auth.error) return auth.error;
  const url = new URL(request.url), q = (url.searchParams.get("q") || "").trim().slice(0, 120);
  const [enabled, guidance, knowledge, logs, dailyLimit] = await Promise.all([
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='circlo_ai_enabled'").first<any>(),
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='circlo_ai_owner_guidance'").first<any>(),
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='circlo_ai_knowledge'").first<any>(),
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='circlo_ai_daily_limit'").first<any>(),
    env.DB.prepare(`SELECT m.id,m.conversationId AS conversation_id,m.userId AS user_id,m.text AS user_message,
        coalesce(a.text,'') AS assistant_message,'Circlo AI' AS model_name,m.createdAt AS created_at,p.username,p.display_name,u.email
      FROM ai_messages m
      LEFT JOIN ai_messages a ON a.userId=m.userId AND a.clientId='assistant:'||m.clientId AND a.deletedAt IS NULL
      LEFT JOIN profiles p ON p.user_id=m.userId LEFT JOIN users u ON u.id=m.userId
      WHERE m.role='user' AND m.deletedAt IS NULL
        AND (?='' OR m.text LIKE '%'||?||'%' OR a.text LIKE '%'||?||'%' OR p.username LIKE '%'||?||'%')
      ORDER BY m.createdAt DESC LIMIT 150`).bind(q,q,q,q).all()
  ]);
  return json({ enabled: enabled?.setting_value !== "0", guidance: guidance?.setting_value || "", knowledge: knowledge?.setting_value || "", dailyLimit: Number(dailyLimit?.setting_value || 50), logs: logs.results || [] });
};
export const onRequestPatch = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const auth = await owner(request, env); if (auth.error) return auth.error;
  let body: any; try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  const guidance = typeof body.guidance === "string" ? body.guidance.trim() : "";
  const knowledge = typeof body.knowledge === "string" ? body.knowledge.trim() : "";
  const dailyLimit = Number(body.dailyLimit ?? 50);
  if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 10000) return json({ error: "Daily message limit must be between 1 and 10,000." }, 400);
  if (reason.length < 8) return json({ error: "Provide an audit reason of at least 8 characters." }, 400);
  if (guidance.length > 6000 || knowledge.length > 12000) return json({ error: "Owner guidance is limited to 6,000 characters and app knowledge to 12,000 characters." }, 400);
  if (typeof body.enabled !== "boolean") return json({ error: "Choose whether Circlo AI should be enabled." }, 400);
  const values = [
    ["circlo_ai_enabled", body.enabled ? "1" : "0"],
    ["circlo_ai_owner_guidance", guidance],
    ["circlo_ai_knowledge", knowledge],
    ["circlo_ai_daily_limit", String(dailyLimit)]
  ] as const;
  const statements: any[] = [];
  for (const [key, value] of values) {
    const before = await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(key).first<any>();
    statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value,updated_by,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(key, value, auth.user!.id));
    statements.push(env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(), auth.user!.id, "circlo_ai_setting_updated", "setting", key, JSON.stringify(before || null), JSON.stringify({ value }), reason));
  }
  await env.DB.batch(statements);
  return json({ ok: true });
};
