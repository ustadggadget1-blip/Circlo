import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";

interface Context extends PagesContext { params: { id: string }; }

export const onRequestGet = async ({ request, env, params }: Context): Promise<Response> => {
  const viewer = await getAuthUser(request,env);
  if (!viewer) return json({error:"Sign in to view comments."},401);
  const post = await env.DB.prepare("SELECT author_id,visibility,status FROM posts WHERE id=?").bind(params.id).first<{author_id:string;visibility:string;status:string}>();
  if (!post || post.status!=="published") return json({error:"Post not found."},404);
  if (post.visibility==="private" && post.author_id!==viewer.id) return json({error:"You cannot view this post."},403);
  if (post.visibility==="friends" && post.author_id!==viewer.id) {
    const f=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,viewer.id,viewer.id,post.author_id).first();
    if(!f) return json({error:"You cannot view this post."},403);
  }
  const rows=await env.DB.prepare(`SELECT c.id,c.post_id,c.author_id,c.parent_id,c.body,c.created_at,
    p.username,p.display_name,p.avatar_key FROM post_comments c JOIN profiles p ON p.user_id=c.author_id
    WHERE c.post_id=? AND c.status='visible' ORDER BY c.created_at ASC LIMIT 100`).bind(params.id).all();
  return json({comments:rows.results||[]});
};

export const onRequestPost = async ({ request, env, params }: Context): Promise<Response> => {
  if(!sameOrigin(request)) return json({error:"Invalid request origin."},403);
  const user=await getAuthUser(request,env);
  if(!user) return json({error:"Sign in to comment."},401);
  if(!(await rateLimit(request,env,"comment",30))) return json({error:"You are commenting too quickly."},429);
  const post=await env.DB.prepare("SELECT author_id,visibility,status,comments_enabled FROM posts WHERE id=?").bind(params.id).first<{author_id:string;visibility:string;status:string;comments_enabled:number}>();
  if(!post||post.status!=="published") return json({error:"Post not found."},404);
  if(!post.comments_enabled) return json({error:"Comments are disabled for this post."},403);
  if(post.visibility==="private"&&post.author_id!==user.id) return json({error:"You cannot comment on this post."},403);
  if(post.visibility==="friends"&&post.author_id!==user.id) {
    const f=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,user.id,user.id,post.author_id).first();
    if(!f) return json({error:"You cannot comment on this post."},403);
  }
  let body:{text?:string;parentId?:string};
  try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
  const text=(body.text||"").trim();
  if(!text||text.length>2000) return json({error:"Comments must contain 1–2,000 characters."},400);
  const id=crypto.randomUUID();
  if(body.parentId){
    const parent=await env.DB.prepare("SELECT id FROM post_comments WHERE id=? AND post_id=? AND status='visible'").bind(body.parentId,params.id).first();
    if(!parent) return json({error:"Reply target not found."},404);
  }
  await env.DB.prepare("INSERT INTO post_comments(id,post_id,author_id,parent_id,body) VALUES(?,?,?,?,?)").bind(id,params.id,user.id,body.parentId||null,text).run();
  const comment=await env.DB.prepare("SELECT id,post_id,author_id,parent_id,body,created_at FROM post_comments WHERE id=?").bind(id).first();
  return json({comment},201);
};
