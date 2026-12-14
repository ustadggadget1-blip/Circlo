import { getAuthUser, json, type PagesContext } from "../_shared/auth";
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to view your orders."},401);
 const rows=await env.DB.prepare(`SELECT o.id,o.listing_id,o.buyer_id,o.seller_id,o.amount_minor,o.currency,o.status,o.created_at,o.updated_at,
 l.title,l.status AS listing_status,b.username AS buyer_username,b.display_name AS buyer_name,s.username AS seller_username,s.display_name AS seller_name,
 CASE WHEN bu.verified=1 AND (bu.verified_until IS NULL OR datetime(bu.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS buyer_verified,
 CASE WHEN su.verified=1 AND (su.verified_until IS NULL OR datetime(su.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS seller_verified,
 CASE WHEN bu.verified=1 AND (bu.verified_until IS NULL OR datetime(bu.verified_until)>CURRENT_TIMESTAMP) THEN bu.verified_until ELSE NULL END AS buyerVerifiedUntil,
 CASE WHEN su.verified=1 AND (su.verified_until IS NULL OR datetime(su.verified_until)>CURRENT_TIMESTAMP) THEN su.verified_until ELSE NULL END AS sellerVerifiedUntil,
 (SELECT lm.object_key FROM listing_media lm WHERE lm.listing_id=l.id ORDER BY lm.sort_order LIMIT 1) AS image_key
 FROM marketplace_orders o JOIN marketplace_listings l ON l.id=o.listing_id
 JOIN profiles b ON b.user_id=o.buyer_id JOIN profiles s ON s.user_id=o.seller_id JOIN users bu ON bu.id=o.buyer_id JOIN users su ON su.id=o.seller_id
 WHERE o.buyer_id=? OR o.seller_id=? ORDER BY o.created_at DESC LIMIT 100`).bind(user.id,user.id).all();
 return json({orders:rows.results||[]});
};