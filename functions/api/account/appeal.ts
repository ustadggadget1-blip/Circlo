import { json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  if (!(await rateLimit(request, env, "account_appeal", 5))) return json({ error: "Too many appeal attempts. Please wait and try again." }, 429);
  let body: any; try { body = await request.json(); } catch { return json({ error: "Check your appeal details." }, 400); }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0,254) : "";
  const username = typeof body.username === "string" ? body.username.trim().replace(/^@/,"").toLowerCase().slice(0,30) : "";
  const message = typeof body.message === "string" ? body.message.trim().slice(0,3000) : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[a-z0-9_]{3,30}$/.test(username) || message.length < 20)
    return json({ error: "Enter the account email, username and an appeal of at least 20 characters." }, 400);
  const account = await env.DB.prepare("SELECT u.id,u.status FROM users u JOIN profiles p ON p.user_id=u.id WHERE lower(u.email)=? AND lower(p.username)=? AND u.status IN('suspended','deleted') LIMIT 1").bind(email,username).first<{id:string;status:string}>();
  if (account) {
    const recent = await env.DB.prepare("SELECT id FROM account_appeals WHERE user_id=? AND created_at>=datetime('now','-24 hours') AND status='open' LIMIT 1").bind(account.id).first();
    if (!recent) await env.DB.prepare("INSERT INTO account_appeals(id,user_id,email,username,message) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),account.id,email,username,message).run();
  }
  // Do not reveal whether an email or username belongs to a restricted account.
  return json({ ok: true, message: "If the details match an account eligible for appeal, your request has been sent for review. Circlo may ask you to verify account ownership before restoring access." }, 201);
};
