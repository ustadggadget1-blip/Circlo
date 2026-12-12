import { getAuthUser, json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view group invitations."},401);
 const rows=await env.DB.prepare(`SELECT i.id,i.group_id,i.created_at,g.name,g.slug,g.description,g.privacy,g.topic,p.username AS inviter_username,p.display_name AS inviter_name,(SELECT COUNT(*) FROM group_members gm WHERE gm.group_id=g.id AND gm.status='active' AND NOT EXISTS(SELECT 1 FROM blocks mb WHERE (mb.blocker_id=? AND mb.blocked_id=gm.user_id) OR (mb.blocker_id=gm.user_id AND mb.blocked_id=?))) AS member_count FROM group_invites i JOIN groups g ON g.id=i.group_id JOIN profiles p ON p.user_id=i.inviter_id WHERE i.invitee_id=? AND i.status='pending' AND g.status='active' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=i.inviter_id) OR (b.blocker_id=i.inviter_id AND b.blocked_id=?)) ORDER BY i.created_at DESC LIMIT 50`).bind(user.id,user.id,user.id,user.id,user.id).all();
 return json({invites:rows.results||[]});
};
