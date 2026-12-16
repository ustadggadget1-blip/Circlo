import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update sharing settings."},401);
 let body:{sharingEnabled?:boolean};try{body=await request.json();}catch{return json({error:"Invalid settings."},400);}
 if(typeof body.sharingEnabled!=="boolean")return json({error:"Choose whether sharing is enabled."},400);
 const post=await env.DB.prepare("SELECT id FROM posts WHERE id=? AND author_id=? AND status='published'").bind(params.id,user.id).first();
 if(!post)return json({error:"Only the post owner can change this setting."},403);
 await env.DB.prepare("UPDATE posts SET sharing_enabled=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND author_id=? AND status='published'").bind(body.sharingEnabled?1:0,params.id,user.id).run();
 return json({ok:true,sharingEnabled:body.sharingEnabled});
};
