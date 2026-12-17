import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage friend requests."},401);
 let body:{action?:string};try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!["accept","decline","cancel"].includes(body.action||""))return json({error:"Choose accept, decline or cancel."},400);
 const row=await env.DB.prepare("SELECT id,requester_id,addressee_id,status FROM friendships WHERE id=?").bind(params.id).first<{id:string;requester_id:string;addressee_id:string;status:string}>();
 if(!row||row.status!=="pending")return json({error:"Friend request not found."},404);
 const recipient=row.addressee_id===user.id,sender=row.requester_id===user.id;
 if((body.action==="cancel"&&!sender)||(body.action!=="cancel"&&!recipient))return json({error:"You cannot change this request."},403);
 const status=body.action==="accept"?"accepted":body.action==="decline"?"declined":"cancelled";
 const statements=[env.DB.prepare("UPDATE friendships SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(status,row.id)];
  if(status==="accepted"){
   statements.push(env.DB.prepare("INSERT OR IGNORE INTO follows(follower_id,followed_user_id) VALUES(?,?)").bind(row.requester_id,row.addressee_id));
   statements.push(env.DB.prepare("INSERT OR IGNORE INTO follows(follower_id,followed_user_id) VALUES(?,?)").bind(row.addressee_id,row.requester_id));
  }
 if(status==="accepted")statements.push(env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) VALUES(?,?,?,'friend_accepted','friendship',?,'{}')").bind(crypto.randomUUID(),row.requester_id,user.id,row.id));
 await env.DB.batch(statements);
 return json({ok:true,status});
};
