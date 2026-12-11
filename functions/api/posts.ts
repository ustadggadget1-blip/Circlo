import { getAuthUser, json, rateLimit, recordSecurityEvent, sameOrigin, type PagesContext } from "./_shared/auth";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to publish a post." }, 401);
  if (!(await rateLimit(request, env, "create_post", 12))) return json({ error: "You are posting too quickly. Try again later." }, 429);
  let body: { text?: string; visibility?: string };
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const text = (body.text || "").trim();
  const visibility = body.visibility || "public";
  if (!text || text.length > 5000) return json({ error: "Posts must contain 1–5,000 characters." }, 400);
  if (!["public","friends","private"].includes(visibility)) return json({ error: "Invalid post visibility." }, 400);
  const id = crypto.randomUUID();
  try {
    await env.DB.prepare("INSERT INTO posts(id,author_id,body,visibility,status) VALUES(?,?,?,?,'published')")
      .bind(id,user.id,text,visibility).run();
    await recordSecurityEvent(request,env,user.id,"post_created");
    const post = await env.DB.prepare(`SELECT p.id,p.author_id,p.body,p.visibility,p.created_at,p.edited_at,
      pr.username,pr.display_name,pr.avatar_key,pr.account_type,0 AS reaction_count,0 AS comment_count,NULL AS my_reaction
      FROM posts p JOIN profiles pr ON pr.user_id=p.author_id WHERE p.id=?`).bind(id).first();
    return json({ post },201);
  } catch {
    return json({ error: "Your post could not be published. Please try again." },500);
  }
};
