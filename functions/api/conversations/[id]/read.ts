import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update read receipts."},401);
 const member=await env.DB.prepare("SELECT 1 AS ok FROM conversation_members WHERE conversation_id=? AND user_id=?").bind(params.id,user.id).first();
 if(!member)return json({error:"Conversation not found."},404);
 const blocked=await env.DB.prepare("SELECT 1 AS ok FROM conversation_members other JOIN blocks b ON ((b.blocker_id=? AND b.blocked_id=other.user_id) OR (b.blocker_id=other.user_id AND b.blocked_id=?)) WHERE other.conversation_id=? AND other.user_id<>?").bind(user.id,user.id,params.id,user.id).first();
 if(blocked)return json({error:"This conversation is unavailable."},403);
 const settings=await env.DB.prepare("SELECT settings_json FROM user_settings WHERE user_id=? AND section='messages'").bind(user.id).first<{settings_json:string}>();
 let readReceipts=true;try{if(settings?.settings_json)readReceipts=JSON.parse(settings.settings_json).readReceipts!==false;}catch{}
 const receiptSql=readReceipts
  ? `INSERT INTO message_receipts(message_id,user_id,delivered_at,read_at) SELECT m.id,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM messages m WHERE m.conversation_id=? AND m.sender_id<>? AND m.deleted_at IS NULL ON CONFLICT(message_id,user_id) DO UPDATE SET delivered_at=COALESCE(message_receipts.delivered_at,CURRENT_TIMESTAMP),read_at=COALESCE(message_receipts.read_at,CURRENT_TIMESTAMP)`
  : `INSERT INTO message_receipts(message_id,user_id,delivered_at) SELECT m.id,?,CURRENT_TIMESTAMP FROM messages m WHERE m.conversation_id=? AND m.sender_id<>? AND m.deleted_at IS NULL ON CONFLICT(message_id,user_id) DO UPDATE SET delivered_at=COALESCE(message_receipts.delivered_at,CURRENT_TIMESTAMP)`;
 await env.DB.batch([
  env.DB.prepare(receiptSql).bind(user.id,params.id,user.id),
  env.DB.prepare("UPDATE conversation_members SET last_read_at=CURRENT_TIMESTAMP WHERE conversation_id=? AND user_id=?").bind(params.id,user.id)
 ]);
 return json({ok:true,readReceipts});
};