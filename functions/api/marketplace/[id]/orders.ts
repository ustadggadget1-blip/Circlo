import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestGet=async({request,env,params}:Context):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view order requests."},401);
 const rows=await env.DB.prepare(`SELECT o.id,o.listing_id,o.buyer_id,o.seller_id,o.amount_minor,o.currency,o.status,o.created_at,
 l.title,b.display_name AS buyer_name,s.display_name AS seller_name,
 CASE WHEN bu.verified=1 AND (bu.verified_until IS NULL OR datetime(bu.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS buyer_verified,
 CASE WHEN su.verified=1 AND (su.verified_until IS NULL OR datetime(su.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS seller_verified,
 CASE WHEN bu.verified=1 AND (bu.verified_until IS NULL OR datetime(bu.verified_until)>CURRENT_TIMESTAMP) THEN bu.verified_until ELSE NULL END AS buyerVerifiedUntil,
 CASE WHEN su.verified=1 AND (su.verified_until IS NULL OR datetime(su.verified_until)>CURRENT_TIMESTAMP) THEN su.verified_until ELSE NULL END AS sellerVerifiedUntil
 FROM marketplace_orders o JOIN marketplace_listings l ON l.id=o.listing_id
 JOIN profiles b ON b.user_id=o.buyer_id JOIN profiles s ON s.user_id=o.seller_id JOIN users bu ON bu.id=o.buyer_id JOIN users su ON su.id=o.seller_id
 WHERE o.listing_id=? AND (o.buyer_id=? OR o.seller_id=?) ORDER BY o.created_at DESC LIMIT 50`).bind(params.id,user.id,user.id).all();
 return json({orders:rows.results||[]});
};
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to contact the seller."},401);
 if(!(await rateLimit(request,env,"marketplace_order",10)))return json({error:"Too many order requests. Try again later."},429);
 const listing=await env.DB.prepare("SELECT id,seller_id,price_minor,currency,title FROM marketplace_listings WHERE id=? AND status='active'").bind(params.id).first<{id:string;seller_id:string;price_minor:number;currency:string;title:string}>();
 if(!listing)return json({error:"Listing is no longer available."},404);
 if(listing.seller_id===user.id)return json({error:"You cannot order your own listing."},400);
 const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(user.id,listing.seller_id,listing.seller_id,user.id).first();
 if(blocked)return json({error:"This seller is unavailable."},403);
 const prior=await env.DB.prepare("SELECT id,status FROM marketplace_orders WHERE listing_id=? AND buyer_id=? AND status='pending' ORDER BY created_at DESC LIMIT 1").bind(listing.id,user.id).first<{id:string;status:string}>();
 if(prior)return json({order:{id:prior.id,listing_id:listing.id,buyer_id:user.id,seller_id:listing.seller_id,amount_minor:listing.price_minor,currency:listing.currency,status:prior.status},duplicate:true});
 const id=crypto.randomUUID();
 try{
  const results=await env.DB.batch([
   env.DB.prepare(`INSERT INTO marketplace_orders(id,listing_id,buyer_id,seller_id,amount_minor,currency,status)
    SELECT ?,l.id,?,l.seller_id,l.price_minor,l.currency,'pending'
    FROM marketplace_listings l
    WHERE l.id=? AND l.status='active' AND l.seller_id=?
    AND NOT EXISTS(SELECT 1 FROM blocks WHERE (blocker_id=? AND blocked_id=l.seller_id) OR (blocker_id=l.seller_id AND blocked_id=?))`)
    .bind(id,user.id,listing.id,listing.seller_id,user.id,user.id),
   env.DB.prepare(`INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json)
    SELECT ?,?,?,'marketplace_order','marketplace_order',?,? WHERE changes()>0`)
    .bind(crypto.randomUUID(),listing.seller_id,user.id,id,JSON.stringify({listingId:listing.id,title:listing.title}))
  ]);
  if(!results[0]?.meta?.changes)return json({error:"Listing is no longer available or this seller is unavailable."},404);
 }catch{
  const concurrent=await env.DB.prepare("SELECT id,listing_id,buyer_id,seller_id,amount_minor,currency,status FROM marketplace_orders WHERE listing_id=? AND buyer_id=? AND status='pending' ORDER BY created_at DESC LIMIT 1")
   .bind(listing.id,user.id).first<{id:string;listing_id:string;buyer_id:string;seller_id:string;amount_minor:number;currency:string;status:string}>();
  if(concurrent)return json({order:concurrent,duplicate:true});
  return json({error:"Could not create the order. Please try again."},409);
 }
 const created=await env.DB.prepare("SELECT id,listing_id,buyer_id,seller_id,amount_minor,currency,status FROM marketplace_orders WHERE id=?").bind(id).first();
 if(!created)return json({error:"The order could not be confirmed. Refresh your orders."},500);
 return json({order:created},201);
};