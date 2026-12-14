import { getAuthUser, json, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{username:string};}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Sign in to view friends."},401);
 const profile=await env.DB.prepare("SELECT user_id,privacy FROM profiles WHERE username=? COLLATE NOCASE").bind(params.username).first<{user_id:string;privacy:string}>();
 if(!profile)return json({error:"Profile not found."},404);
 if(profile.user_id!==viewer.id){
  const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewer.id,profile.user_id,profile.user_id,viewer.id).first();
  if(blocked)return json({error:"Profile not found."},404);
  const setting=await env.DB.prepare("SELECT json_extract(settings_json,'$.showFriendsList') AS visible FROM user_settings WHERE user_id=? AND section='privacy'").bind(profile.user_id).first<{visible:number|null}>();
  if(setting?.visible===0)return json({visible:false,friends:[]});
  if(profile.privacy==="private")return json({visible:false,friends:[]});
  if(profile.privacy==="friends"){
   const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(profile.user_id,viewer.id,viewer.id,profile.user_id).first();
   if(!friend)return json({visible:false,friends:[]});
  }
 }
 const rows=await env.DB.prepare(`SELECT u.id AS user_id,p.username,p.display_name,p.avatar_key,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN u.verified_until ELSE NULL END AS verifiedUntil
 FROM friendships f JOIN users u ON u.id=CASE WHEN f.requester_id=? THEN f.addressee_id ELSE f.requester_id END
 JOIN profiles p ON p.user_id=u.id WHERE (f.requester_id=? OR f.addressee_id=?) AND f.status='accepted'
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
 ORDER BY p.display_name LIMIT 100`).bind(profile.user_id,profile.user_id,profile.user_id,viewer.id,viewer.id).all();
 return json({visible:true,friends:rows.results||[]});
};
