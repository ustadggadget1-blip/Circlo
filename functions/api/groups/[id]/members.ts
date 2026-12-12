import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage group members."},401);
 const group=await env.DB.prepare("SELECT owner_id FROM groups WHERE id=? AND status='active'").bind(params.id).first<{owner_id:string}>();
 if(!group)return json({error:"Group not found."},404);
 const actor=await env.DB.prepare("SELECT role FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(params.id,user.id).first<{role:string}>();
 if(!actor||!["admin","moderator"].includes(actor.role))return json({error:"Only group admins and moderators can manage members."},403);
 let body:{userId?:string;action?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const targetId=(body.userId||"").trim(),action=body.action||"";
 if(!targetId||targetId===user.id||targetId===group.owner_id)return json({error:"The group owner and your own membership cannot be changed here."},400);
 if(!["promote","demote","remove"].includes(action))return json({error:"Choose a valid member action."},400);
 const target=await env.DB.prepare("SELECT role FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(params.id,targetId).first<{role:string}>();
 if(!target)return json({error:"Active group member not found."},404);
 if(actor.role!=="admin"&&(action!=="remove"||target.role!=="member"))return json({error:"Moderators can only remove regular members."},403);
 if(target.role==="admin")return json({error:"Group administrators cannot be changed here."},403);
 if(action==="promote"&&actor.role==="admin"){
  await env.DB.prepare("UPDATE group_members SET role='moderator' WHERE group_id=? AND user_id=? AND status='active'").bind(params.id,targetId).run();
 }else if(action==="demote"&&actor.role==="admin"){
  await env.DB.prepare("UPDATE group_members SET role='member' WHERE group_id=? AND user_id=? AND status='active'").bind(params.id,targetId).run();
 }else if(action==="remove"){
  await env.DB.prepare("DELETE FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(params.id,targetId).run();
 }
 return json({ok:true,action,userId:targetId,role:action==="promote"?"moderator":action==="demote"?"member":null});
};
