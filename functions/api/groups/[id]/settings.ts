import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage this group."},401);
 if(!(await rateLimit(request,env,"group_settings",20)))return json({error:"Too many changes. Try again later."},429);
 const group=await env.DB.prepare("SELECT owner_id FROM groups WHERE id=? AND status='active'").bind(params.id).first<{owner_id:string}>();
 if(!group)return json({error:"Group not found."},404);
 const role=await env.DB.prepare("SELECT role FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(params.id,user.id).first<{role:string}>();
 if(group.owner_id!==user.id&&role?.role!=="admin")return json({error:"Only the group owner or an administrator can edit group settings."},403);
 let body:{name?:string;description?:string;privacy?:string;topic?:string;location?:string;tags?:unknown;rules?:unknown};
 try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const name=(body.name||"").trim(),description=(body.description||"").trim(),privacy=body.privacy||"public",topic=(body.topic||"").trim(),location=(body.location||"").trim();
 if(name.length<3||name.length>80)return json({error:"Group name must be 3–80 characters."},400);
 if(description.length>1000)return json({error:"Description must be 1,000 characters or fewer."},400);
 if(!["public","private"].includes(privacy))return json({error:"Choose public or private privacy."},400);
 if(topic.length>60||location.length>100)return json({error:"Topic or location is too long."},400);
 const tags=Array.isArray(body.tags)?[...new Set(body.tags.map(x=>String(x).trim()).filter(Boolean))]:[];
 const rules=Array.isArray(body.rules)?body.rules.map(x=>String(x).trim()).filter(Boolean):[];
 if(tags.length>10||tags.some(x=>x.length>30))return json({error:"Add up to 10 tags, each 30 characters or fewer."},400);
 if(rules.length>10||rules.some(x=>x.length>300))return json({error:"Add up to 10 rules, each 300 characters or fewer."},400);
 await env.DB.prepare("UPDATE groups SET name=?,description=?,privacy=?,topic=?,location_label=?,tags_json=?,rules_json=? WHERE id=? AND status='active'").bind(name,description,privacy,topic||null,location||null,JSON.stringify(tags),JSON.stringify(rules),params.id).run();
 const updated=await env.DB.prepare("SELECT g.id,g.owner_id,g.name,g.slug,g.description,g.privacy,g.avatar_key,g.cover_key,g.topic,g.location_label,g.tags_json,g.rules_json,g.created_at,gm.status AS membership_status,gm.role AS membership_role,(SELECT COUNT(*) FROM group_members x WHERE x.group_id=g.id AND x.status='active') AS member_count FROM groups g LEFT JOIN group_members gm ON gm.group_id=g.id AND gm.user_id=? WHERE g.id=?").bind(user.id,params.id).first();
 return json({ok:true,group:updated});
};
