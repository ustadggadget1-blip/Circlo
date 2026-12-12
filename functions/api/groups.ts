import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to browse groups."},401);
 const url=new URL(request.url);const q=(url.searchParams.get("q")||"").trim().replace(/[\\%_]/g,"").slice(0,60);const pattern=q?"%"+q+"%":"%";
 const rows=await env.DB.prepare("SELECT g.id,g.name,g.slug,g.description,g.privacy,g.avatar_key,g.created_at,gm.status AS membership_status,gm.role AS membership_role,(SELECT COUNT(*) FROM group_members x WHERE x.group_id=g.id AND x.status='active') AS member_count FROM groups g LEFT JOIN group_members gm ON gm.group_id=g.id AND gm.user_id=? WHERE g.status='active' AND (g.privacy='public' OR gm.user_id IS NOT NULL OR g.owner_id=?) AND (g.name LIKE ? COLLATE NOCASE OR g.description LIKE ? COLLATE NOCASE) ORDER BY CASE WHEN gm.status='active' THEN 0 ELSE 1 END,g.created_at DESC LIMIT 50").bind(user.id,user.id,pattern,pattern).all();
 return json({groups:rows.results||[]});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to create a group."},401);
 if(!(await rateLimit(request,env,"create_group",5)))return json({error:"Group creation limit reached. Try again later."},429);
 let body:{name?:string;description?:string;privacy?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const name=(body.name||"").trim(),description=(body.description||"").trim(),privacy=body.privacy||"public";
 if(name.length<3||name.length>80)return json({error:"Group name must be 3–80 characters."},400);
 if(description.length>1000)return json({error:"Description is too long."},400);
 if(!["public","private"].includes(privacy))return json({error:"Choose public or private privacy."},400);
 const duplicate=await env.DB.prepare("SELECT id FROM groups WHERE owner_id=? AND name=? COLLATE NOCASE AND created_at>=datetime('now','-10 minutes') LIMIT 1").bind(user.id,name).first<{id:string}>();if(duplicate)return json({error:"You recently created a group with this name. Please wait or choose another name."},409);
 const slug=name.toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)+"-"+crypto.randomUUID().slice(0,6),id=crypto.randomUUID();
 try{await env.DB.batch([env.DB.prepare("INSERT INTO groups(id,owner_id,name,slug,description,privacy) VALUES(?,?,?,?,?,?)").bind(id,user.id,name,slug,description,privacy),env.DB.prepare("INSERT INTO group_members(group_id,user_id,role,status) VALUES(?,?,'admin','active')").bind(id,user.id)]);return json({ok:true,group:{id,name,slug,description,privacy,membership_status:"active",membership_role:"admin",member_count:1}},201);}catch{return json({error:"Group could not be created. Please try again."},500);}
};
