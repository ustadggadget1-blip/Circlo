import { getAuthUser, json, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params: { id: string }; }
const allowed=["like","love","care","haha","wow","sad","angry"];
export const onRequestPut=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request)) return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env); if(!user) return json({error:"Sign in to react."},401);
 const post=await env.DB.prepare("SELECT author_id,visibility,status FROM posts WHERE id=?").bind(params.id).first<{author_id:string;visibility:string;status:string}>();
 if(!post||post.status!=="published") return json({error:"Post not found."},404);
 if(post.visibility==="private"&&post.author_id!==user.id) return json({error:"You cannot react to this post."},403);
 if(post.visibility==="friends"&&post.author_id!==user.id){
  const f=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,user.id,user.id,post.author_id).first();
  if(!f) return json({error:"You cannot react to this post."},403);
 }
 let body:{reaction?:string|null}; try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const reaction=body.reaction;
 if(reaction!==null&&!allowed.includes(reaction||"")) return json({error:"Unsupported reaction."},400);
 if(reaction===null) await env.DB.prepare("DELETE FROM post_reactions WHERE post_id=? AND user_id=?").bind(params.id,user.id).run();
 else await env.DB.prepare("INSERT INTO post_reactions(post_id,user_id,reaction) VALUES(?,?,?) ON CONFLICT(post_id,user_id) DO UPDATE SET reaction=excluded.reaction,created_at=CURRENT_TIMESTAMP").bind(params.id,user.id,reaction).run();
 const count=await env.DB.prepare("SELECT COUNT(*) AS total FROM post_reactions WHERE post_id=?").bind(params.id).first<{total:number}>();
 return json({ok:true,reaction:reaction||null,reactionCount:count?.total||0});
};
