import { getAuthUser, getCookieToken, json, sameOrigin, sha256, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view your sessions."},401);
 const token=getCookieToken(request);const tokenHash=token?await sha256(token):"";
 const rows=await env.DB.prepare("SELECT id,created_at,last_seen_at,expires_at,revoked_at,token_hash FROM sessions WHERE user_id=? AND revoked_at IS NULL AND expires_at>CURRENT_TIMESTAMP ORDER BY last_seen_at DESC,created_at DESC").bind(user.id).all<{id:string;created_at:string;last_seen_at:string|null;expires_at:string;revoked_at:string|null;token_hash:string}>();
 return json({sessions:(rows.results||[]).map(row=>({id:row.id,created_at:row.created_at,last_seen_at:row.last_seen_at,expires_at:row.expires_at,current:row.token_hash===tokenHash}))});
};
export const onRequestDelete=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage sessions."},401);
 let body:{sessionId?:string;allOther?:boolean};try{body=await request.json();}catch{return json({error:"Choose a session to sign out."},400);}
 const token=getCookieToken(request);const tokenHash=token?await sha256(token):"";
 if(body.allOther===true){await env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND token_hash<>? AND revoked_at IS NULL").bind(user.id,tokenHash).run();return json({ok:true});}
 if(!body.sessionId||typeof body.sessionId!=="string")return json({error:"Choose a valid session."},400);
 const row=await env.DB.prepare("SELECT token_hash FROM sessions WHERE id=? AND user_id=? AND revoked_at IS NULL").bind(body.sessionId,user.id).first<{token_hash:string}>();
 if(!row)return json({error:"Session not found."},404);
 if(row.token_hash===tokenHash)return json({error:"You cannot sign out the session you are currently using here."},400);
 await env.DB.prepare("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?").bind(body.sessionId,user.id).run();
 return json({ok:true});
};
