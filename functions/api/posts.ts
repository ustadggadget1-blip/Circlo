import { getAuthUser, json, rateLimit, recordSecurityEvent, sameOrigin, type PagesContext } from "./_shared/auth";
import { moderateUserText, saveModerationEvent } from "./_shared/moderation";

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to publish a post." }, 401);
  if (!(await rateLimit(request, env, "create_post", 12))) return json({ error: "You are posting too quickly. Try again later." }, 429);
  let body: { text?: string; visibility?: string; mediaPending?: boolean };
  try { body = await request.json(); } catch { return json({ error: "Invalid request body." }, 400); }
  const text = (body.text || "").trim();
  const audienceSetting=await env.DB.prepare("SELECT json_extract(settings_json,'$.defaultPostAudience') AS audience FROM user_settings WHERE user_id=? AND section='privacy'").bind(user.id).first<{audience:string|null}>();
  const visibility = body.visibility || audienceSetting?.audience || "public";
  if ((!text && body.mediaPending !== true) || text.length > 5000) return json({ error: "Add text or attach a photo/video before publishing." }, 400);
  if (!["public","friends","private"].includes(visibility)) return json({ error: "Invalid post visibility." }, 400);
  const decision = await moderateUserText(env,text);
  const publish = decision.status === "allowed" || decision.status === "disabled";
  const id = crypto.randomUUID();
  try {
    // The cap is checked inside the INSERT statement so concurrent requests cannot
    // race past the account-type limit. A missing policy or NULL cap means unlimited.
    const inserted = await env.DB.prepare(`
      INSERT INTO posts(id,author_id,body,visibility,status)
      SELECT ?,?,?,?,?
      FROM profiles pr
      WHERE pr.user_id=?
        AND NOT EXISTS(
          SELECT 1 FROM reach_policies rp
          WHERE rp.account_type=pr.account_type
            AND rp.organic_daily_cap IS NOT NULL
            AND (SELECT COUNT(*) FROM posts p
              WHERE p.author_id=pr.user_id AND date(p.created_at)=date('now'))>=rp.organic_daily_cap
        )
    `).bind(id,user.id,text,visibility,publish?'published':'hidden',user.id).run();
    if (!inserted.meta.changes) {
      const profile = await env.DB.prepare("SELECT account_type FROM profiles WHERE user_id=?").bind(user.id).first<any>();
      if (!profile) return json({ error: "Complete your profile before publishing." }, 400);
      const policy = await env.DB.prepare("SELECT organic_daily_cap FROM reach_policies WHERE account_type=?").bind(profile.account_type).first<any>();
      if (policy?.organic_daily_cap !== null && policy?.organic_daily_cap !== undefined) {
        return json({ error: "You have reached today's organic posting limit for your account type." }, 429);
      }
      return json({ error: "Your post could not be published. Please try again." }, 500);
    }
    await saveModerationEvent(env,{targetType:"post",targetId:id,authorId:user.id,text,decision});
    if(!publish)return json({ok:true,pendingReview:true,message:decision.status==="blocked"?"This post was held because the safety checker detected potentially harmful content.":"This post is hidden until a moderator can review it."},202);
    // Audit logging must never turn a successfully inserted post into a failed publish response.
    // Keep publishing available if the security-events table is temporarily unavailable.
    try { await recordSecurityEvent(request,env,user.id,"post_created"); } catch { /* best-effort audit event */ }
    const post = await env.DB.prepare(`SELECT p.id,p.author_id,p.body,p.visibility,p.created_at,p.edited_at,
      pr.username,pr.display_name,pr.avatar_key,pr.account_type,CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN author.verified_until ELSE NULL END AS verifiedUntil,0 AS reaction_count,0 AS comment_count,NULL AS my_reaction
      FROM posts p JOIN profiles pr ON pr.user_id=p.author_id JOIN users author ON author.id=p.author_id WHERE p.id=?`).bind(id).first();
    return json({ post },201);
  } catch {
    return json({ error: "Your post could not be published. Please try again." },500);
  }
};
