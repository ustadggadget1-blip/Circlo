import { getAuthUser, json, sameOrigin, type PagesContext } from "./_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view notifications."},401);
 const url=new URL(request.url);const limit=Math.min(50,Math.max(1,Number(url.searchParams.get("limit"))||30));
 const rows=await env.DB.prepare(`SELECT n.id,n.type,n.entity_type,n.entity_id,n.payload_json,n.read_at,n.created_at,
  p.username AS actor_username,p.display_name AS actor_display_name,p.avatar_key AS actor_avatar
  FROM notifications n LEFT JOIN profiles p ON p.user_id=n.actor_id
  WHERE n.user_id=?
  AND (n.actor_id IS NULL OR NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=n.actor_id) OR (b.blocker_id=n.actor_id AND b.blocked_id=?)))
  ORDER BY n.created_at DESC,n.id DESC LIMIT ?`).bind(user.id,user.id,user.id,limit).all();
 const unread=await env.DB.prepare(`SELECT COUNT(*) AS total FROM notifications n WHERE n.user_id=? AND n.read_at IS NULL
  AND (n.actor_id IS NULL OR NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=n.actor_id) OR (b.blocker_id=n.actor_id AND b.blocked_id=?)))`).bind(user.id,user.id,user.id).first<{total:number}>();
 return json({notifications:rows.results||[],unreadCount:unread?.total||0});
};
export const onRequestPatch=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update notifications."},401);
 const result=await env.DB.prepare("UPDATE notifications SET read_at=CURRENT_TIMESTAMP WHERE user_id=? AND read_at IS NULL").bind(user.id).run();
 return json({ok:true,markedRead:true,result});
};
