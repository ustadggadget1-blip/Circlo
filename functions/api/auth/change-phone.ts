import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../_shared/auth";
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update your phone number."},401);
 if(!(await rateLimit(request,env,"change_phone",5)))return json({error:"Too many phone number changes. Try again later."},429);
 let body:{phone?:string};try{body=await request.json();}catch{return json({error:"Enter a valid phone number."},400);}
 const phone=(body.phone||"").trim().replace(/[\s()-]/g,"");
 if(phone&&!/^\+?[1-9]\d{7,14}$/.test(phone))return json({error:"Enter a phone number in international format, for example +2348012345678."},400);
 try{await env.DB.prepare("UPDATE users SET phone=?,phone_verified_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(phone||null,user.id).run();}
 catch(e){if(/UNIQUE|constraint/i.test(e instanceof Error?e.message:""))return json({error:"That phone number is already in use."},409);throw e;}
 return json({ok:true,phone:phone||null,verified:false});
};
