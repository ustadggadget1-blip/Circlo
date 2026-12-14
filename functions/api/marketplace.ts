import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "./_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to browse the Marketplace."},401);
 const url=new URL(request.url);const q=(url.searchParams.get("q")||"").trim().slice(0,80);const category=(url.searchParams.get("category")||"").trim().slice(0,60);
 const rows=await env.DB.prepare(`SELECT l.id,l.seller_id,l.title,l.description,l.price_minor,l.currency,l.category,l.condition,l.location_label,l.created_at,
 p.username AS seller_username,p.display_name AS seller_name,
 CASE WHEN seller.verified=1 AND (seller.verified_until IS NULL OR datetime(seller.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS seller_verified,
 CASE WHEN seller.verified=1 AND (seller.verified_until IS NULL OR datetime(seller.verified_until)>CURRENT_TIMESTAMP) THEN seller.verified_until ELSE NULL END AS seller_verified_until,
 CASE WHEN seller.verified=1 AND (seller.verified_until IS NULL OR datetime(seller.verified_until)>CURRENT_TIMESTAMP) THEN seller.verified_until ELSE NULL END AS sellerVerifiedUntil,
 (SELECT object_key FROM listing_media lm WHERE lm.listing_id=l.id ORDER BY lm.sort_order LIMIT 1) AS image_key
 FROM marketplace_listings l JOIN profiles p ON p.user_id=l.seller_id JOIN users seller ON seller.id=l.seller_id
 WHERE l.status='active' AND (?='' OR l.title LIKE '%'||?||'%' OR l.description LIKE '%'||?||'%')
 AND (?='' OR l.category=?) AND l.seller_id<>?
 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=l.seller_id) OR (b.blocker_id=l.seller_id AND b.blocked_id=?))
 ORDER BY l.created_at DESC LIMIT 100`).bind(q,q,q,category,category,user.id,user.id,user.id).all();
 return json({listings:rows.results||[]});
};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to create a listing."},401);
 if(!(await rateLimit(request,env,"create_listing",10)))return json({error:"Too many listings created. Try again later."},429);
 let body:{title?:string;description?:string;priceMinor?:number;currency?:string;category?:string;condition?:string;location?:string};
 try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object")return json({error:"Invalid request body."},400);
 const title=typeof body.title==="string"?body.title.trim():"",description=typeof body.description==="string"?body.description.trim():"",currency=typeof body.currency==="string"?body.currency.trim().toUpperCase():"USD";
 const price=body.priceMinor;
 if(title.length<3||title.length>120)return json({error:"Listing titles must contain 3–120 characters."},400);
 if(description.length>3000)return json({error:"Description is too long."},400);
 if(!Number.isSafeInteger(price)||Number(price)<0||Number(price)>100000000000)return json({error:"Enter a valid price in minor currency units."},400);
 if(currency!=="USD")return json({error:"Circlo Marketplace prices must be in US dollars (USD)."},400);
 const id=crypto.randomUUID();
 await env.DB.prepare("INSERT INTO marketplace_listings(id,seller_id,title,description,price_minor,currency,category,condition,location_label) VALUES(?,?,?,?,?,?,?,?,?)")
 .bind(id,user.id,title,description,Number(price),currency,(typeof body.category==="string"?body.category.trim():"").slice(0,60)||null,(typeof body.condition==="string"?body.condition.trim():"").slice(0,30)||null,(typeof body.location==="string"?body.location.trim():"").slice(0,100)||null).run();
 const listing=await env.DB.prepare("SELECT l.id,l.seller_id,l.title,l.description,l.price_minor,l.currency,l.category,l.condition,l.location_label,l.created_at,p.username AS seller_username,p.display_name AS seller_name,CASE WHEN seller.verified=1 AND (seller.verified_until IS NULL OR datetime(seller.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS seller_verified,CASE WHEN seller.verified=1 AND (seller.verified_until IS NULL OR datetime(seller.verified_until)>CURRENT_TIMESTAMP) THEN seller.verified_until ELSE NULL END AS seller_verified_until FROM marketplace_listings l JOIN profiles p ON p.user_id=l.seller_id JOIN users seller ON seller.id=l.seller_id WHERE l.id=?").bind(id).first();
 return json({listing},201);
};