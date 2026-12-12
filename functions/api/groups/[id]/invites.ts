import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to invite friends."},401);
 if(!(await rateLimit(request,env,"group_invite",30)))return json({error:"Too many group invitations. Try again later."},429);
 const member=await env.DB.prepare("SELECT gm.role,g.status FROM group_members gm JOIN groups g ON g.id=gm.group_id WHERE gm.group_id=? AND gm.user_id=? AND gm.status='active'").bind(params.id,user.id).first<{role:string;status:string}>();
 if(!member||member.status!=="active")return json({error:"Join an active group before inviting friends."},403);
 let body:{userIds?:unknown};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const ids=Array.isArray(body.userIds)?[...new Set(body.userIds.map(x=>String(x).trim()).filter(x=>x&&x!==user.id))].slice(0,30):[];
 if(!ids.length)return json({error:"Select at least one friend to invite."},400);
 const statements:any[]=[];let inviteCount=0;
 for(const inviteeId of ids){
  const [friendship,blocked,active,pending]=await Promise.all([
   env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(user.id,inviteeId,inviteeId,user.id).first(),
   env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,inviteeId,inviteeId,user.id).first(),
   env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(params.id,inviteeId).first(),
   env.DB.prepare("SELECT 1 AS ok FROM group_invites WHERE group_id=? AND invitee_id=? AND status='pending'").bind(params.id,inviteeId).first()
  ]);
  if(friendship&&!blocked&&!active&&!pending){
   const inviteId=crypto.randomUUID();
   statements.push(env.DB.prepare("INSERT INTO group_invites(id,group_id,inviter_id,invitee_id) VALUES(?,?,?,?) ON CONFLICT(group_id,invitee_id) DO UPDATE SET id=excluded.id,inviter_id=excluded.inviter_id,status='pending',created_at=CURRENT_TIMESTAMP,responded_at=NULL WHERE group_invites.status IN ('declined','cancelled','accepted')").bind(inviteId,params.id,user.id,inviteeId));
   statements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'group_invite','group',?,?)").bind(crypto.randomUUID(),inviteeId,user.id,params.id,JSON.stringify({inviteId})));
   inviteCount++;
  }
 }
 if(statements.length)await env.DB.batch(statements);
 return json({ok:true,inviteCount});
};
