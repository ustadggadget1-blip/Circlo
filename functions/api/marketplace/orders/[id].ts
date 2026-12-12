import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext{params:{id:string};}
export const onRequestPatch=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to update this order."},401);
 let body:unknown;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid request body."},400);
 const action=(body as {action?:unknown}).action;
 if(typeof action!=="string")return json({error:"Choose a valid order action."},400);
 const order=await env.DB.prepare("SELECT id,listing_id,buyer_id,seller_id,status FROM marketplace_orders WHERE id=?").bind(params.id).first<{id:string;listing_id:string;buyer_id:string;seller_id:string;status:string}>();
 if(!order)return json({error:"Order not found."},404);
 let next:string;
 if(user.id===order.seller_id&&order.status==="pending"&&(action==="accept"||action==="reject"))next=action==="accept"?"accepted":"rejected";
 else if(user.id===order.seller_id&&order.status==="accepted"&&action==="complete")next="completed";
 else if(user.id===order.buyer_id&&(order.status==="pending"||order.status==="accepted")&&action==="cancel")next="cancelled";
 else return json({error:"You cannot perform that action on this order."},403);
 const recipient=user.id===order.seller_id?order.buyer_id:order.seller_id;
 const results=await env.DB.batch([
  env.DB.prepare("UPDATE marketplace_orders SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status=? AND (buyer_id=? OR seller_id=?)")
   .bind(next,order.id,order.status,user.id,user.id),
  env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) SELECT ?,?,?,?,?,?,? WHERE changes()>0")
   .bind(crypto.randomUUID(),recipient,user.id,"marketplace_order_"+next,"marketplace_order",order.id,JSON.stringify({listingId:order.listing_id,status:next}))
 ]);
 if(!results[0]?.meta?.changes)return json({error:"This order has already changed. Refresh and try again."},409);
 return json({order:{id:order.id,listing_id:order.listing_id,status:next}});
};