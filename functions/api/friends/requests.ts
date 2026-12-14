import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env); if(!user)return json({error:"Sign in to view friend requests."},401);
 const [incoming,outgoing,friends]=await Promise.all([
  env.DB.prepare(`SELECT f.id,f.created_at,u.id AS user_id,p.username,p.display_name,p.avatar_key,CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,(SELECT COUNT(*) FROM profiles mp WHERE mp.user_id NOT IN (?,u.id) AND EXISTS(SELECT 1 FROM friendships mf1 WHERE mf1.status='accepted' AND ((mf1.requester_id=? AND mf1.addressee_id=mp.user_id) OR (mf1.addressee_id=? AND mf1.requester_id=mp.user_id))) AND EXISTS(SELECT 1 FROM friendships mf2 WHERE mf2.status='accepted' AND ((mf2.requester_id=u.id AND mf2.addressee_id=mp.user_id) OR (mf2.addressee_id=u.id AND mf2.requester_id=mp.user_id)))) AS mutual_count FROM friendships f JOIN users u ON u.id=f.requester_id JOIN profiles p ON p.user_id=u.id WHERE f.addressee_id=? AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50`).bind(user.id,user.id,user.id,user.id).all(),
  env.DB.prepare(`SELECT f.id,f.created_at,u.id AS user_id,p.username,p.display_name,p.avatar_key,CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,(SELECT COUNT(*) FROM profiles mp WHERE mp.user_id NOT IN (?,u.id) AND EXISTS(SELECT 1 FROM friendships mf1 WHERE mf1.status='accepted' AND ((mf1.requester_id=? AND mf1.addressee_id=mp.user_id) OR (mf1.addressee_id=? AND mf1.requester_id=mp.user_id))) AND EXISTS(SELECT 1 FROM friendships mf2 WHERE mf2.status='accepted' AND ((mf2.requester_id=u.id AND mf2.addressee_id=mp.user_id) OR (mf2.addressee_id=u.id AND mf2.requester_id=mp.user_id)))) AS mutual_count FROM friendships f JOIN users u ON u.id=f.addressee_id JOIN profiles p ON p.user_id=u.id WHERE f.requester_id=? AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50`).bind(user.id,user.id,user.id,user.id).all(),
  env.DB.prepare(`SELECT u.id AS user_id,p.username,p.display_name,p.avatar_key,CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil,(SELECT COUNT(*) FROM profiles mp WHERE mp.user_id NOT IN (?,u.id) AND EXISTS(SELECT 1 FROM friendships mf1 WHERE mf1.status='accepted' AND ((mf1.requester_id=? AND mf1.addressee_id=mp.user_id) OR (mf1.addressee_id=? AND mf1.requester_id=mp.user_id))) AND EXISTS(SELECT 1 FROM friendships mf2 WHERE mf2.status='accepted' AND ((mf2.requester_id=u.id AND mf2.addressee_id=mp.user_id) OR (mf2.addressee_id=u.id AND mf2.requester_id=mp.user_id)))) AS mutual_count FROM friendships f JOIN users u ON u.id=CASE WHEN f.requester_id=? THEN f.addressee_id ELSE f.requester_id END JOIN profiles p ON p.user_id=u.id WHERE (f.requester_id=? OR f.addressee_id=?) AND f.status='accepted' ORDER BY p.display_name LIMIT 100`).bind(user.id,user.id,user.id,user.id,user.id,user.id).all()
 ]);
 return json({incoming:incoming.results||[],outgoing:outgoing.results||[],friends:friends.results||[]});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to send a friend request."},401);
 if(!(await rateLimit(request,env,"friend_request",30)))return json({error:"Too many friend requests. Try again later."},429);
 let body:{userId?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const target=(body.userId||"").trim();if(!target||target===user.id)return json({error:"Choose another account."},400);
 const policyRow=await env.DB.prepare("SELECT json_extract(settings_json,'$.friendRequests') AS policy FROM user_settings WHERE user_id=? AND section='privacy'").bind(target).first<{policy:string|null}>();
 const friendPolicy=policyRow?.policy||"everyone";
 if(friendPolicy==="nobody")return json({error:"This person is not accepting friend requests."},403);
 if(friendPolicy==="friends_of_friends"){
  const mutual=await env.DB.prepare("SELECT 1 AS ok FROM profiles mp WHERE mp.user_id NOT IN (?,?) AND EXISTS(SELECT 1 FROM friendships f1 WHERE f1.status='accepted' AND ((f1.requester_id=? AND f1.addressee_id=mp.user_id) OR (f1.addressee_id=? AND f1.requester_id=mp.user_id))) AND EXISTS(SELECT 1 FROM friendships f2 WHERE f2.status='accepted' AND ((f2.requester_id=? AND f2.addressee_id=mp.user_id) OR (f2.addressee_id=? AND f2.requester_id=mp.user_id))) LIMIT 1").bind(user.id,target,user.id,user.id,target,target).first();
  if(!mutual)return json({error:"This person only accepts requests from friends of friends."},403);
 }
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
 const notificationSetting=await env.DB.prepare("SELECT json_extract(settings_json,'$.friendRequests') AS enabled FROM user_settings WHERE user_id=? AND section='notifications'").bind(target).first<{enabled:number|null}>();
 const statements=[env.DB.prepare("INSERT INTO friendships(id,requester_id,addressee_id,status) VALUES(?,?,?,'pending')").bind(id,user.id,target)];
 if(notificationSetting?.enabled!==0)statements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'friend_request','friendship',?,?)").bind(crypto.randomUUID(),target,user.id,id,"{}"));
 await env.DB.batch(statements);
 return json({ok:true,requestId:id},201);
};
