import type { Env } from "./auth";

export type ShareablePost = {
 id:string;author_id:string;body:string;visibility:string;group_id:string|null;
 status:string;sharing_enabled:number;shared_post_id:string|null;share_id:string|null;
};

export async function getShareablePost(env:Env,viewerId:string,postId:string):Promise<ShareablePost|null>{
 const post=await env.DB.prepare("SELECT id,author_id,body,visibility,group_id,status,sharing_enabled,shared_post_id,share_id FROM posts WHERE id=? AND status='published'").bind(postId).first<ShareablePost>();
 if(!post||post.visibility==="private")return null;
 const blocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewerId,post.author_id,post.author_id,viewerId).first();
 if(blocked)return null;
 const originalOwner=post.shared_post_id?await env.DB.prepare("SELECT p.author_id FROM shares s JOIN posts p ON p.id=s.original_post_id WHERE s.id=?").bind(post.share_id).first<{author_id:string}>():null;
 const isOriginalOwner=originalOwner?.author_id===viewerId;
 if(post.visibility==="friends"&&post.author_id!==viewerId&&!isOriginalOwner){
  const friend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(post.author_id,viewerId,viewerId,post.author_id).first();
  if(!friend)return null;
 }
 if(post.visibility==="group"){
  if(!post.group_id)return null;
  const group=await env.DB.prepare("SELECT privacy,owner_id,status FROM groups WHERE id=?").bind(post.group_id).first<{privacy:string;owner_id:string;status:string}>();
  if(!group||group.status!=="active")return null;
  if(group.privacy==="private"&&group.owner_id!==viewerId){
   const member=await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(post.group_id,viewerId).first();
   if(!member)return null;
  }
 }
 if(post.shared_post_id){
  const rootId=await originalPostId(env,post.id);
  const root=await env.DB.prepare("SELECT id,author_id,visibility,group_id,status,sharing_enabled FROM posts WHERE id=?").bind(rootId).first<{id:string;author_id:string;visibility:string;group_id:string|null;status:string;sharing_enabled:number}>();
  if(!root||root.status!=="published"||!root.sharing_enabled||root.visibility==="private")return null;
  const rootBlocked=await env.DB.prepare("SELECT 1 AS ok FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").bind(viewerId,root.author_id,root.author_id,viewerId).first();
  if(rootBlocked)return null;
  if(root.visibility==="friends"&&root.author_id!==viewerId){
   const rootFriend=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(root.author_id,viewerId,viewerId,root.author_id).first();
   if(!rootFriend)return null;
  }
  if(root.visibility==="group"&&root.group_id){
   const rootGroup=await env.DB.prepare("SELECT privacy,owner_id,status FROM groups WHERE id=?").bind(root.group_id).first<{privacy:string;owner_id:string;status:string}>();
   if(!rootGroup||rootGroup.status!=="active")return null;
   if(rootGroup.privacy==="private"&&rootGroup.owner_id!==viewerId){
    const rootMember=await env.DB.prepare("SELECT 1 AS ok FROM group_members WHERE group_id=? AND user_id=? AND status='active'").bind(root.group_id,viewerId).first();
    if(!rootMember)return null;
   }
  }
 }
 return post;
}

export async function originalPostId(env:Env,postId:string):Promise<string>{
 const row=await env.DB.prepare(`WITH RECURSIVE chain(id,shared_post_id,depth) AS (
  SELECT id,shared_post_id,0 FROM posts WHERE id=?
  UNION ALL
  SELECT p.id,p.shared_post_id,c.depth+1 FROM posts p JOIN chain c ON p.id=c.shared_post_id WHERE c.shared_post_id IS NOT NULL AND c.depth<20
 ) SELECT id FROM chain WHERE shared_post_id IS NULL ORDER BY depth DESC LIMIT 1`).bind(postId).first<{id:string}>();
 return row?.id||postId;
}

export async function shareCount(env:Env,rootId:string,viewerId:string):Promise<number>{
 const row=await env.DB.prepare(`SELECT COUNT(*) AS total FROM shares s WHERE s.original_post_id=? AND s.deleted_at IS NULL
  AND (s.audience='public' OR s.user_id=? OR EXISTS(SELECT 1 FROM posts original WHERE original.id=s.original_post_id AND original.author_id=?) OR EXISTS(SELECT 1 FROM friendships f WHERE f.status='accepted' AND ((f.requester_id=s.user_id AND f.addressee_id=?) OR (f.addressee_id=s.user_id AND f.requester_id=?))))
  AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker_id=? AND b.blocked_id=s.user_id) OR (b.blocker_id=s.user_id AND b.blocked_id=?))`).bind(rootId,viewerId,viewerId,viewerId,viewerId,viewerId,viewerId).first<{total:number}>();
 return row?.total||0;
}
