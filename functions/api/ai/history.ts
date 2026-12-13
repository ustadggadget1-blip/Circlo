import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";

type Attachment = { key:string; name:string; contentType:string; size:number };
async function eraseAttachments(env:any, rows:any[]):Promise<void>{
  for(const row of rows){
    let items:Attachment[]=[];try{items=JSON.parse(row.attachments||"[]")}catch{}
    for(const item of items)if(item?.key)await env.MEDIA.delete(item.key).catch(()=>undefined);
  }
}
async function purgeExpired(env:any,userId:string):Promise<void>{
  const rows=(await env.DB.prepare("SELECT id,attachments FROM ai_messages WHERE userId=? AND purgeAfter IS NOT NULL AND datetime(purgeAfter)<=CURRENT_TIMESTAMP").bind(userId).all<any>()).results||[];
  if(!rows.length)return;
  await eraseAttachments(env,rows);
  await env.DB.batch(rows.map((r:any)=>env.DB.prepare("UPDATE ai_messages SET text='',attachments='[]',purgeAfter=NULL WHERE id=? AND userId=?").bind(r.id,userId)));
}
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view your Circlo AI chats."},401);
 await purgeExpired(env,user.id);
 const url=new URL(request.url);
 const pref=await env.DB.prepare("SELECT saveHistory FROM ai_user_preferences WHERE userId=?").bind(user.id).first<any>();
 const saveHistory=pref?!!pref.saveHistory:true;
 if(!saveHistory)return json({saveHistory:false,conversation:null,messages:[],conversations:[]});
 if(url.searchParams.get("list")==="1"){
  const conversations=(await env.DB.prepare("SELECT c.id,c.title,c.createdAt,c.updatedAt,(SELECT text FROM ai_messages m WHERE m.conversationId=c.id AND m.userId=c.userId AND m.deletedAt IS NULL ORDER BY m.createdAt DESC LIMIT 1) preview FROM ai_conversations c WHERE c.userId=? AND c.deletedAt IS NULL ORDER BY c.updatedAt DESC LIMIT 100").bind(user.id).all<any>()).results||[];
  return json({saveHistory:true,conversations});
 }
 let conversationId=url.searchParams.get("conversationId")||"";
 let conversation:any=null;
 if(conversationId)conversation=await env.DB.prepare("SELECT id,title,createdAt,updatedAt FROM ai_conversations WHERE id=? AND userId=? AND deletedAt IS NULL").bind(conversationId,user.id).first<any>();
 else conversation=await env.DB.prepare("SELECT id,title,createdAt,updatedAt FROM ai_conversations WHERE userId=? AND deletedAt IS NULL ORDER BY updatedAt DESC LIMIT 1").bind(user.id).first<any>();
 if(!conversation)return json({saveHistory:true,conversation:null,messages:[],conversations:[]});
 const before=url.searchParams.get("before");
 const rows=before
  ? await env.DB.prepare("SELECT id,conversationId,role,text,attachments,status,clientId,createdAt FROM ai_messages WHERE conversationId=? AND userId=? AND deletedAt IS NULL AND createdAt<? ORDER BY createdAt DESC LIMIT 30").bind(conversation.id,user.id,before).all<any>()
  : await env.DB.prepare("SELECT id,conversationId,role,text,attachments,status,clientId,createdAt FROM ai_messages WHERE conversationId=? AND userId=? AND deletedAt IS NULL ORDER BY createdAt DESC LIMIT 30").bind(conversation.id,user.id).all<any>();
 const messages=(rows.results||[]).reverse().map((m:any)=>({...m,attachments:(()=>{try{return JSON.parse(m.attachments||"[]").map((a:Attachment)=>({...a,url:"/api/ai/attachment?key="+encodeURIComponent(a.key)}))}catch{return []}})()}));
 const conversations=(await env.DB.prepare("SELECT id,title,createdAt,updatedAt,(SELECT text FROM ai_messages m WHERE m.conversationId=c.id AND m.userId=c.userId AND m.deletedAt IS NULL ORDER BY m.createdAt DESC LIMIT 1) preview FROM ai_conversations c WHERE c.userId=? AND c.deletedAt IS NULL ORDER BY c.updatedAt DESC LIMIT 100").bind(user.id).all<any>()).results||[];
 return json({saveHistory:true,conversation,messages,conversations,hasOlder:(rows.results||[]).length===30});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to start a Circlo AI chat."},401);
 let body:any;try{body=await request.json()}catch{return json({error:"Invalid request."},400)}
 const title=typeof body.title==="string"?body.title.trim().slice(0,80):"New chat";
 const id=crypto.randomUUID();
 const pref=await env.DB.prepare("SELECT saveHistory FROM ai_user_preferences WHERE userId=?").bind(user.id).first<any>();
 if(pref&&Number(pref.saveHistory)===0)return json({error:"Chat saving is turned off. Turn it on to keep conversations."},409);
 await env.DB.prepare("INSERT INTO ai_conversations(id,userId,title) VALUES(?,?,?)").bind(id,user.id,title||"New chat").run();
 return json({conversation:{id,title:title||"New chat",createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()},messages:[]},201);
};
export const onRequestDelete=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 let body:any;try{body=await request.json()}catch{return json({error:"Invalid request."},400)}
 const now=new Date().toISOString(),purgeAfter=new Date(Date.now()+30*86400000).toISOString(),deleteNow=body.deleteNow===true;
 const where=(body.all===true)?"userId=? AND deletedAt IS NULL":body.conversationId?"conversationId=? AND userId=? AND deletedAt IS NULL":body.messageId?"id=? AND userId=? AND deletedAt IS NULL":"";
 if(!where)return json({error:"Choose a message or conversation to delete."},400);
 const params=body.all===true?[user.id]:body.conversationId?[body.conversationId,user.id]:[body.messageId,user.id];
 const rows=(await env.DB.prepare("SELECT id,attachments FROM ai_messages WHERE "+where).bind(...params).all<any>()).results||[];
 if(deleteNow)await eraseAttachments(env,rows);
 const statements:any[]=[];
 if(body.all===true){
  statements.push(env.DB.prepare("UPDATE ai_conversations SET deletedAt=?,updatedAt=? WHERE userId=? AND deletedAt IS NULL").bind(now,now,user.id));
  statements.push(env.DB.prepare("DELETE FROM circlo_ai_logs WHERE user_id=?").bind(user.id));
  statements.push(env.DB.prepare("UPDATE ai_messages SET deletedAt=?,purgeAfter=?,text=CASE WHEN ?=1 THEN '' ELSE text END,attachments=CASE WHEN ?=1 THEN '[]' ELSE attachments END WHERE userId=? AND deletedAt IS NULL").bind(now,deleteNow?now:purgeAfter,deleteNow?1:0,deleteNow?1:0,user.id));
 }else if(body.conversationId){
  statements.push(env.DB.prepare("UPDATE ai_conversations SET deletedAt=?,updatedAt=? WHERE id=? AND userId=? AND deletedAt IS NULL").bind(now,now,body.conversationId,user.id));
  statements.push(env.DB.prepare("DELETE FROM circlo_ai_logs WHERE conversation_id=? AND user_id=?").bind(body.conversationId,user.id));
  statements.push(env.DB.prepare("UPDATE ai_messages SET deletedAt=?,purgeAfter=?,text=CASE WHEN ?=1 THEN '' ELSE text END,attachments=CASE WHEN ?=1 THEN '[]' ELSE attachments END WHERE conversationId=? AND userId=? AND deletedAt IS NULL").bind(now,deleteNow?now:purgeAfter,deleteNow?1:0,deleteNow?1:0,body.conversationId,user.id));
 }else{
  statements.push(env.DB.prepare("UPDATE ai_messages SET deletedAt=?,purgeAfter=?,text=CASE WHEN ?=1 THEN '' ELSE text END,attachments=CASE WHEN ?=1 THEN '[]' ELSE attachments END WHERE id=? AND userId=? AND deletedAt IS NULL").bind(now,deleteNow?now:purgeAfter,deleteNow?1:0,deleteNow?1:0,body.messageId,user.id));
  const legacyId=typeof body.messageId==="string"&&/(?:-u|-a)$/.test(body.messageId)?body.messageId.slice(0,-2):"";
  if(legacyId)statements.push(env.DB.prepare("DELETE FROM circlo_ai_logs WHERE id=? AND user_id=?").bind(legacyId,user.id));
 }
 await env.DB.batch(statements);
 return json({ok:true,deletedAt:now,permanent:deleteNow});
};

export const onRequestPatch=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 let body:any;try{body=await request.json()}catch{return json({error:"Invalid request."},400)}
 const id=typeof body.conversationId==="string"?body.conversationId:"";
 const title=typeof body.title==="string"?body.title.trim().slice(0,80):"";
 if(!id||!title)return json({error:"Enter a conversation title."},400);
 const result:any=await env.DB.prepare("UPDATE ai_conversations SET title=?,updatedAt=CURRENT_TIMESTAMP WHERE id=? AND userId=? AND deletedAt IS NULL").bind(title,id,user.id).run();
 return result.meta?.changes?json({ok:true,title}):json({error:"Conversation not found."},404);
};
