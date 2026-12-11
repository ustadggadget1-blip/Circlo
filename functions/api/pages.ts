import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to browse pages."},401);
 const url=new URL(request.url);const q=(url.searchParams.get("q")||"").trim().replace(/[\\%_]/g,"").slice(0,60),pattern=q?"%"+q+"%":"%";
 const rows=await env.DB.prepare("SELECT p.id,p.name,p.slug,p.category,p.description,p.avatar_key,p.cover_key,p.created_at,CASE WHEN p.owner_id=? THEN 'owner' WHEN pf.user_id IS NOT NULL THEN 'following' ELSE NULL END AS viewer_status,(SELECT COUNT(*) FROM page_followers x WHERE x.page_id=p.id) AS follower_count FROM pages p LEFT JOIN page_followers pf ON pf.page_id=p.id AND pf.user_id=? WHERE p.status='active' AND (p.name LIKE ? COLLATE NOCASE OR COALESCE(p.category,'') LIKE ? COLLATE NOCASE OR p.description LIKE ? COLLATE NOCASE) ORDER BY CASE WHEN p.owner_id=? THEN 0 WHEN pf.user_id IS NOT NULL THEN 1 ELSE 2 END,p.created_at DESC LIMIT 50").bind(user.id,user.id,pattern,pattern,pattern,user.id).all();
 return json({pages:rows.results||[]});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to create a page."},401);
 if(!(await rateLimit(request,env,"create_page",5)))return json({error:"Page creation limit reached. Try again later."},429);
 let body:{name?:string;category?:string;description?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const name=(body.name||"").trim(),category=(body.category||"").trim().slice(0,60),description=(body.description||"").trim();
 if(name.length<2||name.length>80)return json({error:"Page name must be 2–80 characters."},400);
 if(description.length>1000)return json({error:"Description is too long."},400);
 const slug=name.toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)+"-"+crypto.randomUUID().slice(0,6),id=crypto.randomUUID();
 try{await env.DB.batch([env.DB.prepare("INSERT INTO pages(id,owner_id,name,slug,category,description) VALUES(?,?,?,?,?,?)").bind(id,user.id,name,slug,category||null,description),env.DB.prepare("INSERT INTO page_roles(page_id,user_id,role) VALUES(?,?,'admin')").bind(id,user.id)]);return json({ok:true,page:{id,name,slug,category:category||null,description,viewer_status:"owner",follower_count:0}},201);}catch{return json({error:"Page could not be created. Please try again."},500);}
};
