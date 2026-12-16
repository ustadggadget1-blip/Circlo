import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const viewer=await getAuthUser(request,env);if(!viewer)return json({error:"Sign in to view stories."},401);
 const expired=await env.DB.prepare("SELECT media_key FROM stories WHERE expires_at<=CURRENT_TIMESTAMP AND media_key IS NOT NULL").all<{media_key:string}>();
 await Promise.all((expired.results||[]).map(row=>env.MEDIA.delete(row.media_key).catch(()=>{})));
 await env.DB.prepare("DELETE FROM stories WHERE expires_at<=CURRENT_TIMESTAMP").run();
 const rows=await env.DB.prepare(`SELECT s.id,s.author_id,s.story_type,s.body,s.caption,s.background_color,s.audience,s.media_key,s.mime_type,s.created_at,s.expires_at,s.shared_post_id,
 p.username,p.display_name,p.avatar_key,
 op.id AS shared_loaded_id,op.author_id AS shared_author_id,op.body AS shared_body,op.created_at AS shared_created_at,opr.username AS shared_username,opr.display_name AS shared_display_name,opr.avatar_key AS shared_avatar_key,
 (SELECT json_group_array(json_object('key',pm.object_key,'type',pm.media_type,'mimeType',pm.mime_type)) FROM post_media pm WHERE pm.post_id=op.id) AS shared_media_json,
 CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN author.verified=1 AND (author.verified_until IS NULL OR datetime(author.verified_until)>CURRENT_TIMESTAMP) THEN author.verified_until ELSE NULL END AS verifiedUntil,
 (SELECT COUNT(*) FROM story_views sv JOIN users vu ON vu.id=sv.viewer_id AND vu.status='active' AND vu.deactivated_at IS NULL
  WHERE sv.story_id=s.id AND NOT EXISTS(SELECT 1 FROM blocks vb WHERE (vb.blocker_id=s.author_id AND vb.blocked_id=sv.viewer_id) OR (vb.blocker_id=sv.viewer_id AND vb.blocked_id=s.author_id))) AS view_count,
 EXISTS(SELECT 1 FROM story_views sv WHERE sv.story_id=s.id AND sv.viewer_id=?) AS viewer_seen
 FROM stories s JOIN profiles p ON p.user_id=s.author_id JOIN users author ON author.id=s.author_id
 LEFT JOIN posts op ON op.id=COALESCE((SELECT root.original_post_id FROM shares root WHERE root.id=s.share_id),s.shared_post_id) AND op.status='published' LEFT JOIN profiles opr ON opr.user_id=op.author_id
 WHERE s.status='published' AND s.expires_at>CURRENT_TIMESTAMP
 AND (s.author_id=? OR s.audience='public' OR (s.audience='friends' AND EXISTS(
  SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=s.author_id AND f.addressee_id=?) OR (f.addressee_id=s.author_id AND f.requester_id=?))
 )))
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=s.author_id) OR (b.blocker_id=s.author_id AND b.blocked_id=?))
 ORDER BY s.created_at DESC LIMIT 200`).bind(viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id).all();
 const stories=(rows.results||[]).map((row:any)=>{let sharedMedia:any[]=[];try{sharedMedia=JSON.parse(row.shared_media_json||"[]");}catch{}return {...row,shared_unavailable:!!row.shared_post_id&&!row.shared_loaded_id,shared_post:row.shared_loaded_id?{id:row.shared_loaded_id,author_id:row.shared_author_id,body:row.shared_body,created_at:row.shared_created_at,username:row.shared_username,display_name:row.shared_display_name,avatar_key:row.shared_avatar_key,media:sharedMedia}:null};});
 return json({stories});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to create a story."},401);
 if(!(await rateLimit(request,env,"story_create",10)))return json({error:"You are creating stories too quickly."},429);
 let payload:{storyType?:string;body?:string;caption?:string;backgroundColor?:string;audience?:string};
 try{payload=await request.json();}catch{return json({error:"Invalid story details."},400);}
 const storyType=payload.storyType||"text";
 const body=(payload.body||"").trim();
 const caption=(payload.caption||"").trim();
 const backgroundColor=["navy","teal","light","rose"].includes(payload.backgroundColor||"")?payload.backgroundColor!:"navy";
 const audience=payload.audience==="public"?"public":"friends";
 if(!["text","image","video"].includes(storyType))return json({error:"Choose a text, photo or video story."},400);
 if(body.length>700||caption.length>2000)return json({error:"Story text or caption is too long."},400);
 if(storyType==="text"&&!body)return json({error:"Write something before sharing your text story."},400);
 const id=crypto.randomUUID();
 const status=storyType==="text"?"published":"draft";
 await env.DB.prepare("INSERT INTO stories(id,author_id,story_type,body,caption,background_color,audience,status,expires_at) VALUES(?,?,?,?,?,?,?,?,datetime('now','+24 hours'))")
  .bind(id,user.id,storyType,body,caption,backgroundColor,audience,status).run();
 return json({story:{id,story_type:storyType,body,caption,background_color:backgroundColor,audience,status,expires_at:new Date(Date.now()+86400000).toISOString()}},201);
};
