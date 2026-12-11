import { json, type PagesContext } from "../_shared/auth";
export const onRequestGet = async ({request,env}:PagesContext):Promise<Response>=>{
 const key=new URL(request.url).searchParams.get("document")||"";
 if(!/^(terms|privacy|community-standards|cookies|ads-policy|monetization-terms|refund-policy)$/.test(key))return json({error:"Unknown policy."},404);
 const policy=await env.DB.prepare("SELECT document_key,version,effective_date,title,content_json,published_at FROM policy_versions WHERE document_key=? ORDER BY version DESC LIMIT 1").bind(key).first<any>();
 if(!policy)return json({policy:null});
 let content:any=null;try{content=JSON.parse(policy.content_json);}catch{}
 return json({policy:{...policy,content}});
};
