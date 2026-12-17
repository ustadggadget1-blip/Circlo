import { getAuthUser, json, rateLimit, type PagesContext } from "./auth";
export interface ReactionListContext extends PagesContext { params:{id:string}; }
type Kind="post"|"comment";
const reactionTypes=["like","love","care","haha","wow","sad","angry"];
export async function getReactionList({request,env,params}:ReactionListContext,kind:Kind):Promise<Response>{
 const viewer=await getAuthUser(request,env);
 if(!viewer)return json({error:"Sign in to view reactions."},401);
 if(!(await rateLimit(request,env,"reaction_list",90)))return json({error:"You are loading reactions too quickly."},429);
 const item=kind==="post"
  ?await env.DB.prepare("SELECT p.id,p.author_id,p.visibility,p.status,p.group_id,u.status AS author_status,u.deactivated_at AS author_deactivated FROM posts p JOIN users u ON u.id=p.author_id WHERE p.id=?").bind(params.id).first<{id:string;author_id:string;visibility:string;status:string;group_id:string|null}>()
  :await env.DB.prepare("SELECT c.id,c.author_id,p.author_id AS post_author_id,p.visibility,p.status AS post_status,p.group_id,c.status AS comment_status,u.status AS author_status,u.deactivated_at AS author_deactivated,cu.status AS comment_author_status,cu.deactivated_at AS comment_author_deactivated FROM post_comments c JOIN posts p ON p.id=c.post_id JOIN users u ON u.id=p.author_id JOIN users cu ON cu.id=c.author_id WHERE c.id=?").bind(params.id).first<{id:string;author_id:string;post_author_id:string;visibility:string;status:string;group_id:string|null;comment_status:string;author_status:string;author_deactivated:string|null;comment_author_status:string;comment_author_deactivated:string|null}>();
 if(!item)return json({error:"Item not found."},404);
 const postStatus=kind==="post"?(item as any).status:(item as any).post_status;
 const authorId=kind==="post"?(item as any).author_id:(item as any).post_author_id;
 const commentAuthorId=kind==="comment"?(item as any).author_id:null;
 if((item as any).author_status!=="active"||(item as any).author_deactivated!==null||postStatus!=="published"||(kind==="comment"&&((item as any).comment_status!=="visible"||(item as any).comment_author_status!=="active"||(item as any).comment_author_deactivated!==null)))return json({error:"Item not found."},404);
 const visibility=(item as any).visibility as string;
 const groupId=(item as any).group_id as string|null;
 if(authorId!==viewer.id){
  const blockedAuthor=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewer.id,authorId,authorId,viewer.id).first();
  if(blockedAuthor)return json({error:"You cannot view these reactions."},403);
  if(commentAuthorId&&commentAuthorId!==viewer.id){
   const blockedCommentAuthor=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewer.id,commentAuthorId,commentAuthorId,viewer.id).first();
   if(blockedCommentAuthor)return json({error:"You cannot view these reactions."},403);
  }
  if(visibility==="private")return json({error:"You cannot view these reactions."},403);
  if(visibility==="friends"){
   const friendship=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(authorId,viewer.id,viewer.id,authorId).first();
   if(!friendship)return json({error:"You cannot view these reactions."},403);
  }else if(visibility==="group"&&groupId){
   const group=await env.DB.prepare("SELECT privacy,owner_id FROM groups WHERE id=? AND status='active'").bind(groupId).first<{privacy:string;owner_id:string}>();
   if(!group||(group.privacy!=="public"&&group.owner_id!==viewer.id&&!await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(groupId,viewer.id).first()))return json({error:"You cannot view these reactions."},403);
  }else if(visibility!=="public"&&visibility!=="group")return json({error:"You cannot view these reactions."},403);
 }
 const table=kind==="post"?"post_reactions":"comment_reactions";
 const itemColumn=kind==="post"?"post_id":"comment_id";
 const type=(new URL(request.url).searchParams.get("type")||"").trim();
 if(type&&!reactionTypes.includes(type))return json({error:"Unsupported reaction type."},400);
 const limit=Math.max(1,Math.min(20,Number(new URL(request.url).searchParams.get("limit"))||20));
 const cursor=new URL(request.url).searchParams.get("cursor");
 let cursorState:{sortOrder:number;createdAt:string;userId:string}|null=null;
 if(cursor){try{const decoded=JSON.parse(atob(cursor.replace(/-/g,"+").replace(/_/g,"/")));if(!decoded||![0,1,2].includes(decoded.sortOrder)||typeof decoded.createdAt!=="string"||typeof decoded.userId!=="string"||!decoded.userId)throw new Error();cursorState=decoded;}catch{return json({error:"Invalid reaction cursor."},400);}}
 const baseWhere=`r.${itemColumn}=? AND u.status='active' AND u.deactivated_at IS NULL
  AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=r.user_id) OR (b.blocker_id=r.user_id AND b.blocked_id=?))`;
 const binds=[params.id,viewer.id,viewer.id];
 const grouped=await env.DB.prepare(`SELECT r.reaction,COUNT(*) AS count FROM ${table} r JOIN users u ON u.id=r.user_id WHERE ${baseWhere} GROUP BY r.reaction`).bind(...binds).all<{reaction:string;count:number}>();
 const counts=Object.fromEntries(reactionTypes.map(t=>[t,0])) as Record<string,number>;
 for(const row of grouped.results||[])if(reactionTypes.includes(row.reaction))counts[row.reaction]=row.count;
 const total=Object.values(counts).reduce((a,b)=>a+b,0);
 const whereType=type?" AND r.reaction=?":"";
 const filterBinds:any[]=[...binds];
 if(type)filterBinds.push(type);
 const sortOrderExpr=`CASE WHEN r.user_id=? THEN 0
  WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=? AND f.addressee_id=r.user_id) OR (f.requester_id=r.user_id AND f.addressee_id=?))) THEN 1 ELSE 2 END`;
 const cursorWhere=cursorState?` AND (${sortOrderExpr}>? OR (${sortOrderExpr}=? AND (r.created_at<? OR (r.created_at=? AND r.user_id>?))))`: "";
 const cursorBinds=cursorState?[viewer.id,viewer.id,viewer.id,cursorState.sortOrder,viewer.id,viewer.id,viewer.id,cursorState.sortOrder,cursorState.createdAt,cursorState.createdAt,cursorState.userId]:[];
 const rows=await env.DB.prepare(`SELECT r.user_id AS id,r.reaction AS reaction_type,r.created_at,
 ${sortOrderExpr} AS _sort_order,
 p.username,p.display_name,p.avatar_key,
 CASE WHEN u.verified=1 AND (u.verified_until IS NULL OR datetime(u.verified_until)>CURRENT_TIMESTAMP) THEN 1 ELSE 0 END AS verified,
 CASE WHEN r.user_id=? THEN 'self'
  WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=? AND f.addressee_id=r.user_id) OR (f.requester_id=r.user_id AND f.addressee_id=?))) THEN 'friend'
  WHEN EXISTS(SELECT 1 FROM friendships f WHERE f.status='pending' AND f.requester_id=? AND f.addressee_id=r.user_id) THEN 'requested'
  ELSE 'none' END AS relationship,
 (SELECT f.id FROM friendships f WHERE f.status='pending' AND f.requester_id=? AND f.addressee_id=r.user_id LIMIT 1) AS request_id,
 EXISTS(SELECT 1 FROM follows fl WHERE fl.follower_id=r.user_id AND fl.followed_user_id=?) AS follows_you,
 EXISTS(SELECT 1 FROM follows vf WHERE vf.follower_id=? AND vf.followed_user_id=r.user_id) AS is_following,
 (SELECT COUNT(DISTINCT CASE WHEN mf.requester_id=r.user_id THEN mf.addressee_id ELSE mf.requester_id END)
  FROM friendships mf WHERE mf.status='accepted' AND (mf.requester_id=r.user_id OR mf.addressee_id=r.user_id)
  AND EXISTS(SELECT 1 FROM friendships vf WHERE vf.status='accepted'
   AND ((vf.requester_id=? AND vf.addressee_id=CASE WHEN mf.requester_id=r.user_id THEN mf.addressee_id ELSE mf.requester_id END)
    OR (vf.addressee_id=? AND vf.requester_id=CASE WHEN mf.requester_id=r.user_id THEN mf.addressee_id ELSE mf.requester_id END)))) AS mutual_count
 FROM ${table} r JOIN users u ON u.id=r.user_id JOIN profiles p ON p.user_id=r.user_id
 WHERE ${baseWhere}${whereType}${cursorWhere}
 ORDER BY _sort_order ASC,r.created_at DESC,r.user_id ASC LIMIT ?`).bind(viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,viewer.id,...filterBinds,...cursorBinds,limit+1).all<any>();
 const result=rows.results||[];
 const hasMore=result.length>limit;
 const page=result.slice(0,limit);
 const last=page[page.length-1];
 const nextCursor=hasMore&&last?btoa(JSON.stringify({sortOrder:last._sort_order,createdAt:last.created_at,userId:last.id})).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/g,""):null;
 const users=page.map(({_sort_order,...user}:any)=>user);
 return json({total,counts,users,nextCursor,hasMore});
}
