import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";
import { moderateUserText, saveModerationEvent } from "./_shared/moderation";
export const onRequestPatch=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to edit your profile."},401);
 if(!(await rateLimit(request,env,"profile_update",20)))return json({error:"You are updating your profile too quickly."},429);
 let payload:{displayName?:string;bio?:string};try{payload=await request.json();}catch{return json({error:"Invalid profile details."},400);}
 const displayName=(payload.displayName||"").trim();const bio=(payload.bio||"").trim();
 if(displayName.length<1||displayName.length>60)return json({error:"Your name must be 1–60 characters."},400);
 if(bio.length>160)return json({error:"Your bio must be 160 characters or fewer."},400);
 const decision=await moderateUserText(env,bio);
 const publish=decision.status==="allowed"||decision.status==="disabled";
 if(!publish)return json({error:"Your bio needs review before it can be saved."},422);
 await env.DB.prepare("UPDATE profiles SET display_name=?,bio=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(displayName,bio,user.id).run();
 await saveModerationEvent(env,{targetType:"profile_bio",targetId:user.id,authorId:user.id,text:bio,decision});
 return json({profile:{id:user.id,username:user.username,display_name:displayName,bio,verified:!!user.verified,verifiedUntil:user.verifiedUntil,verifiedSource:user.verifiedSource}});
};
