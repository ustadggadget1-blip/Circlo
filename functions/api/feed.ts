import { getAuthUser, json, sameOrigin, type PagesContext } from "./_shared/auth";

interface FeedRow {
  id: string; author_id: string; body: string; visibility: string; created_at: string; edited_at: string | null;
  username: string; display_name: string; avatar_key: string | null; account_type: string;
  reaction_count: number; comment_count: number; my_reaction: string | null;
}

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const viewer = await getAuthUser(request, env);
  if (!viewer) return json({ error: "Sign in to view your feed." }, 401);
  const url = new URL(request.url);
  const limit = Math.min(30, Math.max(1, Number(url.searchParams.get("limit")) || 20));
  const cursor = url.searchParams.get("before");
  if (cursor && cursor.length > 80) return json({ error: "Invalid feed cursor." }, 400);

  const rows = await env.DB.prepare(`
    SELECT p.id,p.author_id,p.body,p.visibility,p.created_at,p.edited_at,
      pr.username,pr.display_name,pr.avatar_key,pr.account_type,
      (SELECT COUNT(*) FROM post_reactions r WHERE r.post_id=p.id) AS reaction_count,
      (SELECT COUNT(*) FROM post_comments c WHERE c.post_id=p.id AND c.status='visible') AS comment_count,
      (SELECT r.reaction FROM post_reactions r WHERE r.post_id=p.id AND r.user_id=? LIMIT 1) AS my_reaction
    FROM posts p JOIN profiles pr ON pr.user_id=p.author_id
    WHERE p.status='published'
      AND (p.author_id=? OR p.visibility='public' OR
        (p.visibility='friends' AND EXISTS(
          SELECT 1 FROM friendships f WHERE f.status='accepted' AND
          ((f.requester_id=p.author_id AND f.addressee_id=?) OR (f.addressee_id=p.author_id AND f.requester_id=?))
        )))
      AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=?))
      AND (? IS NULL OR (p.created_at,p.id)<(?,?))
    ORDER BY p.created_at DESC,p.id DESC LIMIT ?
  `).bind(viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,cursor,cursor,cursor,limit).all<FeedRow>();
  return json({ posts: rows.results || [], nextCursor: rows.results?.length === limit ? rows.results[rows.results.length-1].created_at : null });
};
