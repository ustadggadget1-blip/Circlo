import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to join a group."},401);
 const group=await env.DB.prepare("SELECT id,privacy,status FROM groups WHERE id=?").bind(params.id).first<{id:string;privacy:string;status:string}>();
 if(!group||group.status!=="active")return json({error:"Group not found."},404);
 const existing=await env.DB.prepare("SELECT status FROM group_members WHERE group_id=? AND user_id=?").bind(params.id,user.id).first<{status:string}>();
 if(existing?.status==="banned")return json({error:"You cannot join this group."},403);
 if(existing?.status==="active")return json({ok:true,status:"active"});
 const status=group.privacy==="private"?"pending":"active";
 await env.DB.prepare("INSERT INTO group_members(group_id,user_id,role,status) VALUES(?,?,'member',?) ON CONFLICT(group_id,user_id) DO UPDATE SET status=excluded.status,joined_at=CURRENT_TIMESTAMP").bind(params.id,user.id,status).run();
 return json({ok:true,status});
};
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to leave a group."},401);
 await env.DB.prepare("DELETE FROM group_members WHERE group_id=? AND user_id=? AND role<>'admin'").bind(params.id,user.id).run();
 return json({ok:true});
};
