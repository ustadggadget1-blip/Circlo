import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to delete this story."},401);
 const story=await env.DB.prepare("SELECT id,media_key,share_id FROM stories WHERE id=? AND author_id=?").bind(params.id,user.id).first<{id:string;media_key:string|null;share_id:string|null}>();
 if(!story)return json({error:"Story not found."},404);
 if(story.media_key)await env.MEDIA.delete(story.media_key).catch(()=>{});
 if(story.share_id)await env.DB.prepare("UPDATE shares SET deleted_at=COALESCE(deleted_at,CURRENT_TIMESTAMP) WHERE id=?").bind(story.share_id).run();
 await env.DB.prepare("DELETE FROM stories WHERE id=? AND author_id=?").bind(params.id,user.id).run();
 return json({ok:true});
};
