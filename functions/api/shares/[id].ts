import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
import { shareCount } from "../_shared/post-sharing";
interface Context extends PagesContext { params:{id:string}; }
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to remove this share."},401);
 const share=await env.DB.prepare("SELECT id,original_post_id,type,target_id FROM shares WHERE id=? AND user_id=? AND deleted_at IS NULL").bind(params.id,user.id).first<{id:string;original_post_id:string;type:string;target_id:string|null}>();
 if(!share)return json({error:"Share not found."},404);
 const statements=[env.DB.prepare("UPDATE shares SET deleted_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=? AND deleted_at IS NULL").bind(share.id,user.id),
  env.DB.prepare("DELETE FROM notifications WHERE type='post_shared' AND json_extract(payload_json,'$.shareId')=?").bind(share.id)];
 if(share.type==="feed"||share.type==="group")statements.push(env.DB.prepare("UPDATE posts SET status='removed',updated_at=CURRENT_TIMESTAMP WHERE id=? AND author_id=? AND share_id=?").bind(share.target_id,user.id,share.id));
 if(share.type==="story")statements.push(env.DB.prepare("UPDATE stories SET status='removed' WHERE id=? AND author_id=? AND share_id=?").bind(share.target_id,user.id,share.id));
 if(share.type==="message"){statements.push(env.DB.prepare("UPDATE messages SET deleted_at=CURRENT_TIMESTAMP WHERE id=? AND sender_id=? AND share_id=?").bind(share.id,user.id,share.id));statements.push(env.DB.prepare("DELETE FROM notifications WHERE type='new_message' AND json_extract(payload_json,'$.messageId')=?").bind(share.id));}
 await env.DB.batch(statements);
 const count=await shareCount(env,share.original_post_id,user.id);
 return json({ok:true,shareCount:count});
};
