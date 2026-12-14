import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view this listing."},401);
 const listing=await env.DB.prepare(`SELECT l.id,l.seller_id,l.title,l.description,l.price_minor,l.currency,l.category,l.condition,l.location_label,l.status,l.created_at,l.updated_at,
 p.username AS seller_username,p.display_name AS seller_name,CASE WHEN seller.verified=1 AND (seller.verified_until IS NULL OR datetime(seller.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS seller_verified,CASE WHEN seller.verified=1 AND (seller.verified_until IS NULL OR datetime(seller.verified_until)>CURRENT_TIMESTAMP) THEN seller.verified_until ELSE NULL END AS seller_verified_until,CASE WHEN seller.verified=1 AND (seller.verified_until IS NULL OR datetime(seller.verified_until)>CURRENT_TIMESTAMP) THEN seller.verified_until ELSE NULL END AS sellerVerifiedUntil
 FROM marketplace_listings l JOIN profiles p ON p.user_id=l.seller_id JOIN users seller ON seller.id=l.seller_id
 WHERE l.id=? AND l.status='active'
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=l.seller_id) OR (b.blocker_id=l.seller_id AND b.blocked_id=?))`).bind(params.id,user.id,user.id).first();
 if(!listing)return json({error:"Listing not found."},404);
 const media=await env.DB.prepare("SELECT id,object_key,sort_order FROM listing_media WHERE listing_id=? ORDER BY sort_order").bind(params.id).all();
 return json({listing,media:media.results||[]});
};
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to edit listings."},401);
 const existing=await env.DB.prepare("SELECT id FROM marketplace_listings WHERE id=? AND seller_id=? AND status='active'").bind(params.id,user.id).first();
 if(!existing)return json({error:"Listing not found."},404);
 let body:{title?:string;description?:string;priceMinor?:number;category?:string;condition?:string;location?:string};
 try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const title=typeof body.title==="string"?body.title.trim():"",description=typeof body.description==="string"?body.description.trim():"";
 if(title.length<3||title.length>120||description.length>3000)return json({error:"Check the listing title and description."},400);
 if(!Number.isSafeInteger(body.priceMinor)||Number(body.priceMinor)<0||Number(body.priceMinor)>100000000000)return json({error:"Enter a valid price."},400);
 const updated=await env.DB.prepare("UPDATE marketplace_listings SET title=?,description=?,price_minor=?,category=?,condition=?,location_label=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND seller_id=? AND status='active'")
 .bind(title,description,Number(body.priceMinor),(typeof body.category==="string"?body.category.trim():"").slice(0,60)||null,(typeof body.condition==="string"?body.condition.trim():"").slice(0,30)||null,(typeof body.location==="string"?body.location.trim():"").slice(0,100)||null,params.id,user.id).run();
 if(!updated.meta?.changes)return json({error:"Listing is no longer available for editing."},404);
 const listing=await env.DB.prepare("SELECT id,seller_id,title,description,price_minor,currency,category,condition,location_label,updated_at FROM marketplace_listings WHERE id=? AND seller_id=? AND status='active'").bind(params.id,user.id).first();
 if(!listing)return json({error:"Listing is no longer available for editing."},404);
 return json({listing});
};
export const onRequestDelete=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to remove listings."},401);
 const listing=await env.DB.prepare("SELECT status FROM marketplace_listings WHERE id=? AND seller_id=?").bind(params.id,user.id).first<{status:string}>();
 if(!listing||!["active","removed"].includes(listing.status))return json({error:"Listing not found."},404);
 if(listing.status==="active"){
  const removed=await env.DB.prepare("UPDATE marketplace_listings SET status='removed',updated_at=CURRENT_TIMESTAMP WHERE id=? AND seller_id=? AND status='active'").bind(params.id,user.id).run();
  if(!removed.meta?.changes){
   const current=await env.DB.prepare("SELECT status FROM marketplace_listings WHERE id=? AND seller_id=?").bind(params.id,user.id).first<{status:string}>();
   if(current?.status!=="removed")return json({error:"Listing not found."},404);
  }
 }
 // Calling DELETE again on an already-removed listing retries any photo cleanup that previously failed.
 const photos=await env.DB.prepare("SELECT object_key FROM listing_media WHERE listing_id=?").bind(params.id).all<{object_key:string}>();
 let photosCleaned=true;
 const cleanup=await Promise.allSettled((photos.results||[]).map(photo=>env.MEDIA.delete(photo.object_key)));
 if(cleanup.some(result=>result.status==="rejected"))photosCleaned=false;
 if(photosCleaned){
  try{await env.DB.prepare("DELETE FROM listing_media WHERE listing_id=?").bind(params.id).run();}
  catch{photosCleaned=false;}
 }
 return json({ok:true,photosCleaned});
};