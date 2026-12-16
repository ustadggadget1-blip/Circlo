import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
const member=async(env:Context["env"],conversationId:string,userId:string)=>env.DB.prepare("SELECT 1 AS ok FROM conversation_members WHERE conversation_id=? AND user_id=?").bind(conversationId,userId).first();
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view messages."},401);
 if(!(await member(env,params.id,user.id)))return json({error:"Conversation not found."},404);
 const blocked=await env.DB.prepare("SELECT 1 AS ok FROM conversation_members other JOIN blocks b ON ((b.blocker_id=? AND b.blocked_id=other.user_id) OR (b.blocker_id=other.user_id AND b.blocked_id=?)) WHERE other.conversation_id=? AND other.user_id<>?").bind(user.id,user.id,params.id,user.id).first();
 if(blocked)return json({error:"This conversation is unavailable."},403);
 const url=new URL(request.url);const before=url.searchParams.get("before");const limit=Math.min(50,Math.max(1,Number(url.searchParams.get("limit")||30)||30));
 const rows=await env.DB.prepare(`SELECT m.id,m.conversation_id,m.sender_id,m.body,m.message_type,m.reply_to_id,m.created_at,m.edited_at,
 p.username,p.display_name,p.avatar_key,
 (SELECT mm.object_key FROM message_media mm WHERE mm.message_id=m.id LIMIT 1) AS media_key,
 (SELECT mm.mime_type FROM message_media mm WHERE mm.message_id=m.id LIMIT 1) AS mime_type,
 CASE WHEN sender.verified=1 AND (sender.verified_until IS NULL OR datetime(sender.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN sender.verified=1 AND (sender.verified_until IS NULL OR datetime(sender.verified_until)>CURRENT_TIMESTAMP) THEN sender.verified_until ELSE NULL END AS verifiedUntil,
 (SELECT MAX(read_at) FROM message_receipts r WHERE r.message_id=m.id AND r.user_id<>m.sender_id) AS read_at,
 m.shared_post_id,m.share_id,op.id AS shared_loaded_id,op.author_id AS shared_author_id,op.body AS shared_body,op.created_at AS shared_created_at,
 opr.username AS shared_username,opr.display_name AS shared_display_name,opr.avatar_key AS shared_avatar_key,
 CASE WHEN ou.verified=1 AND (ou.verified_until IS NULL OR datetime(ou.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS shared_verified,
 (SELECT json_group_array(json_object('key',pm.object_key,'type',pm.media_type,'mimeType',pm.mime_type)) FROM post_media pm WHERE pm.post_id=op.id) AS shared_media_json
 FROM messages m JOIN profiles p ON p.user_id=m.sender_id JOIN users sender ON sender.id=m.sender_id
 LEFT JOIN posts op ON op.id=COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=m.share_id),m.shared_post_id) AND op.status='published'
 LEFT JOIN profiles opr ON opr.user_id=op.author_id LEFT JOIN users ou ON ou.id=op.author_id
 WHERE m.conversation_id=? AND m.deleted_at IS NULL AND (? IS NULL OR m.created_at<?)
 ORDER BY m.created_at DESC,m.id DESC LIMIT ?`).bind(params.id,before,before,limit).all();
 const messages=(rows.results||[]).reverse().map((row:any)=>{let sharedMedia:any[]=[];try{sharedMedia=JSON.parse(row.shared_media_json||"[]");}catch{}return {...row,shared_post_id:row.shared_post_id||null,shared_unavailable:!!row.shared_post_id&&!row.shared_loaded_id,shared_post:row.shared_loaded_id?{id:row.shared_loaded_id,author_id:row.shared_author_id,body:row.shared_body,created_at:row.shared_created_at,username:row.shared_username,display_name:row.shared_display_name,avatar_key:row.shared_avatar_key,verified:row.shared_verified,media:sharedMedia}:null};});
 return json({messages});
};
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to send a message."},401);
 if(!(await rateLimit(request,env,"send_message",60)))return json({error:"You are sending messages too quickly."},429);
 if(!(await member(env,params.id,user.id)))return json({error:"Conversation not found."},404);
 let body:{text?:string;clientMessageId?:string;replyToId?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const text=(body.text||"").trim();if(!text||text.length>5000)return json({error:"Messages must contain 1–5,000 characters."},400);
 const id=body.clientMessageId&&/^[0-9a-f-]{36}$/i.test(body.clientMessageId)?body.clientMessageId:crypto.randomUUID();
 const others=await env.DB.prepare("SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id<>?").bind(params.id,user.id).all<{user_id:string}>();
 if(!others.results?.length)return json({error:"Conversation has no other members."},409);
 const conversation=await env.DB.prepare("SELECT kind FROM conversations WHERE id=?").bind(params.id).first<{kind:string}>();
 if(conversation?.kind==="direct"){
  for(const recipient of others.results){
   const policyRow=await env.DB.prepare("SELECT json_extract(settings_json,'$.whoCanMessage') AS policy FROM user_settings WHERE user_id=? AND section='messages'").bind(recipient.user_id).first<{policy:string|null}>();
   const policy=policyRow?.policy||"friends";
   if(policy==="nobody")return json({error:"This person is not accepting messages."},403);
   if(policy==="friends"){
    const friendship=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(user.id,recipient.user_id,recipient.user_id,user.id).first();
    if(!friendship)return json({error:"You can send messages after becoming friends."},403);
   }
  }
 }
 const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id IN (SELECT user_id FROM conversation_members WHERE conversation_id=?)) OR (blocked_id=? AND blocker_id IN (SELECT user_id FROM conversation_members WHERE conversation_id=?))").bind(user.id,params.id,user.id,params.id).first();
 if(blocked)return json({error:"This conversation is unavailable."},403);
 if(body.replyToId){const parent=await env.DB.prepare("SELECT id FROM messages WHERE id=? AND conversation_id=? AND deleted_at IS NULL").bind(body.replyToId,params.id).first();if(!parent)return json({error:"Reply target not found."},404);}
 const notificationStatements=[];
 for(const recipient of others.results){
  const setting=await env.DB.prepare("SELECT json_extract(settings_json,'$.messages') AS enabled FROM user_settings WHERE user_id=? AND section='notifications'").bind(recipient.user_id).first<{enabled:number|null}>();
  if(setting?.enabled!==0)notificationStatements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'new_message','conversation',?,?)").bind(crypto.randomUUID(),recipient.user_id,user.id,params.id,JSON.stringify({messageId:id})));
 }
 const prior=await env.DB.prepare("SELECT id FROM messages WHERE id=? AND conversation_id=? AND sender_id=?").bind(id,params.id,user.id).first();
 if(prior){const message=await env.DB.prepare("SELECT m.id,m.conversation_id,m.sender_id,m.body,m.message_type,m.reply_to_id,m.created_at,p.username,p.display_name,CASE WHEN sender.verified=1 AND (sender.verified_until IS NULL OR datetime(sender.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN sender.verified=1 AND (sender.verified_until IS NULL OR datetime(sender.verified_until)>CURRENT_TIMESTAMP) THEN sender.verified_until ELSE NULL END AS verifiedUntil FROM messages m JOIN profiles p ON p.user_id=m.sender_id JOIN users sender ON sender.id=m.sender_id WHERE m.id=?").bind(id).first();return json({message,duplicate:true});}
 const statements=[
  env.DB.prepare("INSERT INTO messages(id,conversation_id,sender_id,body,message_type,reply_to_id) VALUES(?,?,?,?,'text',?)").bind(id,params.id,user.id,text,body.replyToId||null),
  env.DB.prepare("UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(params.id),
  ...others.results.map(row=>env.DB.prepare("INSERT OR IGNORE INTO message_receipts(message_id,user_id) VALUES(?,?)").bind(id,row.user_id)),
  ...notificationStatements
 ];
 await env.DB.batch(statements);
 const message=await env.DB.prepare("SELECT m.id,m.conversation_id,m.sender_id,m.body,m.message_type,m.reply_to_id,m.created_at,p.username,p.display_name,CASE WHEN sender.verified=1 AND (sender.verified_until IS NULL OR datetime(sender.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN sender.verified=1 AND (sender.verified_until IS NULL OR datetime(sender.verified_until)>CURRENT_TIMESTAMP) THEN sender.verified_until ELSE NULL END AS verifiedUntil FROM messages m JOIN profiles p ON p.user_id=m.sender_id JOIN users sender ON sender.id=m.sender_id WHERE m.id=?").bind(id).first();
 return json({message},201);
};