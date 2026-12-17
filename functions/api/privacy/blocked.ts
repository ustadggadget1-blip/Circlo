import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view blocked people."},401);
 const rows=await env.DB.prepare("SELECT b.blocked_id AS user_id,p.username,p.display_name,p.avatar_key,b.created_at FROM blocks b JOIN profiles p ON p.user_id=b.blocked_id WHERE b.blocker_id=? ORDER BY b.created_at DESC").bind(user.id).all();
 return json({blocked:rows.results||[]});
};
export const onRequestDelete=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage blocked people."},401);
 let body:{userId?:string};try{body=await request.json();}catch{return json({error:"Choose a person to unblock."},400);}
 if(!body.userId||typeof body.userId!=="string"||body.userId.length>100)return json({error:"Choose a valid person."},400);
 await env.DB.prepare("DELETE FROM blocks WHERE blocker_id=? AND blocked_id=?").bind(user.id,body.userId).run();
 return json({ok:true});
};

export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to block people."},401);
 let body:{userId?:string};try{body=await request.json();}catch{return json({error:"Choose a person to block."},400);}
 const target=(body.userId||"").trim();if(!target||target===user.id||target.length>100)return json({error:"Choose another account."},400);
 const exists=await env.DB.prepare("SELECT id FROM users WHERE id=? AND status='active'").bind(target).first();
 if(!exists)return json({error:"Account not found."},404);
 await env.DB.batch([
  env.DB.prepare("INSERT OR IGNORE INTO blocks(blocker_id,blocked_id) VALUES(?,?)").bind(user.id,target),
  env.DB.prepare("DELETE FROM follows WHERE (follower_id=? AND followed_user_id=?) OR (follower_id=? AND followed_user_id=?)").bind(user.id,target,target,user.id),
  env.DB.prepare("DELETE FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)").bind(user.id,target,target,user.id)
 ]);
 return json({ok:true,blocked:true});
};
