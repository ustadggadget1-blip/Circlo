import type { D1Database } from "./_shared/auth";
interface Env { DB: D1Database; }
interface PagesContext { env: Env; }
export const onRequestGet=async({env}:PagesContext):Promise<Response>=>{
 try{
  const result=await env.DB.prepare("SELECT COUNT(*) AS total FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'_cf_KV'").first<{total:number}>();
  const required=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('users','profiles','posts','post_comments','post_reactions','friendships','sessions','auth_rate_limits')").all<{name:string}>();
  const ready=required.results?.length===8;
  return Response.json({ok:ready,database:"connected",applicationTables:result?.total||0,features:{auth:ready,feed:ready,comments:ready,reactions:ready,friends:ready}},{status:ready?200:503,headers:{"Cache-Control":"no-store"}});
 }catch{return Response.json({ok:false,database:"unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});}
};
