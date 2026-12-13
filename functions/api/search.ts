import { getAuthUser, json, rateLimit, type PagesContext } from "./_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to search Circlo."},401);
 if(!(await rateLimit(request,env,"people_search",90)))return json({error:"Search limit reached. Try again shortly."},429);
 const url=new URL(request.url);const q=(url.searchParams.get("q")||"").trim().replace(/[\\%_]/g,"");
 if(q.length<2||q.length>50)return json({users:[]});
 const pattern=`%${q}%`;
 const rows=await env.DB.prepare(`SELECT u.id,p.username,p.display_name,p.bio,p.avatar_key,p.cover_key,p.account_type,CASE WHEN p.verification_badge='paid' AND p.verification_expires_at IS NOT NULL AND p.verification_expires_at<CURRENT_TIMESTAMP THEN 'none' ELSE p.verification_badge END AS verification_badge,p.verification_badge_color
 FROM users u JOIN profiles p ON p.user_id=u.id
 WHERE u.status='active' AND u.id<>? AND (p.username LIKE ? COLLATE NOCASE OR p.display_name LIKE ? COLLATE NOCASE)
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
 ORDER BY CASE WHEN p.username=? COLLATE NOCASE THEN 0 ELSE 1 END,p.display_name LIMIT 25`).bind(user.id,pattern,pattern,user.id,user.id,q).all();
 return json({users:rows.results||[]});
};
