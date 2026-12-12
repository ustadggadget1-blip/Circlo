import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to browse groups."},401);
 const url=new URL(request.url);const q=(url.searchParams.get("q")||"").trim().replace(/[\\%_]/g,"").slice(0,60);const pattern=q?"%"+q+"%":"%";
 const rows=await env.DB.prepare("SELECT g.id,g.name,g.slug,g.description,g.privacy,g.avatar_key,g.cover_key,g.topic,g.location_label,g.tags_json,g.rules_json,g.created_at,gm.status AS membership_status,gm.role AS membership_role,(SELECT COUNT(*) FROM group_members x WHERE x.group_id=g.id AND x.status='active' AND NOT EXISTS(SELECT 1 FROM blocks xb WHERE (xb.blocker_id=? AND xb.blocked_id=x.user_id) OR (xb.blocker_id=x.user_id AND xb.blocked_id=?))) AS member_count FROM groups g LEFT JOIN group_members gm ON gm.group_id=g.id AND gm.user_id=? WHERE g.status='active' AND (g.privacy='public' OR gm.status='active' OR g.owner_id=?) AND (g.name LIKE ? COLLATE NOCASE OR g.description LIKE ? COLLATE NOCASE OR COALESCE(g.topic,'') LIKE ? COLLATE NOCASE) ORDER BY CASE WHEN gm.status='active' THEN 0 ELSE 1 END,g.created_at DESC LIMIT 50").bind(user.id,user.id,user.id,user.id,pattern,pattern,pattern).all();
 return json({groups:rows.results||[]});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to create a group."},401);
 if(!(await rateLimit(request,env,"create_group",5)))return json({error:"Group creation limit reached. Try again later."},429);
 let body:{name?:string;description?:string;privacy?:string;topic?:string;location?:string;tags?:unknown;rules?:unknown;inviteUserIds?:unknown};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const name=(body.name||"").trim(),description=(body.description||"").trim(),privacy=body.privacy||"public",topic=(body.topic||"").trim(),location=(body.location||"").trim();
 if(name.length<3||name.length>80)return json({error:"Group name must be 3–80 characters."},400);
 if(description.length>1000)return json({error:"Description is too long."},400);
 if(!["public","private"].includes(privacy))return json({error:"Choose public or private privacy."},400);
 if(topic.length>60)return json({error:"Topic must be 60 characters or fewer."},400);
 if(location.length>100)return json({error:"Location must be 100 characters or fewer."},400);
 const tags=Array.isArray(body.tags)?body.tags.map(x=>String(x).trim()).filter(Boolean):[];
 const rules=Array.isArray(body.rules)?body.rules.map(x=>String(x).trim()).filter(Boolean):[];
 if(tags.length>10||tags.some(x=>x.length>30))return json({error:"Add up to 10 tags, each 30 characters or fewer."},400);
 if(rules.length>10||rules.some(x=>x.length>300))return json({error:"Add up to 10 rules, each 300 characters or fewer."},400);
 const inviteUserIds=Array.isArray(body.inviteUserIds)?[...new Set(body.inviteUserIds.map(x=>String(x).trim()).filter(x=>x&&x!==user.id))].slice(0,30):[];
 const duplicate=await env.DB.prepare("SELECT id FROM groups WHERE owner_id=? AND name=? COLLATE NOCASE AND created_at>=datetime('now','-10 minutes') LIMIT 1").bind(user.id,name).first<{id:string}>();if(duplicate)return json({error:"You recently created a group with this name. Please wait or choose another name."},409);
 const slug=name.toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)+"-"+crypto.randomUUID().slice(0,6),id=crypto.randomUUID();
 try{
  const eligibleInviteIds:string[]=[];
  for(const inviteeId of inviteUserIds){
   const [friendship,blocked,member]=await Promise.all([
    env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(user.id,inviteeId,inviteeId,user.id).first(),
    env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,inviteeId,inviteeId,user.id).first(),
    env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(id,inviteeId).first()
   ]);
   if(friendship&&!blocked&&!member)eligibleInviteIds.push(inviteeId);
  }
  const statements=[
   env.DB.prepare("INSERT INTO groups(id,owner_id,name,slug,description,privacy,topic,location_label,tags_json,rules_json) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(id,user.id,name,slug,description,privacy,topic||null,location||null,JSON.stringify(tags),JSON.stringify(rules)),
   env.DB.prepare("INSERT INTO group_members(group_id,user_id,role,status) VALUES(?,?,'admin','active')").bind(id,user.id),
   ...eligibleInviteIds.flatMap(inviteeId=>{const inviteId=crypto.randomUUID();return [env.DB.prepare("INSERT INTO group_invites(id,group_id,inviter_id,invitee_id) VALUES(?,?,?,?)").bind(inviteId,id,user.id,inviteeId),env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'group_invite','group',?,?)").bind(crypto.randomUUID(),inviteeId,user.id,id,JSON.stringify({inviteId}))];})
  ];
  await env.DB.batch(statements);
  return json({ok:true,inviteCount:eligibleInviteIds.length,group:{id,name,slug,description,privacy,topic:topic||null,location_label:location||null,tags_json:JSON.stringify(tags),rules_json:JSON.stringify(rules),membership_status:"active",membership_role:"admin",member_count:1}},201);
 }catch{return json({error:"Group could not be created. Please try again."},500);}
};
