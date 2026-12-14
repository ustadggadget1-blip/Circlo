import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";

export const onRequestGet = async ({request,env}:PagesContext):Promise<Response> => {
 const user=await getAuthUser(request,env); if(!user)return json({error:"Sign in to view messages."},401);
 const rows=await env.DB.prepare(`SELECT c.id,c.kind,c.title,c.updated_at,
  (SELECT m.body FROM messages m WHERE m.conversation_id=c.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message,
  (SELECT m.created_at FROM messages m WHERE m.conversation_id=c.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message_at,
  (SELECT m.sender_id FROM messages m WHERE m.conversation_id=c.id AND m.deleted_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message_sender_id,
  (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id AND m.sender_id<>? AND m.deleted_at IS NULL
    AND m.created_at>COALESCE((SELECT last_read_at FROM conversation_members WHERE conversation_id=c.id AND user_id=?),'1970-01-01')) AS unread_count,
  (SELECT p.username FROM conversation_members cm JOIN profiles p ON p.user_id=cm.user_id WHERE cm.conversation_id=c.id AND cm.user_id<>? LIMIT 1) AS other_username,
  (SELECT p.display_name FROM conversation_members cm JOIN profiles p ON p.user_id=cm.user_id WHERE cm.conversation_id=c.id AND cm.user_id<>? LIMIT 1) AS other_display_name,
  (SELECT p.avatar_key FROM conversation_members cm JOIN profiles p ON p.user_id=cm.user_id WHERE cm.conversation_id=c.id AND cm.user_id<>? LIMIT 1) AS other_avatar_key,
  (SELECT cm.user_id FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.user_id<>? LIMIT 1) AS other_user_id,
  (SELECT CASE WHEN ou.verified=1 AND (ou.verified_until IS NULL OR datetime(ou.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END FROM conversation_members cm JOIN users ou ON ou.id=cm.user_id WHERE cm.conversation_id=c.id AND cm.user_id<>? LIMIT 1) AS other_verified,
  (SELECT CASE WHEN ou.verified=1 AND (ou.verified_until IS NULL OR datetime(ou.verified_until)>CURRENT_TIMESTAMP) THEN ou.verified_until ELSE NULL END FROM conversation_members cm JOIN users ou ON ou.id=cm.user_id WHERE cm.conversation_id=c.id AND cm.user_id<>? LIMIT 1) AS otherVerifiedUntil,
  (SELECT CASE WHEN COALESCE((SELECT json_extract(settings_json,'$.showActive') FROM user_settings WHERE user_id=cm.user_id AND section='messages'),1)=1 THEN ou.last_active_at ELSE NULL END FROM conversation_members cm JOIN users ou ON ou.id=cm.user_id WHERE cm.conversation_id=c.id AND cm.user_id<>? LIMIT 1) AS other_last_active_at
 FROM conversations c JOIN conversation_members mine ON mine.conversation_id=c.id AND mine.user_id=?
 WHERE c.kind='direct'
 AND NOT EXISTS(SELECT 1 FROM conversation_members other JOIN blocks b ON ((b.blocker_id=? AND b.blocked_id=other.user_id) OR (b.blocker_id=other.user_id AND b.blocked_id=?)) WHERE other.conversation_id=c.id AND other.user_id<>?)
 ORDER BY COALESCE(last_message_at,c.updated_at) DESC LIMIT 100`)
 .bind(user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id).all();
 return json({conversations:rows.results||[]});
};

export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to start a conversation."},401);
 if(!(await rateLimit(request,env,"start_conversation",20)))return json({error:"Too many new conversations. Try again later."},429);
 let body:{userId?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const target=(body.userId||"").trim();if(!target||target===user.id)return json({error:"Choose another person."},400);
 const person=await env.DB.prepare("SELECT u.id FROM users u WHERE u.id=? AND u.status='active'").bind(target).first<{id:string}>();
 if(!person)return json({error:"Account not found."},404);
 const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,target,target,user.id).first();
 if(blocked)return json({error:"This conversation is unavailable."},403);
 const policyRow=await env.DB.prepare("SELECT json_extract(settings_json,'$.whoCanMessage') AS policy FROM user_settings WHERE user_id=? AND section='messages'").bind(target).first<{policy:string|null}>();
 const messagePolicy=policyRow?.policy||"friends";
 if(messagePolicy==="nobody")return json({error:"This person is not accepting new messages."},403);
 const friends=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(user.id,target,target,user.id).first();
 if(messagePolicy==="friends"&&!friends)return json({error:"You can start a private conversation after becoming friends."},403);
 const existing=await env.DB.prepare(`SELECT c.id FROM conversations c JOIN conversation_members a ON a.conversation_id=c.id AND a.user_id=?
 JOIN conversation_members b ON b.conversation_id=c.id AND b.user_id=? WHERE c.kind='direct'
 AND (SELECT COUNT(*) FROM conversation_members x WHERE x.conversation_id=c.id)=2 LIMIT 1`).bind(user.id,target).first<{id:string}>();
 if(existing)return json({conversationId:existing.id,created:false});
 const id=crypto.randomUUID();
 await env.DB.batch([
  env.DB.prepare("INSERT INTO conversations(id,kind,created_by) VALUES(?,'direct',?)").bind(id,user.id),
  env.DB.prepare("INSERT INTO conversation_members(conversation_id,user_id,role) VALUES(?,?,'member'),(?,?,'member')").bind(id,user.id,id,target)
 ]);
 return json({conversationId:id,created:true},201);
};