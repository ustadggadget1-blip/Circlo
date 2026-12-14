import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }
async function canManage(env:PagesContext["env"],groupId:string,userId:string){
 const row=await env.DB.prepare("SELECT role FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(groupId,userId).first<{role:string}>();
 return row?.role==="admin"||row?.role==="moderator";
}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view join requests."},401);
 if(!(await canManage(env,params.id,user.id)))return json({error:"Only group admins and moderators can view join requests."},403);
 const rows=await env.DB.prepare("SELECT gm.user_id,gm.joined_at,p.username,p.display_name,p.avatar_key,CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil FROM group_members gm JOIN profiles p ON p.user_id=gm.user_id JOIN users u ON u.id=gm.user_id WHERE gm.group_id=? AND gm.status='pending' ORDER BY gm.joined_at ASC LIMIT 100").bind(params.id).all();
 return json({requests:rows.results||[]});
};
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage join requests."},401);
 if(!(await canManage(env,params.id,user.id)))return json({error:"Only group admins and moderators can manage join requests."},403);
 let body:{userId?:string;action?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const userId=(body.userId||"").trim();if(!userId||userId===user.id)return json({error:"Choose a valid member request."},400);
 if(!["approve","decline"].includes(body.action||""))return json({error:"Choose approve or decline."},400);
 const pending=await env.DB.prepare("SELECT status FROM group_members WHERE group_id=? AND user_id=?").bind(params.id,userId).first<{status:string}>();
 if(!pending||pending.status!=="pending")return json({error:"This join request is no longer pending."},404);
 if(body.action==="approve")await env.DB.prepare("UPDATE group_members SET status='active',joined_at=CURRENT_TIMESTAMP WHERE group_id=? AND user_id=? AND status='pending'").bind(params.id,userId).run();
 else await env.DB.prepare("DELETE FROM group_members WHERE group_id=? AND user_id=? AND status='pending'").bind(params.id,userId).run();
 return json({ok:true,action:body.action});
};
