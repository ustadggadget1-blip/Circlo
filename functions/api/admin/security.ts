import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";

const ownerOnly = async (request: Request, env: any) => {
  const user = await getAuthUser(request, env);
  if (!user) return { user: null, response: json({ error: "Sign in required." }, 401) };
  if (!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area='owner' LIMIT 1").bind(user.id).first())) {
    return { user: null, response: json({ error: "Owner access required." }, 403) };
  }
  if (!(await rateLimit(request, env, "admin_security_center", 60))) {
    return { user: null, response: json({ error: "Too many security-console requests. Try again shortly." }, 429) };
  }
  return { user, response: null };
};

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const guard = await ownerOnly(request, env);
  if (guard.response) return guard.response;
  const url = new URL(request.url);
  const status = (url.searchParams.get("status") || "all").toLowerCase();
  const source = (url.searchParams.get("source") || "all").toLowerCase();
  const search = (url.searchParams.get("q") || "").trim().slice(0, 100);
  const offsetValue = Number(url.searchParams.get("offset") || 0);
  const offset = Number.isSafeInteger(offsetValue) ? Math.max(0, Math.min(100000, offsetValue)) : 0;
  if (!["all", "open", "investigating", "resolved", "false_positive"].includes(status)) return json({ error: "Invalid incident status filter." }, 400);
  if (!["all", "http_error", "admin_access_denied", "middleware_error", "security_alert"].includes(source)) return json({ error: "Invalid incident source filter." }, 400);

  const [counts, incidents, events, failures] = await Promise.all([
    env.DB.prepare(`SELECT
      sum(CASE WHEN status IN('open','investigating') THEN 1 ELSE 0 END) active,
      sum(CASE WHEN severity IN('high','critical') AND status IN('open','investigating') THEN 1 ELSE 0 END) high,
      sum(CASE WHEN source='http_error' AND created_at>=datetime('now','-24 hours') THEN 1 ELSE 0 END) errors_24h,
      sum(CASE WHEN source='admin_access_denied' AND created_at>=datetime('now','-24 hours') THEN 1 ELSE 0 END) denied_24h,
      sum(CASE WHEN created_at>=datetime('now','-24 hours') THEN 1 ELSE 0 END) total_24h
      FROM system_incidents`).first<any>(),
    env.DB.prepare(`SELECT i.id,i.source,i.severity,i.status,i.user_id,i.route,i.method,i.response_status,i.message,i.ip_hash,i.user_agent_hash,i.metadata_json,i.created_at,i.updated_at,i.resolved_at,i.resolved_by,p.username,p.display_name
      FROM system_incidents i LEFT JOIN profiles p ON p.user_id=i.user_id
      WHERE (?='all' OR i.status=?) AND (?='all' OR i.source=?) AND (?='' OR lower(i.route) LIKE '%'||lower(?)||'%' OR lower(i.message) LIKE '%'||lower(?)||'%' OR lower(i.user_id) LIKE '%'||lower(?)||'%')
      ORDER BY CASE i.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,i.created_at DESC LIMIT 200 OFFSET ?`)
      .bind(status,status,source,source,search,search,search,search,offset).all<any>(),
    env.DB.prepare(`SELECT e.id,e.user_id,e.event_type,e.ip_hash,e.user_agent_hash,e.metadata_json,e.created_at,p.username,p.display_name
      FROM security_events e LEFT JOIN profiles p ON p.user_id=e.user_id
      WHERE (?='' OR lower(e.event_type) LIKE '%'||lower(?)||'%' OR lower(coalesce(e.user_id,'')) LIKE '%'||lower(?)||'%' OR lower(coalesce(p.username,'')) LIKE '%'||lower(?)||'%')
      ORDER BY e.created_at DESC LIMIT 200 OFFSET ?`).bind(search,search,search,search,offset).all<any>(),
    env.DB.prepare(`SELECT event_type,count(*) AS total FROM security_events WHERE created_at>=datetime('now','-24 hours') GROUP BY event_type ORDER BY total DESC LIMIT 20`).all<any>()
  ]);
  return json({
    metrics: {
      activeIncidents: Number(counts?.active || 0),
      highPriority: Number(counts?.high || 0),
      errorsLast24Hours: Number(counts?.errors_24h || 0),
      deniedAdminAccessLast24Hours: Number(counts?.denied_24h || 0),
      incidentsLast24Hours: Number(counts?.total_24h || 0)
    },
    incidents: incidents.results || [],
    securityEvents: events.results || [],
    hasMoreIncidents: (incidents.results || []).length === 200,
    hasMoreSecurityEvents: (events.results || []).length === 200,
    offset,
    eventBreakdown: failures.results || []
  });
};

export const onRequestPatch = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const guard = await ownerOnly(request, env);
  if (guard.response) return guard.response;
  let body: any;
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const action = String(body?.action || "");
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (reason.length < 8) return json({ error: "Provide an investigation reason of at least 8 characters." }, 400);

  if (action === "incident_status") {
    const id = String(body.id || "");
    const status = String(body.status || "");
    if (!id || !["investigating", "resolved", "false_positive", "open"].includes(status)) return json({ error: "Invalid incident update." }, 400);
    const before = await env.DB.prepare("SELECT id,status,severity,source FROM system_incidents WHERE id=?").bind(id).first<any>();
    if (!before) return json({ error: "Incident not found." }, 404);
    const nowResolved = status === "resolved" || status === "false_positive";
    await env.DB.batch([
      env.DB.prepare("UPDATE system_incidents SET status=?,updated_at=CURRENT_TIMESTAMP,resolved_at=?,resolved_by=? WHERE id=?")
        .bind(status, nowResolved ? new Date().toISOString() : null, nowResolved ? guard.user!.id : null, id),
      env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), guard.user!.id, "security_incident_" + status, "security_incident", id, JSON.stringify(before), JSON.stringify({ ...before, status }), reason),
      env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,metadata_json) VALUES(?,?,?,?)")
        .bind(crypto.randomUUID(), guard.user!.id, "admin_security_incident_updated", JSON.stringify({ incident_id: id, status, reason }))
    ]);
    return json({ ok: true, status });
  }

  if (action === "revoke_sessions") {
    const targetUserId = String(body.userId || "");
    if (!targetUserId || targetUserId === guard.user!.id) return json({ error: "Choose another account. Your current owner session cannot be revoked here." }, 400);
    const target = await env.DB.prepare("SELECT id,email,status FROM users WHERE id=?").bind(targetUserId).first<any>();
    if (!target) return json({ error: "Account not found." }, 404);
    const active = await env.DB.prepare("SELECT count(*) AS total FROM sessions WHERE user_id=? AND revoked_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP").bind(targetUserId).first<any>();
    await env.DB.batch([
      env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL").bind(targetUserId),
      env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), guard.user!.id, "security_sessions_revoked", "user", targetUserId, JSON.stringify({ active_sessions: Number(active?.total || 0) }), JSON.stringify({ active_sessions: 0 }), reason),
      env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,metadata_json) VALUES(?,?,?,?)")
        .bind(crypto.randomUUID(), targetUserId, "admin_revoked_sessions", JSON.stringify({ admin_id: guard.user!.id, reason }))
    ]);
    return json({ ok: true, revokedSessions: Number(active?.total || 0) });
  }

  return json({ error: "Unsupported security action." }, 400);
};
