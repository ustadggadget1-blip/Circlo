import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to respond to this invitation."},401);
 let body:{action?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!["accept","decline"].includes(body.action||""))return json({error:"Choose accept or decline."},400);
 const invite=await env.DB.prepare("SELECT i.id,i.group_id,i.inviter_id,g.status AS group_status FROM group_invites i JOIN groups g ON g.id=i.group_id WHERE i.id=? AND i.invitee_id=? AND i.status='pending'").bind(params.id,user.id).first<{id:string;group_id:string;inviter_id:string;group_status:string}>();
 if(!invite||invite.group_status!=="active")return json({error:"This invitation is no longer available."},404);
 if(body.action==="accept"){
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,invite.inviter_id,invite.inviter_id,user.id).first();
  if(blocked)return json({error:"This invitation is no longer available."},404);
  const existing=await env.DB.prepare("SELECT status FROM group_members WHERE group_id=? AND user_id=?").bind(invite.group_id,user.id).first<{status:string}>();
  if(existing?.status==="banned")return json({error:"You cannot join this group."},403);
  await env.DB.batch([
   env.DB.prepare("INSERT INTO group_members(group_id,user_id,role,status) VALUES(?,?,'member','active') ON CONFLICT(group_id,user_id) DO UPDATE SET status='active',role=CASE WHEN group_members.role='admin' THEN 'admin' ELSE 'member' END,joined_at=CURRENT_TIMESTAMP").bind(invite.group_id,user.id),
   env.DB.prepare("UPDATE group_invites SET status='accepted',responded_at=CURRENT_TIMESTAMP WHERE id=? AND invitee_id=? AND status='pending'").bind(invite.id,user.id)
  ]);
 }else await env.DB.prepare("UPDATE group_invites SET status='declined',responded_at=CURRENT_TIMESTAMP WHERE id=? AND invitee_id=? AND status='pending'").bind(invite.id,user.id).run();
 return json({ok:true,action:body.action,groupId:invite.group_id});
};
