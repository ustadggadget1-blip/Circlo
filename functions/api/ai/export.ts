import { getAuthUser, json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);
 const conversations=(await env.DB.prepare("SELECT id,title,createdAt,updatedAt FROM ai_conversations WHERE userId=? AND deletedAt IS NULL ORDER BY createdAt").bind(user.id).all<any>()).results||[];
 const messages=(await env.DB.prepare("SELECT conversationId,role,text,attachments,status,createdAt FROM ai_messages WHERE userId=? AND deletedAt IS NULL ORDER BY createdAt").bind(user.id).all<any>()).results||[];
 return json({exportedAt:new Date().toISOString(),conversations,messages});
};
