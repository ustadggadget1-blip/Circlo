import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to leave this group."},401);
 const group=await env.DB.prepare("SELECT owner_id FROM groups WHERE id=? AND status='active'").bind(params.id).first<{owner_id:string}>();
 if(!group)return json({error:"Group not found."},404);
 if(group.owner_id===user.id)return json({error:"The group owner cannot leave until ownership is transferred."},409);
 const member=await env.DB.prepare("SELECT role FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(params.id,user.id).first<{role:string}>();
 if(!member)return json({error:"You are not an active member of this group."},404);
 if(member.role==="admin"){
  const admins=await env.DB.prepare("SELECT COUNT(*) AS count FROM group_members WHERE group_id=? AND status='active' AND role='admin'").bind(params.id).first<{count:number}>();
  if((admins?.count||0)<=1)return json({error:"Promote another administrator before leaving this group."},409);
 }
 await env.DB.prepare("DELETE FROM group_members WHERE group_id=? AND user_id=?").bind(params.id,user.id).run();
 return json({ok:true,groupId:params.id});
};
