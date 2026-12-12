import { getAuthUser, type PagesContext } from "../../../_shared/auth";
const canExport=async(env:any,id:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','revenue') LIMIT 1").bind(id).first());
const cell=(value:unknown)=>'"'+String(value??"").replace(/"/g,'""')+'"';
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return new Response("Sign in required.",{status:401});
 if(!(await canExport(env,user.id)))return new Response("Revenue administration access required.",{status:403});
 const url=new URL(request.url),from=url.searchParams.get("from"),to=url.searchParams.get("to");
 if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to)))return new Response("Use YYYY-MM-DD dates.",{status:400});
 const rows=await env.DB.prepare(`SELECT created_at,revenue_type,currency,gross_minor,platform_cut_minor,creator_share_minor,gateway_fee_minor,applied_percentage,reference_type,reference_id,idempotency_key
  FROM platform_revenue_entries WHERE (? IS NULL OR date(created_at)>=date(?)) AND (? IS NULL OR date(created_at)<=date(?)) ORDER BY created_at DESC LIMIT 10000`)
  .bind(from,from,to,to).all<any>();
 const headers=["created_at","revenue_type","currency","gross_minor","platform_cut_minor","creator_share_minor","gateway_fee_minor","applied_percentage","reference_type","reference_id","idempotency_key"];
 const csv=[headers.map(cell).join(","),...(rows.results||[]).map(row=>headers.map(key=>cell(row[key])).join(","))].join("\r\n");
 return new Response(csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=circlo-revenue.csv","Cache-Control":"no-store"}});
};
