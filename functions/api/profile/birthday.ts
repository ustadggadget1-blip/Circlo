import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update your birthday."},401);
 if(!(await rateLimit(request,env,"birthday_update",5)))return json({error:"Too many birthday changes. Try again later."},429);
 let body:{birthday?:string};try{body=await request.json();}catch{return json({error:"Enter a valid birthday."},400);}
 const birthday=(body.birthday||"").trim();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(birthday)||!Number.isFinite(Date.parse(birthday+"T00:00:00Z"))||birthday>=new Date().toISOString().slice(0,10))return json({error:"Choose a valid date in the past."},400);
 const age=(Date.now()-Date.parse(birthday+"T00:00:00Z"))/(365.2425*86400000);
 if(age<13)return json({error:"You must be at least 13 to use Circlo."},403);
 await env.DB.prepare("UPDATE profiles SET birthday=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(birthday,user.id).run();
 return json({ok:true,birthday});
};
