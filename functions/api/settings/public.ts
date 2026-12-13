import { json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({env}:PagesContext):Promise<Response>=>{
 const [emailRow,announcementRow]=await Promise.all([
  env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='support_email'").first<{setting_value:string}>(),
  env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='announcement'").first<{setting_value:string}>()
 ]);
 let announcement=null;try{const parsed=announcementRow?JSON.parse(announcementRow.setting_value):null;if(parsed&&parsed.active===true&&typeof parsed.title==="string"&&typeof parsed.message==="string")announcement={title:parsed.title,message:parsed.message,url:typeof parsed.url==="string"?parsed.url:null};}catch{}
 return json({email:emailRow?.setting_value||"",announcement});
};