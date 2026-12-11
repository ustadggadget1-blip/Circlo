import { json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({env}:PagesContext):Promise<Response>=>{
 const row=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='support_email'").first<{setting_value:string}>();
 return json({email:row?.setting_value||"adminsecurebank73@gmail.com"});
};
