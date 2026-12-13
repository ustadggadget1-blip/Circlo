import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";

export const onRequestGet = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!(await rateLimit(request, env, "username_check", 30))) return json({ error: "Please wait before checking again." }, 429);
  const username = (new URL(request.url).searchParams.get("username") || "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(username)) return json({ available: false, valid: false });
  const row = await env.DB.prepare("SELECT 1 AS found FROM profiles WHERE username=? COLLATE NOCASE LIMIT 1").bind(username).first<{found:number}>();
  return json({ available: !row, valid: true });
};

export const onRequestPut=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to change your username."},401);
 if(!(await rateLimit(request,env,"username_change",5)))return json({error:"Too many username changes. Try again later."},429);
 let body:{username?:string};try{body=await request.json();}catch{return json({error:"Enter a valid username."},400);}
 const username=(body.username||"").trim().toLowerCase();
 if(!/^[a-z0-9_]{3,30}$/.test(username))return json({error:"Usernames must be 3–30 characters using letters, numbers or underscores."},400);
 const existing=await env.DB.prepare("SELECT 1 AS found FROM profiles WHERE username=? COLLATE NOCASE AND user_id<>? LIMIT 1").bind(username,user.id).first();
 if(existing)return json({error:"That username is already taken."},409);
 await env.DB.prepare("UPDATE profiles SET username=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(username,user.id).run();
 return json({ok:true,username});
};
