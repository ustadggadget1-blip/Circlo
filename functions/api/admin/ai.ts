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
  const [enabled, guidance, knowledge, logs] = await Promise.all([
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='circlo_ai_enabled'").first<any>(),
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='circlo_ai_owner_guidance'").first<any>(),
    env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='circlo_ai_knowledge'").first<any>(),
    env.DB.prepare(`SELECT l.id,l.conversation_id,l.user_id,l.user_message,l.assistant_message,l.model_name,l.created_at,p.username,p.display_name,u.email
      FROM circlo_ai_logs l LEFT JOIN profiles p ON p.user_id=l.user_id LEFT JOIN users u ON u.id=l.user_id
      WHERE (?='' OR l.user_message LIKE '%'||?||'%' OR l.assistant_message LIKE '%'||?||'%' OR p.username LIKE '%'||?||'%')
      ORDER BY l.created_at DESC LIMIT 150`).bind(q,q,q,q).all()
  ]);
  return json({ enabled: enabled?.setting_value !== "0", guidance: guidance?.setting_value || "", knowledge: knowledge?.setting_value || "", logs: logs.results || [] });
};
export const onRequestPatch = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const auth = await owner(request, env); if (auth.error) return auth.error;
  let body: any; try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  const guidance = typeof body.guidance === "string" ? body.guidance.trim() : "";
  const knowledge = typeof body.knowledge === "string" ? body.knowledge.trim() : "";
  if (reason.length < 8) return json({ error: "Provide an audit reason of at least 8 characters." }, 400);
  if (guidance.length > 6000 || knowledge.length > 12000) return json({ error: "Owner guidance is limited to 6,000 characters and app knowledge to 12,000 characters." }, 400);
  if (typeof body.enabled !== "boolean") return json({ error: "Choose whether Circlo AI should be enabled." }, 400);
  const values = [
    ["circlo_ai_enabled", body.enabled ? "1" : "0"],
    ["circlo_ai_owner_guidance", guidance],
    ["circlo_ai_knowledge", knowledge]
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
