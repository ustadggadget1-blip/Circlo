import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";

async function owner(request: Request, env: any) {
  const user = await getAuthUser(request, env);
  if (!user) return { user: null, error: json({ error: "Sign in required." }, 401) };
  const role = await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area='owner' LIMIT 1").bind(user.id).first();
  if (!role) return { user: null, error: json({ error: "Owner access required." }, 403) };
  return { user, error: null };
}
const keys = [
  "circlo_ai_enabled","circlo_ai_daily_limit","circlo_ai_owner_guidance","circlo_ai_knowledge",
  "circlo_ai_personality","circlo_ai_tone","circlo_ai_language_mode","circlo_ai_preferred_language",
  "circlo_ai_response_length","circlo_ai_speed_mode","circlo_ai_temperature","circlo_ai_multilingual",
  "circlo_ai_image_understanding","circlo_ai_general_questions","circlo_ai_greeting_replies"
] as const;
const defaults:Record<string,string> = {
  circlo_ai_enabled:"1",circlo_ai_daily_limit:"50",circlo_ai_owner_guidance:"",circlo_ai_knowledge:"",
  circlo_ai_personality:"",circlo_ai_tone:"friendly",circlo_ai_language_mode:"same",circlo_ai_preferred_language:"",
  circlo_ai_response_length:"short",circlo_ai_speed_mode:"fast",circlo_ai_temperature:"0.25",
  circlo_ai_multilingual:"1",circlo_ai_image_understanding:"1",circlo_ai_general_questions:"1",circlo_ai_greeting_replies:"1"
};
function asBool(value:string|undefined,fallback=true){return value===undefined?fallback:value!=="0";}
export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  const auth = await owner(request, env); if (auth.error) return auth.error;
  const url = new URL(request.url), q = (url.searchParams.get("q") || "").trim().slice(0, 120);
  const [settingRows,logs] = await Promise.all([
    env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key LIKE 'circlo_ai_%'").all<any>(),
    env.DB.prepare(`SELECT m.id,m.conversationId AS conversation_id,m.userId AS user_id,m.text AS user_message,
        coalesce(a.text,'') AS assistant_message,'Circlo AI · Llama 3.3 70B' AS model_name,m.createdAt AS created_at,p.username,p.display_name,u.email
      FROM ai_messages m
      LEFT JOIN ai_messages a ON a.userId=m.userId AND a.clientId='assistant:'||m.clientId AND a.deletedAt IS NULL
      LEFT JOIN profiles p ON p.user_id=m.userId LEFT JOIN users u ON u.id=m.userId
      WHERE m.role='user' AND m.deletedAt IS NULL
        AND (?='' OR m.text LIKE '%'||?||'%' OR a.text LIKE '%'||?||'%' OR p.username LIKE '%'||?||'%')
      ORDER BY m.createdAt DESC LIMIT 150`).bind(q,q,q,q).all<any>()
  ]);
  const stored:Record<string,string>={...defaults};
  for(const row of settingRows.results||[])stored[row.setting_key]=row.setting_value;
  return json({settings:{
    enabled:asBool(stored.circlo_ai_enabled),dailyLimit:Number(stored.circlo_ai_daily_limit)||50,
    guidance:stored.circlo_ai_owner_guidance,knowledge:stored.circlo_ai_knowledge,personality:stored.circlo_ai_personality,
    tone:stored.circlo_ai_tone,languageMode:stored.circlo_ai_language_mode,preferredLanguage:stored.circlo_ai_preferred_language,
    responseLength:stored.circlo_ai_response_length,speedMode:stored.circlo_ai_speed_mode,
    temperature:Number(stored.circlo_ai_temperature)||0.25,multilingual:asBool(stored.circlo_ai_multilingual),
    imageUnderstanding:asBool(stored.circlo_ai_image_understanding),generalQuestions:asBool(stored.circlo_ai_general_questions),
    greetingReplies:asBool(stored.circlo_ai_greeting_replies)
  },logs:logs.results||[]});
};
export const onRequestPatch = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  const auth = await owner(request, env); if (auth.error) return auth.error;
  let body: any; try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (reason.length < 8) return json({ error: "Provide an audit reason of at least 8 characters." }, 400);
  if (typeof body.enabled!=="boolean" || typeof body.multilingual!=="boolean" || typeof body.imageUnderstanding!=="boolean" || typeof body.generalQuestions!=="boolean" || typeof body.greetingReplies!=="boolean") return json({error:"One or more AI switches are invalid."},400);
  const dailyLimit=Number(body.dailyLimit),temperature=Number(body.temperature);
  if(!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>10000)return json({error:"Daily message limit must be between 1 and 10,000."},400);
  if(!Number.isFinite(temperature)||temperature<0||temperature>1)return json({error:"Creativity must be between 0 and 1."},400);
  const allowed=(value:any,values:string[])=>typeof value==="string"&&values.includes(value);
  if(!allowed(body.tone,["friendly","professional","casual","warm","direct"])||
     !allowed(body.languageMode,["same","english","preferred"])||
     !allowed(body.responseLength,["short","balanced","detailed"])||
     !allowed(body.speedMode,["fast","balanced","thorough"]))return json({error:"Choose a valid AI behaviour option."},400);
  const guidance=typeof body.guidance==="string"?body.guidance.trim():"",knowledge=typeof body.knowledge==="string"?body.knowledge.trim():"",personality=typeof body.personality==="string"?body.personality.trim():"",preferredLanguage=typeof body.preferredLanguage==="string"?body.preferredLanguage.trim():"";
  if(guidance.length>6000||knowledge.length>12000||personality.length>2000||preferredLanguage.length>80)return json({error:"One of the AI text fields exceeds its character limit."},400);
  if(body.languageMode==="preferred"&&!preferredLanguage)return json({error:"Enter the preferred language or choose automatic language detection."},400);
  const values:Array<[string,string]>=[
    ["circlo_ai_enabled",body.enabled?"1":"0"],["circlo_ai_daily_limit",String(dailyLimit)],
    ["circlo_ai_owner_guidance",guidance],["circlo_ai_knowledge",knowledge],["circlo_ai_personality",personality],
    ["circlo_ai_tone",body.tone],["circlo_ai_language_mode",body.languageMode],["circlo_ai_preferred_language",preferredLanguage],
    ["circlo_ai_response_length",body.responseLength],["circlo_ai_speed_mode",body.speedMode],["circlo_ai_temperature",String(temperature)],
    ["circlo_ai_multilingual",body.multilingual?"1":"0"],["circlo_ai_image_understanding",body.imageUnderstanding?"1":"0"],
    ["circlo_ai_general_questions",body.generalQuestions?"1":"0"],["circlo_ai_greeting_replies",body.greetingReplies?"1":"0"]
  ];
  const beforeRows=await Promise.all(values.map(([key])=>env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(key).first<any>()));
  const statements:any[]=[];
  for(let i=0;i<values.length;i++){
    const [key,value]=values[i];
    statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value,updated_by,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP").bind(key,value,auth.user!.id));
    statements.push(env.DB.prepare("INSERT INTO admin_audit_log(id,admin_id,action,target_type,target_id,before_json,after_json,reason) VALUES(?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),auth.user!.id,"circlo_ai_setting_updated","setting",key,JSON.stringify(beforeRows[i]||null),JSON.stringify({value}),reason));
  }
  await env.DB.batch(statements);
  return json({ok:true});
};
