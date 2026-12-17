import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";

export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Sign in to view followers."},401);
 const url=new URL(request.url),username=(url.searchParams.get("username")||"").trim().replace(/^@/,""),type=url.searchParams.get("type")==="following"?"following":"followers";
 if(!username)return json({error:"Choose a profile."},400);
 const profile=await env.DB.prepare("SELECT user_id,privacy FROM profiles WHERE username=? COLLATE NOCASE").bind(username).first<{user_id:string;privacy:string}>();
 if(!profile)return json({error:"Profile not found."},404);
 if(profile.user_id!==viewer.id){
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewer.id,profile.user_id,profile.user_id,viewer.id).first();
  if(blocked)return json({error:"Profile not found."},404);
  if(profile.privacy!=="public"){
   const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(profile.user_id,viewer.id,viewer.id,profile.user_id).first();
   if(!friend)return json({error:"This list is not available."},403);
  }
 }
 const relation=type==="followers"?"f.followed_user_id=?":"f.follower_id=?";
 const member=type==="followers"?"f.follower_id":"f.followed_user_id";
 const rows=await env.DB.prepare(`SELECT u.id AS user_id,p.username,p.display_name,p.avatar_key,
  EXISTS(SELECT 1 FROM friendships fr WHERE fr.status='accepted' AND ((fr.requester_id=? AND fr.addressee_id=u.id) OR (fr.addressee_id=? AND fr.requester_id=u.id))) AS is_friend,
  EXISTS(SELECT 1 FROM follows fw WHERE fw.follower_id=? AND fw.followed_user_id=u.id) AS is_following,
  (SELECT id FROM friendships fr WHERE fr.status='pending' AND fr.requester_id=? AND fr.addressee_id=u.id LIMIT 1) AS request_id
  FROM follows f JOIN users u ON u.id=${member} JOIN profiles p ON p.user_id=u.id
  WHERE ${relation} AND u.status='active'
  AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
  ORDER BY f.created_at DESC LIMIT 100`).bind(viewer.id,viewer.id,viewer.id,viewer.id,profile.user_id,viewer.id,viewer.id).all();
 const count=await env.DB.prepare(type==="followers"?"SELECT COUNT(*) AS total FROM follows WHERE followed_user_id=?":"SELECT COUNT(*) AS total FROM follows WHERE follower_id=?").bind(profile.user_id).first<{total:number}>();
 return json({type,people:rows.results||[],count:count?.total||0});
};

export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Sign in to follow people."},401);
 if(!(await rateLimit(request,env,"follow_user",60)))return json({error:"You are following people too quickly."},429);
 let body:{userId?:string};try{body=await request.json();}catch{return json({error:"Choose a person to follow."},400);}
 const target=(body.userId||"").trim();if(!target||target===viewer.id||target.length>100)return json({error:"Choose another account."},400);
 const profile=await env.DB.prepare("SELECT p.privacy,u.status FROM profiles p JOIN users u ON u.id=p.user_id WHERE p.user_id=?").bind(target).first<{privacy:string;status:string}>();
 if(!profile||profile.status!=="active")return json({error:"Account not found."},404);
 const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewer.id,target,target,viewer.id).first();
 if(blocked)return json({error:"This connection is unavailable."},404);
 const policy=await env.DB.prepare("SELECT json_extract(settings_json,'$.whoCanFollowMe') AS policy FROM user_settings WHERE user_id=? AND section='privacy'").bind(target).first<{policy:string|null}>();
 if(profile.privacy!=="public"){
  const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(viewer.id,target,target,viewer.id).first();
  if(!friend)return json({error:"Only friends can follow this private profile."},403);
 }
 if(policy?.policy==="friends_only"){
  const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(viewer.id,target,target,viewer.id).first();
  if(!friend)return json({error:"This person only allows friends to follow them."},403);
 }
 const existing=await env.DB.prepare("SELECT 1 AS ok FROM follows WHERE follower_id=? AND followed_user_id=?").bind(viewer.id,target).first();
 if(existing)return json({ok:true,following:true,alreadyFollowing:true});
 const noticeSetting=await env.DB.prepare("SELECT json_extract(settings_json,'$.follows') AS enabled FROM user_settings WHERE user_id=? AND section='notifications'").bind(target).first<{enabled:number|null}>();
 const statements=[env.DB.prepare("INSERT OR IGNORE INTO follows(follower_id,followed_user_id) VALUES(?,?)").bind(viewer.id,target)];
 if(noticeSetting?.enabled!==0)statements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'follow','user',?,'{}')").bind(crypto.randomUUID(),target,viewer.id,viewer.id));
 await env.DB.batch(statements);
 return json({ok:true,following:true},201);
};

export const onRequestDelete=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Sign in to manage follows."},401);
 let body:{userId?:string};try{body=await request.json();}catch{return json({error:"Choose a person to unfollow."},400);}
 const target=(body.userId||"").trim();if(!target||target===viewer.id)return json({error:"Choose another account."},400);
 await env.DB.prepare("DELETE FROM follows WHERE follower_id=? AND followed_user_id=?").bind(viewer.id,target).run();
 return json({ok:true,following:false});
};

export const onRequestPatch=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Sign in to manage follows."},401);
 let body:{userId?:string;action?:string};try{body=await request.json();}catch{return json({error:"Invalid follow setting."},400);}
 const target=(body.userId||"").trim();if(!target||target===viewer.id||!["mute","unmute"].includes(body.action||""))return json({error:"Choose a valid follow setting."},400);
 const result=await env.DB.prepare("UPDATE follows SET muted_at=? WHERE follower_id=? AND followed_user_id=?").bind(body.action==="mute"?new Date().toISOString():null,viewer.id,target).run();
 return json({ok:true,muted:body.action==="mute",changed:result});
};
