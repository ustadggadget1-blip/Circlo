import { getAuthUser, json, randomToken, rateLimit, sameOrigin, sha256, type PagesContext } from "../_shared/auth";

type Command = "revoke_sessions" | "incident_status" | "unblock_ip";
const owner = async (request: Request, env: any) => {
  const user = await getAuthUser(request, env);
  if (!user) return { user: null, response: json({ error: "Sign in required." }, 401) };
  const role = await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area='owner' LIMIT 1").bind(user.id).first();
  if (!role) return { user: null, response: json({ error: "Owner access required." }, 403) };
  const mfa = await env.DB.prepare("SELECT totp_enabled FROM admin_security_settings WHERE user_id=?").bind(user.id).first<any>();
  if (!mfa?.totp_enabled) return { user: null, response: json({ error: "Enable authenticator MFA in Security Centre before using owner commands." }, 428) };
  if (!(await rateLimit(request, env, "owner_command_centre", 30))) return { user: null, response: json({ error: "Too many command requests. Try again shortly." }, 429) };
  return { user, response: null };
};
const audit = (env: any, ownerId: string, action: string, targetType: string, targetId: string, before: unknown, after: unknown, reason: string) =>
  env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), ownerId, action, targetType, targetId, before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after), reason);

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const guard = await owner(request, env);
  if (guard.response) return guard.response;
  let body: any;
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const phase = String(body?.phase || "");
  if (phase === "preview") {
    const command = String(body?.command || "") as Command;
    const args = body?.args && typeof body.args === "object" && !Array.isArray(body.args) ? body.args : {};
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
    if (reason.length < 8) return json({ error: "Give an audit reason of at least 8 characters." }, 400);
    let payload: any;
    let summary: any;
    if (command === "revoke_sessions") {
      const userId = String(args.userId || "").trim();
      if (!userId || userId === guard.user!.id) return json({ error: "Choose another account. Your current owner account cannot be targeted." }, 400);
      const target = await env.DB.prepare("SELECT id,email,status FROM users WHERE id=?").bind(userId).first<any>();
      if (!target) return json({ error: "Account not found." }, 404);
      const sessions = await env.DB.prepare("SELECT count(*) AS total FROM sessions WHERE user_id=? AND revoked_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP").bind(userId).first<any>();
      payload = { userId, email: target.email, activeSessions: Number(sessions?.total || 0) };
      summary = { action: "Revoke all active sessions for this account", target: target.email, sessions: payload.activeSessions, effect: "The account will need to sign in again on its devices." };
    } else if (command === "incident_status") {
      const incidentId = String(args.incidentId || "").trim();
      const status = String(args.status || "");
      if (!incidentId || !["open", "investigating", "resolved", "false_positive"].includes(status)) return json({ error: "Choose an incident and a valid status." }, 400);
      const incident = await env.DB.prepare("SELECT id,source,severity,status,route,message FROM system_incidents WHERE id=?").bind(incidentId).first<any>();
      if (!incident) return json({ error: "Security incident not found." }, 404);
      if (incident.status === status) return json({ error: "The incident already has that status." }, 409);
      payload = { incidentId, previousStatus: incident.status, status };
      summary = { action: "Update security incident status", incidentId, source: incident.source, severity: incident.severity, from: incident.status, to: status, route: incident.route };
    } else if (command === "unblock_ip") {
      const blockId = String(args.blockId || "").trim();
      if (!blockId) return json({ error: "Choose an IP block." }, 400);
      const block = await env.DB.prepare("SELECT id,ip_hash,reason,status,expires_at FROM security_ip_blocks WHERE id=? AND status='active' AND datetime(expires_at)>CURRENT_TIMESTAMP").bind(blockId).first<any>();
      if (!block) return json({ error: "Active IP block not found or it has expired." }, 404);
      payload = { blockId, ipHash: block.ip_hash, previousReason: block.reason, expiresAt: block.expires_at };
      summary = { action: "Revoke temporary IP block", blockId, expiresAt: block.expires_at, effect: "Requests from this IP will no longer be denied by this block." };
    } else {
      return json({ error: "Unsupported command. Only the listed owner commands are allowed." }, 400);
    }
    const id = crypto.randomUUID();
    const token = randomToken(32);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    await env.DB.prepare("INSERT INTO owner_command_previews(id,owner_id,token_hash,command,payload_json,reason,expires_at) VALUES(?,?,?,?,?,?,?)")
      .bind(id, guard.user!.id, await sha256(token), command, JSON.stringify(payload), reason, expiresAt).run();
    return json({ previewId: id, confirmationToken: token, command, summary, reason, expiresAt });
  }

  if (phase === "confirm") {
    const token = String(body?.confirmationToken || "");
    if (!token || body?.confirmationText !== "CONFIRM") return json({ error: "Type CONFIRM to execute the reviewed command." }, 400);
    const tokenHash = await sha256(token);
    const preview = await env.DB.prepare("SELECT id,command,payload_json,reason,expires_at,used_at FROM owner_command_previews WHERE token_hash=? AND owner_id=?")
      .bind(tokenHash, guard.user!.id).first<any>();
    if (!preview || preview.used_at || new Date(preview.expires_at).getTime() <= Date.now()) return json({ error: "This preview is invalid, expired or already used. Create a new preview." }, 409);
    const reservation: any = await env.DB.prepare("UPDATE owner_command_previews SET used_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=? AND used_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP")
      .bind(preview.id, guard.user!.id).run();
    if (!reservation?.meta?.changes) return json({ error: "This command was already used or expired. Create a new preview." }, 409);
    const payload = JSON.parse(preview.payload_json);
    const reason = String(preview.reason || "");
    if (preview.command === "revoke_sessions") {
      if (payload.userId === guard.user!.id) return json({ error: "The current owner account cannot be targeted." }, 400);
      const target = await env.DB.prepare("SELECT id,email FROM users WHERE id=?").bind(payload.userId).first<any>();
      if (!target || target.email !== payload.email) return json({ error: "The account changed after preview. Create a new preview." }, 409);
      const active = await env.DB.prepare("SELECT count(*) AS total FROM sessions WHERE user_id=? AND revoked_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP").bind(payload.userId).first<any>();
      await env.DB.batch([
        env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL").bind(payload.userId),
        audit(env, guard.user!.id, "owner_command_sessions_revoked", "user", payload.userId, { active_sessions: Number(active?.total || 0) }, { active_sessions: 0 }, reason),
        env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,metadata_json) VALUES(?,?,?,?)").bind(crypto.randomUUID(), payload.userId, "owner_command_sessions_revoked", JSON.stringify({ admin_id: guard.user!.id, reason }))
      ]);
      return json({ ok: true, message: "All active sessions for the selected account have been revoked.", affectedSessions: Number(active?.total || 0) });
    }
    if (preview.command === "incident_status") {
      const incident = await env.DB.prepare("SELECT id,status,severity,source FROM system_incidents WHERE id=?").bind(payload.incidentId).first<any>();
      if (!incident || incident.status !== payload.previousStatus) return json({ error: "The incident changed after preview. Create a new preview." }, 409);
      const resolved = payload.status === "resolved" || payload.status === "false_positive";
      await env.DB.batch([
        env.DB.prepare("UPDATE system_incidents SET status=?,updated_at=CURRENT_TIMESTAMP,resolved_at=?,resolved_by=? WHERE id=? AND status=?")
          .bind(payload.status, resolved ? new Date().toISOString() : null, resolved ? guard.user!.id : null, payload.incidentId, payload.previousStatus),
        audit(env, guard.user!.id, "owner_command_incident_" + payload.status, "security_incident", payload.incidentId, incident, { ...incident, status: payload.status }, reason),
        env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,metadata_json) VALUES(?,?,?,?)")
          .bind(crypto.randomUUID(), guard.user!.id, "owner_command_incident_updated", JSON.stringify({ incident_id: payload.incidentId, status: payload.status, reason }))
      ]);
      return json({ ok: true, message: "Security incident status updated.", status: payload.status });
    }
    if (preview.command === "unblock_ip") {
      const block = await env.DB.prepare("SELECT id,ip_hash,status,expires_at FROM security_ip_blocks WHERE id=? AND status='active' AND datetime(expires_at)>CURRENT_TIMESTAMP").bind(payload.blockId).first<any>();
      if (!block || block.ip_hash !== payload.ipHash) return json({ error: "The IP block changed or expired after preview. Create a new preview." }, 409);
      await env.DB.batch([
        env.DB.prepare("UPDATE security_ip_blocks SET status='revoked',revoked_by=?,revoked_at=CURRENT_TIMESTAMP,revoke_reason=? WHERE id=? AND status='active'").bind(guard.user!.id, reason, payload.blockId),
        audit(env, guard.user!.id, "owner_command_ip_unblocked", "ip_address", payload.blockId, block, { status: "revoked" }, reason),
        env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,ip_hash,metadata_json) VALUES(?,?,?,?,?)")
          .bind(crypto.randomUUID(), guard.user!.id, "owner_command_ip_unblocked", payload.ipHash, JSON.stringify({ block_id: payload.blockId, reason }))
      ]);
      return json({ ok: true, message: "Temporary IP block revoked." });
    }
    return json({ error: "This command is no longer supported." }, 400);
  }
  return json({ error: "Choose preview or confirm." }, 400);
};
