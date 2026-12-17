import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";
type Section="privacy"|"notifications"|"messages"|"location";
const defaults={
 privacy:{profileVisibility:"public",defaultPostAudience:"friends",friendRequests:"everyone",whoCanFollowMe:"everyone",showFriendsList:true,discoverable:true,reviewTags:false},
 notifications:{pushEnabled:true,emailEnabled:true,reactions:true,comments:true,friendRequests:true,messages:true,groups:true,marketplace:true,quietHoursEnabled:false,quietHoursStart:"22:00",quietHoursEnd:"07:00"},
 messages:{readReceipts:true,typingIndicator:true,showActive:true,whoCanMessage:"friends"},
 location:{locationServices:false,recommendations:true}
};
const enumValues:Record<string,string[]>={profileVisibility:["public","friends","private"],defaultPostAudience:["public","friends","private"],friendRequests:["everyone","friends_of_friends","nobody"],whoCanFollowMe:["everyone","friends_only"],whoCanMessage:["everyone","friends","nobody"]};
const booleanKeys:Record<Section,string[]>={privacy:["showFriendsList","discoverable","reviewTags"],notifications:["pushEnabled","emailEnabled","reactions","comments","friendRequests","messages","groups","marketplace","quietHoursEnabled"],messages:["readReceipts","typingIndicator","showActive"],location:["locationServices","recommendations"]};
const allowedKeys:Record<Section,string[]>={privacy:["profileVisibility","defaultPostAudience","friendRequests","whoCanFollowMe","showFriendsList","discoverable","reviewTags"],notifications:["pushEnabled","emailEnabled","reactions","comments","friendRequests","messages","groups","marketplace","quietHoursEnabled","quietHoursStart","quietHoursEnd"],messages:["readReceipts","typingIndicator","showActive","whoCanMessage"],location:["locationServices","recommendations"]};
function parseSettings(raw:string|null|undefined):Record<string,unknown>{try{const value=raw?JSON.parse(raw):{};return value&&typeof value==="object"&&!Array.isArray(value)?value:{}}catch{return {}}}
function validTime(value:unknown):boolean{return typeof value==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);}
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to manage settings."},401);
 const [profile,rows]=await Promise.all([
  env.DB.prepare("SELECT privacy FROM profiles WHERE user_id=?").bind(user.id).first<{privacy:string}>(),
  env.DB.prepare("SELECT section,settings_json FROM user_settings WHERE user_id=?").bind(user.id).all<{section:Section;settings_json:string}>()
 ]);
 const saved=Object.fromEntries((rows.results||[]).map(row=>[row.section,parseSettings(row.settings_json)])) as Record<Section,Record<string,unknown>>;
 return json({settings:{
  privacy:{...defaults.privacy,...saved.privacy,profileVisibility:profile?.privacy||"public"},
  notifications:{...defaults.notifications,...saved.notifications},
  messages:{...defaults.messages,...saved.messages},
  location:{...defaults.location,...saved.location}
 }});
};
export const onRequestPut=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to save settings."},401);
 if(!(await rateLimit(request,env,"settings_preferences",60)))return json({error:"You are changing settings too quickly."},429);
 let body:{section?:Section;settings?:Record<string,unknown>};try{body=await request.json();}catch{return json({error:"Invalid settings."},400);}
 const section=body.section;const values=body.settings;
 if(!section||!Object.prototype.hasOwnProperty.call(defaults,section)||!values||typeof values!=="object"||Array.isArray(values))return json({error:"Choose a valid settings section."},400);
 const keys=Object.keys(values);
 if(!keys.length||keys.some(key=>!allowedKeys[section].includes(key)))return json({error:"One or more settings are not supported."},400);
 for(const key of keys){
  const value=values[key];
  if(booleanKeys[section].includes(key)&&typeof value!=="boolean")return json({error:"Choose a valid on/off setting."},400);
  if(enumValues[key]&&!enumValues[key].includes(String(value)))return json({error:"Choose a valid option."},400);
  if((key==="quietHoursStart"||key==="quietHoursEnd")&&!validTime(value))return json({error:"Quiet hours must use 24-hour HH:MM time."},400);
 }
 const current=await env.DB.prepare("SELECT settings_json FROM user_settings WHERE user_id=? AND section=?").bind(user.id,section).first<{settings_json:string}>();
 const merged={...parseSettings(current?.settings_json),...values};
 if(section==="privacy"&&typeof values.profileVisibility==="string"){
  await env.DB.prepare("UPDATE profiles SET privacy=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(values.profileVisibility,user.id).run();
 }
 await env.DB.prepare("INSERT INTO user_settings(user_id,section,settings_json,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,section) DO UPDATE SET settings_json=excluded.settings_json,updated_at=CURRENT_TIMESTAMP")
  .bind(user.id,section,JSON.stringify(merged)).run();
 return json({ok:true,section,settings:merged});
};
