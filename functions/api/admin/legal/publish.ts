import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
const keys=["terms","privacy","community-standards","cookies","ads-policy","monetization-terms","refund-policy"];
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 const admin=await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','legal') LIMIT 1").bind(user.id).first();if(!admin)return json({error:"You do not have permission to publish policies."},403);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request."},400);}
 const key=String(body.document||""),title=String(body.title||"").trim().slice(0,120),date=String(body.effectiveDate||new Date().toISOString().slice(0,10)),content=body.content;
 if(!keys.includes(key)||!title||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)||!content||!Array.isArray(content.sections)||content.sections.length<1||content.sections.length>40)return json({error:"Provide a valid policy, effective date, title and sections."},400);
 const current=await env.DB.prepare("SELECT COALESCE(MAX(version),0) AS version FROM policy_versions WHERE document_key=?").bind(key).first<{version:number}>();
 const version=(current?.version||0)+1;
 const serialized=JSON.stringify({summary:Array.isArray(content.summary)?content.summary.slice(0,8):[],sections:content.sections.map((section:any)=>({heading:String(section.heading||"").slice(0,180),body:Array.isArray(section.body)?section.body.slice(0,20).map((p:any)=>String(p).slice(0,5000)):[]}))});
 await env.DB.prepare("INSERT INTO policy_versions(id,document_key,version,effective_date,title,content_json,published_by) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),key,version,date,title,serialized,user.id).run();
 return json({ok:true,document:key,version,effectiveDate:date});
};
