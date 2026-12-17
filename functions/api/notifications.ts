import { getAuthUser, json, sameOrigin, type PagesContext } from "./_shared/auth";

const visibleNotification = `CASE
 WHEN n.type LIKE 'friend_%' THEN COALESCE((SELECT json_extract(us.settings_json,'$.friendRequests') FROM user_settings us WHERE us.user_id=n.user_id AND us.section='notifications'),1)=1
 WHEN n.type='new_message' THEN COALESCE((SELECT json_extract(us.settings_json,'$.messages') FROM user_settings us WHERE us.user_id=n.user_id AND us.section='notifications'),1)=1
 WHEN n.type LIKE '%reaction%' THEN COALESCE((SELECT json_extract(us.settings_json,'$.reactions') FROM user_settings us WHERE us.user_id=n.user_id AND us.section='notifications'),1)=1
 WHEN n.type LIKE '%comment%' THEN COALESCE((SELECT json_extract(us.settings_json,'$.comments') FROM user_settings us WHERE us.user_id=n.user_id AND us.section='notifications'),1)=1
 WHEN n.type LIKE 'group_%' THEN COALESCE((SELECT json_extract(us.settings_json,'$.groups') FROM user_settings us WHERE us.user_id=n.user_id AND us.section='notifications'),1)=1
 WHEN n.type LIKE 'marketplace_%' THEN COALESCE((SELECT json_extract(us.settings_json,'$.marketplace') FROM user_settings us WHERE us.user_id=n.user_id AND us.section='notifications'),1)=1
 ELSE 1 END=1`;

export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view notifications."},401);
 const url=new URL(request.url);const limit=Math.min(50,Math.max(1,Number(url.searchParams.get("limit"))||30));
 const rows=await env.DB.prepare(`SELECT n.id,n.type,n.actor_id,n.entity_type,n.entity_id,n.payload_json,n.read_at,n.created_at,
  p.username AS actor_username,p.display_name AS actor_display_name,p.avatar_key AS actor_avatar,
  CASE WHEN actor.verified=1 AND (actor.verified_until IS NULL OR datetime(actor.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS actor_verified,
  CASE WHEN actor.verified=1 AND (actor.verified_until IS NULL OR datetime(actor.verified_until)>CURRENT_TIMESTAMP) THEN actor.verified_until ELSE NULL END AS actor_verified_until,
  CASE WHEN actor.verified=1 AND (actor.verified_until IS NULL OR datetime(actor.verified_until)>CURRENT_TIMESTAMP) THEN actor.verified_until ELSE NULL END AS actorVerifiedUntil
  FROM notifications n LEFT JOIN profiles p ON p.user_id=n.actor_id LEFT JOIN users actor ON actor.id=n.actor_id
  WHERE n.user_id=?
  AND (n.actor_id IS NULL OR NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=n.actor_id) OR (b.blocker_id=n.actor_id AND b.blocked_id=?)))
  AND ${visibleNotification}
  ORDER BY n.created_at DESC,n.id DESC LIMIT ?`).bind(user.id,user.id,user.id,limit).all();
 const unread=await env.DB.prepare(`SELECT COUNT(*) AS total FROM notifications n WHERE n.user_id=? AND n.read_at IS NULL
  AND (n.actor_id IS NULL OR NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=n.actor_id) OR (b.blocker_id=n.actor_id AND b.blocked_id=?)))
  AND ${visibleNotification}`).bind(user.id,user.id,user.id).first<{total:number}>();
 const notifications:any[]=[],grouped=new Map<string,any>();
 for(const row of rows.results||[]){
  if(row.type==="follow"){
   const existing=grouped.get("follow");
   if(existing&&Date.now()-new Date(existing.created_at.replace(" ","T")+"Z").getTime()<86400000){
    const actors=new Set<string>(existing.grouped_actor_ids||[existing.actor_id]);actors.add(row.actor_id);
    existing.grouped_actor_ids=[...actors];
    existing.grouped_actor_names=[...(existing.grouped_actor_names||[existing.actor_display_name||existing.actor_username||"Someone"]),row.actor_display_name||row.actor_username||"Someone"];
    existing.grouped_count=actors.size;continue;
   }
   const item={...row,grouped_count:1,grouped_actor_ids:[row.actor_id],grouped_actor_names:[row.actor_display_name||row.actor_username||"Someone"]};
   notifications.push(item);grouped.set("follow",item);
  }else if(row.type==="post_shared"){
   let payload:any={};try{payload=JSON.parse(row.payload_json||"{}");}catch{}
   const rootId=String(payload.originalPostId||row.entity_id||"");
   const existing=grouped.get(rootId);
   if(rootId&&existing&&Date.now()-new Date(existing.created_at.replace(" ","T")+"Z").getTime()<86400000){
    const actors=new Set<string>(existing.grouped_actor_ids||[existing.actor_id]);actors.add(row.actor_id);existing.grouped_actor_ids=[...actors];existing.grouped_count=actors.size;continue;
   }
   const item={...row,grouped_count:1,grouped_actor_ids:[row.actor_id]};notifications.push(item);if(rootId)grouped.set(rootId,item);
  }else notifications.push(row);
 }
 return json({notifications,unreadCount:unread?.total||0});
};
export const onRequestPatch=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update notifications."},401);
 const result=await env.DB.prepare(`UPDATE notifications AS n SET read_at=CURRENT_TIMESTAMP WHERE n.user_id=? AND n.read_at IS NULL AND (n.actor_id IS NULL OR NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=n.actor_id) OR (b.blocker_id=n.actor_id AND b.blocked_id=?))) AND ${visibleNotification}`).bind(user.id,user.id,user.id).run();
 return json({ok:true,markedRead:true,result});
};
