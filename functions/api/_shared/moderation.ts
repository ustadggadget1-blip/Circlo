import type { Env } from "./auth";

type ModerationDecision = { status:"disabled"|"allowed"|"blocked"|"review"; categories:string[]; model:string; errorCode?:string };
const MODEL="@cf/meta/llama-guard-3-8b";
export async function moderateUserText(env:Env,text:string):Promise<ModerationDecision>{
 const setting=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='ai_content_moderation_enabled'").first<{setting_value:string}>();
 if(setting?.setting_value!=="1")return {status:"disabled",categories:[],model:MODEL};
 if(!env.AI)return {status:"review",categories:[],model:MODEL,errorCode:"ai_binding_missing"};
 try{
  const result:any=await env.AI.run(MODEL,{messages:[{role:"user",content:text.slice(0,12000)}],max_tokens:128,temperature:0});
  const response=result?.response;
  if(response&&typeof response==="object"&&typeof response.safe==="boolean"){
   const categories=Array.isArray(response.categories)?response.categories.filter((x:any)=>typeof x==="string").slice(0,14):[];
   return {status:response.safe?"allowed":"blocked",categories,model:MODEL};
  }
  const raw=typeof response==="string"?response:typeof result==="string"?result:"";
  const normalized=raw.trim().toLowerCase();
  const categories=[...new Set((raw.match(/S(?:1[0-4]|[1-9])/gi)||[]).map((x:string)=>x.toUpperCase()))];
  if(/^safe\b/.test(normalized))return {status:"allowed",categories:[],model:MODEL};
  if(/^unsafe\b/.test(normalized))return {status:"blocked",categories,model:MODEL};
  return {status:"review",categories,model:MODEL,errorCode:"unrecognized_model_response"};
 }catch{
  return {status:"review",categories:[],model:MODEL,errorCode:"inference_failed"};
 }
}
export async function saveModerationEvent(env:Env,input:{targetType:"post"|"comment";targetId:string;authorId:string;text:string;decision:ModerationDecision}):Promise<void>{
 if(input.decision.status==="disabled")return;
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(input.text));
 const hash=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
 await env.DB.prepare(`INSERT INTO content_moderation_events(id,target_type,target_id,author_id,status,categories_json,model_name,content_hash,error_code)
 VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(target_type,target_id) DO UPDATE SET status=excluded.status,categories_json=excluded.categories_json,model_name=excluded.model_name,content_hash=excluded.content_hash,error_code=excluded.error_code,reviewed_by=NULL,reviewed_at=NULL,review_reason=NULL`)
 .bind(crypto.randomUUID(),input.targetType,input.targetId,input.authorId,input.decision.status,JSON.stringify(input.decision.categories),input.decision.model,hash,input.decision.errorCode||null).run();
}

// Moderation intentionally holds content for review when the AI binding is unavailable or returns an invalid response.
