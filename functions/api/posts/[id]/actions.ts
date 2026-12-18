import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }

export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage post options."},401);
 const post=await env.DB.prepare("SELECT author_id,pinned_at,status,comments_enabled FROM posts WHERE id=?").bind(params.id).first<{author_id:string;pinned_at:string|null;status:string;comments_enabled:number}>();
 if(!post||post.status!=="published")return json({error:"Post not found."},404);
 const [saved,prefs,snoozed,following]=await Promise.all([
  env.DB.prepare("SELECT 1 AS ok FROM saved_posts WHERE user_id=? AND post_id=?").bind(user.id,params.id).first(),
  env.DB.prepare("SELECT notifications_enabled,hidden_at FROM post_user_preferences WHERE user_id=? AND post_id=?").bind(user.id,params.id).first<{notifications_enabled:number;hidden_at:string|null}>(),
  env.DB.prepare("SELECT 1 AS ok FROM snoozed_users WHERE user_id=? AND author_id=? AND snoozed_until>CURRENT_TIMESTAMP").bind(user.id,post.author_id).first(),
  env.DB.prepare("SELECT 1 AS ok FROM follows WHERE follower_id=? AND followed_user_id=?").bind(user.id,post.author_id).first()
 ]);
 return json({isOwner:post.author_id===user.id,isSaved:!!saved,notificationsEnabled:!!prefs?.notifications_enabled,isHidden:!!prefs?.hidden_at,isSnoozed:!!snoozed,isFollowing:!!following,isPinned:post.author_id===user.id&&!!post.pinned_at,commentsEnabled:!!post.comments_enabled});
};

export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage this post."},401);
 let body:{action?:string;visibility?:string;snoozeDays?:number};try{body=await request.json();}catch{return json({error:"Invalid request."},400);}
 const action=String(body.action||"");
 const post=await env.DB.prepare("SELECT id,author_id,status FROM posts WHERE id=?").bind(params.id).first<{id:string;author_id:string;status:string}>();
 if(!post||post.status!=="published")return json({error:"Post not found."},404);
 const owner=post.author_id===user.id;
 const ownerActions=["pin","unpin","audience","comments_on","comments_off"];
 if(ownerActions.includes(action)&&!owner)return json({error:"Only the post owner can change this post."},403);
 if(action==="save"){
  await env.DB.prepare("INSERT OR IGNORE INTO saved_posts(user_id,post_id) VALUES(?,?)").bind(user.id,params.id).run();return json({ok:true,isSaved:true});
 }
 if(action==="unsave"){
  await env.DB.prepare("DELETE FROM saved_posts WHERE user_id=? AND post_id=?").bind(user.id,params.id).run();return json({ok:true,isSaved:false});
 }
 if(action==="notifications_on"||action==="notifications_off"){
  const enabled=action==="notifications_on"?1:0;
  await env.DB.prepare("INSERT INTO post_user_preferences(user_id,post_id,notifications_enabled) VALUES(?,?,?) ON CONFLICT(user_id,post_id) DO UPDATE SET notifications_enabled=excluded.notifications_enabled").bind(user.id,params.id,enabled).run();return json({ok:true,notificationsEnabled:!!enabled});
 }
 if(action==="hide"||action==="unhide"){
  const hidden=action==="hide";
  await env.DB.prepare("INSERT INTO post_user_preferences(user_id,post_id,hidden_at) VALUES(?,?,?) ON CONFLICT(user_id,post_id) DO UPDATE SET hidden_at=excluded.hidden_at").bind(user.id,params.id,hidden?new Date().toISOString():null).run();return json({ok:true,hidden});
 }
 if(action==="snooze"||action==="unsnooze"){
  if(owner)return json({error:"You cannot snooze your own account."},400);
  if(action==="snooze"){
   const days=Math.min(30,Math.max(1,Number(body.snoozeDays)||30));
   const until=new Date(Date.now()+days*86400000).toISOString();
   await env.DB.prepare("INSERT INTO snoozed_users(user_id,author_id,snoozed_until) VALUES(?,?,?) ON CONFLICT(user_id,author_id) DO UPDATE SET snoozed_until=excluded.snoozed_until,created_at=CURRENT_TIMESTAMP").bind(user.id,post.author_id,until).run();
   return json({ok:true,snoozedUntil:until});
  }
  await env.DB.prepare("DELETE FROM snoozed_users WHERE user_id=? AND author_id=?").bind(user.id,post.author_id).run();return json({ok:true,snoozed:false});
 }
 if(action==="pin"||action==="unpin"){
  await env.DB.prepare("UPDATE posts SET pinned_at=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND author_id=? AND status='published'").bind(action==="pin"?new Date().toISOString():null,params.id,user.id).run();return json({ok:true,pinned:action==="pin"});
 }
 if(action==="audience"){
  if(!["public","friends","private"].includes(body.visibility||""))return json({error:"Choose a valid audience."},400);
  await env.DB.prepare("UPDATE posts SET visibility=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND author_id=? AND status='published'").bind(body.visibility,params.id,user.id).run();return json({ok:true,visibility:body.visibility});
 }
 if(action==="comments_on"||action==="comments_off"){
  const enabled=action==="comments_on"?1:0;
  await env.DB.prepare("UPDATE posts SET comments_enabled=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND author_id=? AND status='published'").bind(enabled,params.id,user.id).run();return json({ok:true,commentsEnabled:!!enabled});
 }
 return json({error:"Unsupported post action."},400);
};
