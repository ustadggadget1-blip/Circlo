import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request."},400);}
 const document=String(body.document||"");const version=Number(body.version);
 if(document!=="terms"||!Number.isInteger(version))return json({error:"Invalid policy acceptance."},400);
 const current=await env.DB.prepare("SELECT version FROM policy_versions WHERE document_key=? ORDER BY version DESC LIMIT 1").bind(document).first<{version:number}>();
 if(!current||current.version!==version)return json({error:"This policy version has changed. Reload and review the latest version."},409);
 const id=crypto.randomUUID(),ip=request.headers.get("CF-Connecting-IP")||null,agent=request.headers.get("User-Agent")||null;
 await env.DB.batch([
  env.DB.prepare("INSERT OR IGNORE INTO policy_acceptances(id,user_id,document_key,version,ip_address,user_agent) VALUES(?,?,?, ?,?,?)").bind(id,user.id,document,version,ip,agent),
  env.DB.prepare("UPDATE profiles SET accepted_terms_version=? WHERE user_id=?").bind(version,user.id)
 ]);
 return json({ok:true,accepted:true});
};
