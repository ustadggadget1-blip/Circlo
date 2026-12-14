import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";

interface Context extends PagesContext { params: { id: string } }

export const onRequestDelete = async ({ request, env, params }: Context): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const user = await getAuthUser(request, env);
  if (!user) return json({ error: "Sign in to manage friends." }, 401);

  const friendship = await env.DB.prepare(
    "SELECT id,requester_id,addressee_id,status FROM friendships WHERE id=?"
  ).bind(params.id).first<{ id: string; requester_id: string; addressee_id: string; status: string }>();

  if (!friendship || friendship.status !== "accepted") {
    return json({ error: "Friendship not found." }, 404);
  }
  if (friendship.requester_id !== user.id && friendship.addressee_id !== user.id) {
    return json({ error: "You cannot remove this friendship." }, 403);
  }

  await env.DB.prepare("DELETE FROM friendships WHERE id=? AND status='accepted'").bind(friendship.id).run();
  return json({ ok: true, unfriended: true });
};
