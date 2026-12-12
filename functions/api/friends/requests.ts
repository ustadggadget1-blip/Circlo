import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env); if(!user)return json({error:"Sign in to view friend requests."},401);
 const [incoming,outgoing,friends,suggestions]=await Promise.all([
  env.DB.prepare(`SELECT f.id,f.created_at,u.id AS user_id,p.username,p.display_name,p.avatar_key FROM friendships f JOIN users u ON u.id=f.requester_id JOIN profiles p ON p.user_id=u.id WHERE f.addressee_id=? AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50`).bind(user.id).all(),
  env.DB.prepare(`SELECT f.id,f.created_at,u.id AS user_id,p.username,p.display_name,p.avatar_key FROM friendships f JOIN users u ON u.id=f.addressee_id JOIN profiles p ON p.user_id=u.id WHERE f.requester_id=? AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50`).bind(user.id).all(),
  env.DB.prepare(`SELECT u.id AS user_id,p.username,p.display_name,p.avatar_key FROM friendships f JOIN users u ON u.id=CASE WHEN f.requester_id=? THEN f.addressee_id ELSE f.requester_id END JOIN profiles p ON p.user_id=u.id WHERE (f.requester_id=? OR f.addressee_id=?) AND f.status='accepted' ORDER BY p.display_name LIMIT 100`).bind(user.id,user.id,user.id).all(),
  env.DB.prepare(`SELECT u.id AS user_id,p.username,p.display_name,p.avatar_key,COUNT(DISTINCT CASE WHEN f2.id IS NOT NULL THEN CASE WHEN f1.requester_id=? THEN f1.addressee_id ELSE f1.requester_id END END) AS mutual_count FROM users u JOIN profiles p ON p.user_id=u.id LEFT JOIN friendships f1 ON f1.status='accepted' AND (f1.requester_id=? OR f1.addressee_id=?) LEFT JOIN friendships f2 ON f2.status='accepted' AND (f2.requester_id=u.id OR f2.addressee_id=u.id) AND (CASE WHEN f2.requester_id=u.id THEN f2.addressee_id ELSE f2.requester_id END)=(CASE WHEN f1.requester_id=? THEN f1.addressee_id ELSE f1.requester_id END) WHERE u.status='active' AND u.id<>? AND NOT EXISTS(SELECT 1 FROM friendships existing WHERE (existing.requester_id=? AND existing.addressee_id=u.id) OR (existing.requester_id=u.id AND existing.addressee_id=?)) AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?)) GROUP BY u.id,p.username,p.display_name,p.avatar_key HAVING mutual_count>0 ORDER BY mutual_count DESC,p.display_name LIMIT 12`).bind(user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id,user.id).all()
 ]);
 return json({incoming:incoming.results||[],outgoing:outgoing.results||[],friends:friends.results||[],suggestions:suggestions.results||[]});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to send a friend request."},401);
 if(!(await rateLimit(request,env,"friend_request",30)))return json({error:"Too many friend requests. Try again later."},429);
 let body:{userId?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const target=(body.userId||"").trim();if(!target||target===user.id)return json({error:"Choose another account."},400);
 const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,target,target,user.id).first();
 if(blocked)return json({error:"This connection is unavailable."},404);
 const targetUser=await env.DB.prepare("SELECT id FROM users WHERE id=? AND status='active'").bind(target).first();
 if(!targetUser)return json({error:"Account not found."},404);
 const exists=await env.DB.prepare("SELECT id,status,requester_id,addressee_id FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)").bind(user.id,target,target,user.id).first<{id:string;status:string;requester_id:string;addressee_id:string}>();
 if(exists?.status==="accepted")return json({error:"You are already friends."},409);
 if(exists?.status==="pending"){
  if(exists.requester_id===target&&exists.addressee_id===user.id)return json({error:"This person has already sent you a request. Accept it from your incoming requests."},409);
  return json({error:"A friend request is already pending."},409);
 }
 if(exists)await env.DB.prepare("DELETE FROM friendships WHERE id=?").bind(exists.id).run();
 const id=crypto.randomUUID();
 await env.DB.batch([
  env.DB.prepare("INSERT INTO friendships(id,requester_id,addressee_id,status) VALUES(?,?,?,'pending')").bind(id,user.id,target),
  env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'friend_request','friendship',?,?)").bind(crypto.randomUUID(),target,user.id,id,"{}")
 ]);
 return json({ok:true,requestId:id},201);
};
