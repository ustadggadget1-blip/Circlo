import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";

async function admin(request: Request, env: any) {
  const user = await getAuthUser(request, env);
  if (!user) return { user: null, error: json({ error: "Sign in required." }, 401) };
  const role = await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','users') LIMIT 1").bind(user.id).first();
  if (!role) return { user: null, error: json({ error: "User administration access required." }, 403) };
  return { user, error: null };
}
export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const auth = await admin(request, env); if (auth.error) return auth.error;
  const status = (new URL(request.url).searchParams.get("status") || "open").toLowerCase();
  if (!["open","approved","rejected","all"].includes(status)) return json({ error: "Invalid appeal filter." }, 400);
  const rows = await env.DB.prepare(`SELECT a.id,a.user_id,a.email,a.username,a.message,a.status,a.identity_verified,a.created_at,a.reviewed_at,a.review_reason,
    u.status AS account_status,p.display_name,p.avatar_key,reviewer.email AS reviewer_email
    FROM account_appeals a LEFT JOIN users u ON u.id=a.user_id LEFT JOIN profiles p ON p.user_id=a.user_id
    LEFT JOIN users reviewer ON reviewer.id=a.reviewed_by
    WHERE (?='all' OR a.status=?) ORDER BY a.created_at DESC LIMIT 150`).bind(status,status).all();
  return json({ appeals: rows.results || [] });
};
export const onRequestPatch = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const auth = await admin(request, env); if (auth.error) return auth.error;
  let body: any; try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const id = typeof body.id === "string" ? body.id : "";
  const action = typeof body.action === "string" ? body.action : "";
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0,500) : "";
  if (!id || !["approve","reject"].includes(action) || reason.length < 8) return json({ error: "Choose an appeal action and provide an audit reason of at least 8 characters." }, 400);
  const appeal = await env.DB.prepare("SELECT * FROM account_appeals WHERE id=?").bind(id).first<any>();
  if (!appeal) return json({ error: "Appeal not found." }, 404);
  if (appeal.status !== "open") return json({ error: "This appeal has already been reviewed." }, 409);
  if (action === "approve" && body.identityVerified !== true) return json({ error: "Verify the account owner's identity before restoring access." }, 400);
  if (action === "approve" && !appeal.user_id) return json({ error: "The account no longer exists and cannot be restored." }, 409);
  const account = appeal.user_id ? await env.DB.prepare("SELECT id,status FROM users WHERE id=?").bind(appeal.user_id).first<any>() : null;
  if (action === "approve" && (!account || !["suspended","deleted"].includes(account.status))) return json({ error: "This account is not eligible for restoration." }, 409);
  const statements: any[] = [
    env.DB.prepare("UPDATE account_appeals SET status=?,identity_verified=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP,review_reason=? WHERE id=? AND status='open'")
      .bind(action === "approve" ? "approved" : "rejected", action === "approve" ? 1 : 0, auth.user!.id, reason, id)
  ];
  if (action === "approve") statements.push(
    env.DB.prepare("UPDATE users SET status='active',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN('suspended','deleted')").bind(appeal.user_id),
    env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL").bind(appeal.user_id)
  );
  statements.push(env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), auth.user!.id, "account_appeal_" + action, "account_appeal", id, JSON.stringify({ appeal_status: appeal.status, account_status: account?.status || null }), JSON.stringify({ appeal_status: action === "approve" ? "approved" : "rejected", account_status: action === "approve" ? "active" : account?.status || null, identity_verified: action === "approve" }), reason));
  await env.DB.batch(statements);
  return json({ ok: true, status: action === "approve" ? "approved" : "rejected", accountStatus: action === "approve" ? "active" : account?.status || null });
};
