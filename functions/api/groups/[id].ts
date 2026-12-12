import { getAuthUser, json, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view this group."},401);
 const group=await env.DB.prepare("SELECT g.id,g.owner_id,g.name,g.slug,g.description,g.privacy,g.avatar_key,g.cover_key,g.topic,g.location_label,g.tags_json,g.rules_json,g.created_at,gm.status AS membership_status,gm.role AS membership_role,(SELECT COUNT(*) FROM group_members x WHERE x.group_id=g.id AND x.status='active' AND NOT EXISTS(SELECT 1 FROM blocks xb WHERE (xb.blocker_id=? AND xb.blocked_id=x.user_id) OR (xb.blocker_id=x.user_id AND xb.blocked_id=?))) AS member_count FROM groups g LEFT JOIN group_members gm ON gm.group_id=g.id AND gm.user_id=? WHERE g.id=? AND g.status='active'").bind(user.id,user.id,user.id,params.id).first<any>();
 if(!group)return json({error:"Group not found."},404);
 if(group.privacy==="private"&&group.membership_status!=="active"&&group.owner_id!==user.id)return json({error:"This is a private group. Join request approval is required to view its members."},403);
 const members=await env.DB.prepare("SELECT p.user_id,p.username,p.display_name,p.avatar_key,gm.role,gm.joined_at FROM group_members gm JOIN profiles p ON p.user_id=gm.user_id WHERE gm.group_id=? AND gm.status='active' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=gm.user_id) OR (b.blocker_id=gm.user_id AND b.blocked_id=?)) ORDER BY CASE WHEN gm.role='admin' THEN 0 WHEN gm.role='moderator' THEN 1 ELSE 2 END,gm.joined_at ASC LIMIT 100").bind(params.id,user.id,user.id).all();
 return json({group,members:members.results||[]});
};
