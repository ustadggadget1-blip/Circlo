import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import Avatar from "./Avatar";
import VerifiedBadge from "./VerifiedBadge";
import ReactionsTrigger from "./ReactionsTrigger";
import ReactionLikeButton from "./ReactionLikeButton";

export type PostCardData = {
  id: string;
  author_id?: string;
  body: string;
  created_at: string;
  visibility?: string;
  username: string;
  display_name: string;
  avatar_key?: string | null;
  verified?: number | boolean;
  verifiedUntil?: string | null;
  reaction_count?: number;
  comment_count?: number;
  share_count?: number;
  my_reaction?: string | null;
  sharing_enabled?: number;
  media?: { key: string; type: "image" | "video"; mimeType?: string | null; sortOrder?: number }[];
  shared_post_id?: string | null;
  shared_post?: {
    id: string; author_id?: string; body: string; created_at: string; visibility?: string;
    username: string; display_name: string; avatar_key?: string | null; verified?: number | boolean;
    media?: { key: string; type: "image" | "video"; mimeType?: string | null; sortOrder?: number }[];
  } | null;
  shared_unavailable?: boolean;
};

type EmbeddedPost = NonNullable<PostCardData["shared_post"]>;
type Variant = "feed" | "detail" | "embedded" | "compact";

type PostCardProps = {
  variant: Variant;
  post: PostCardData;
  cardClassName?: string;
  currentUserId?: string;
  onOpenPost: (postId: string) => void;
  onOpenProfile?: (username: string) => void;
  onVerifiedClick?: (post: PostCardData) => void;
  onReact?: (post: PostCardData, reaction: string | null) => void;
  onComment?: (post: PostCardData) => void;
  onShare?: (post: PostCardData) => void;
  onOpenShares?: (post: PostCardData) => void;
  onMessage?: (userId: string) => void;
  onReactionChanged?: (post: PostCardData) => void;
  onMore?: (event: MouseEvent<HTMLButtonElement>, post: PostCardData) => void;
  moreMenu?: ReactNode;
  children?: ReactNode;
  bodyContent?: ReactNode;
  bodyClassName?: string;
  timeLabel?: string;
  authorName?: string;
  showAuthorLink?: boolean;
  avatarClickable?: boolean;
  showVisibility?: boolean;
  showVerifiedBadge?: boolean;
  mediaClickable?: boolean;
  statsMode?: "always" | "if-nonzero" | "never";
  statsClassName?: string;
  statsMetaClassName?: string;
  commentStatClassName?: string;
  showActions?: boolean;
  showLike?: boolean;
  showCommentAction?: boolean;
  showShareAction?: boolean;
  showCommentCount?: boolean;
  commentStatWhenZero?: boolean;
  showShareCount?: boolean;
  showMedia?: boolean;
  showEmbedded?: boolean;
  showMore?: boolean;
  bodyClickable?: boolean;
  openBlank?: boolean;
  likeOutline?: boolean;
  asOriginal?: boolean;
  embeddedClassName?: string;
};

function VisibilityIcon({ visibility }: { visibility?: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (visibility === "private") return <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" {...common}><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>;
  if (visibility === "friends") return <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" {...common}><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M17 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5"/></svg>;
  return <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" {...common}><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>;
}

function EmbeddedCard({ post, onOpenPost, onOpenProfile, asOriginal = false, className, children }: { post: PostCardData; onOpenPost: (id: string) => void; onOpenProfile?: (username: string) => void; asOriginal?: boolean; className?: string; children?: ReactNode }) {
  const original: EmbeddedPost | null = asOriginal ? post as EmbeddedPost : post.shared_post || null;
  const unavailable = !asOriginal && (!!post.shared_unavailable || !original);
  const openOriginal = (event?: MouseEvent<HTMLElement>) => {
    event?.stopPropagation();
    if (original && !unavailable) onOpenPost(original.id);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    event.stopPropagation();
    if ((event.key === "Enter" || event.key === " ") && original && !unavailable) {
      event.preventDefault();
      openOriginal();
    }
  };
  return (
    <section className={"shared-post-embed" + (className ? " " + className : "")} role={unavailable || !original ? "group" : "button"} tabIndex={unavailable || !original ? -1 : 0}
      aria-label={unavailable || !original ? "Unavailable shared content" : "Open original post"} onClick={openOriginal} onKeyDown={handleKeyDown}>
      {unavailable || !original ? (
        <div className="shared-post-unavailable"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><span>This content isn't available</span></div>
      ) : (
        <>
          <header><Avatar as={onOpenProfile ? "button" : undefined} onClick={()=>onOpenProfile?.(original.username)} ariaLabel={"Open "+(original.display_name||original.username)+" profile"} name={original.display_name || original.username} avatarKey={original.avatar_key} size={36} className="shared-post-avatar"/>
            <span><strong>{onOpenProfile ? <button type="button" className="post-author-link" onClick={event=>{event.stopPropagation();onOpenProfile(original.username);}}>{original.display_name || original.username}</button> : original.display_name || original.username} <VerifiedBadge verified={original.verified}/></strong>
              <small>{new Date(original.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · <VisibilityIcon visibility={original.visibility}/></small></span>
          </header>
          {original.body && <p>{original.body}</p>}
          {original.media?.slice(0, 3).map(media => <div className="shared-post-media" key={media.key}>
            {media.type === "video" ? <video src={"/api/media/" + encodeURIComponent(media.key)} controls playsInline preload="metadata" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}/> : <img src={"/api/media/" + encodeURIComponent(media.key)} alt="Shared post media"/>}
          </div>)}
        </>
      )}
      {children}
    </section>
  );
}

export default function PostCard(props: PostCardProps) {
  const { variant, post, onOpenPost } = props;
  if (variant === "embedded") return <EmbeddedCard post={post} onOpenPost={onOpenPost} onOpenProfile={props.onOpenProfile} asOriginal={props.asOriginal} className={props.embeddedClassName}>{props.children}</EmbeddedCard>;

  const isDetail = variant === "detail";
  const statsMode = props.statsMode || "if-nonzero";
  const hasStats = (post.reaction_count || 0) > 0 || (post.comment_count || 0) > 0 || (post.share_count || 0) > 0;
  const showStats = statsMode === "always" || (statsMode === "if-nonzero" && hasStats);
  const showActions = props.showActions !== false;
  const bodyClassName = props.bodyClassName || ("post-body" + (props.bodyClickable !== false ? " post-body-open" : "") + (post.shared_post_id ? " shared-post-caption" : ""));
  const openBlank = (event: MouseEvent<HTMLElement>) => {
    if (!props.openBlank) return;
    const target = event.target as HTMLElement;
    if (target.closest(".post-head,.post-body-open,.post-media,.shared-post-embed,.post-stats,.post-actions,button,a,video")) return;
    onOpenPost(post.id);
  };
  const authorName = props.authorName || post.display_name || post.username;
  const onProfile = () => props.onOpenProfile?.(post.username);

  return (
    <article className={props.cardClassName || (isDetail ? "post-detail-page-card" : "post-card")} onClick={props.openBlank ? openBlank : undefined}>
      <div className="post-head">
        <Avatar as={props.onOpenProfile && props.avatarClickable !== false ? "button" : undefined} onClick={onProfile} ariaLabel={"Open " + authorName + " profile"} name={authorName} avatarKey={post.avatar_key} size={isDetail ? 40 : 40} className="user-avatar post-profile-trigger"/>
        <div className="post-author">
          <strong>{props.showAuthorLink === false ? authorName : <button type="button" className="post-author-link" onClick={onProfile}>{authorName}</button>} {props.showVerifiedBadge === false ? null : <VerifiedBadge verified={post.verified} onClick={props.onVerifiedClick ? () => props.onVerifiedClick?.(post) : undefined}/>}</strong>
          <small>{props.timeLabel || post.created_at}{props.showVisibility === false ? null : <> · <VisibilityIcon visibility={post.visibility}/></>}</small>
        </div>
        {props.showMore && <button type="button" className="post-more" aria-label="More post options" onClick={event => props.onMore?.(event, post)}>···</button>}
        {props.moreMenu}
      </div>
      {props.bodyContent !== undefined ? props.bodyContent : post.body && (
        <p className={bodyClassName} role={props.bodyClickable === false ? undefined : "button"} tabIndex={props.bodyClickable === false ? undefined : 0}
          aria-label="Open post details" onClick={props.bodyClickable === false ? undefined : () => onOpenPost(post.id)}
          onKeyDown={props.bodyClickable === false ? undefined : event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpenPost(post.id); } }}>
          {post.body}
        </p>
      )}
      {props.showMedia !== false && post.media?.map(media => <div className="post-media" key={media.key} role={props.mediaClickable === false || props.bodyClickable === false ? undefined : "button"} tabIndex={props.mediaClickable === false || props.bodyClickable === false ? undefined : 0}
        onClick={props.mediaClickable === false || props.bodyClickable === false ? undefined : () => onOpenPost(post.id)}
        onKeyDown={props.mediaClickable === false || props.bodyClickable === false ? undefined : event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpenPost(post.id); } }}>
        {media.type === "video" ? <video src={"/api/media/" + encodeURIComponent(media.key)} controls playsInline preload="metadata"/> : <img src={"/api/media/" + encodeURIComponent(media.key)} alt="Post media"/>}
      </div>)}
      {props.showEmbedded !== false && post.shared_post_id && <EmbeddedCard post={post} onOpenPost={onOpenPost} onOpenProfile={props.onOpenProfile}/>}
      {showStats && <div className={props.statsClassName || "post-stats"}>
        <ReactionsTrigger kind="post" itemId={post.id} count={post.reaction_count || 0} currentUserId={props.currentUserId || ""} myReaction={post.my_reaction || null} summary
          onProfile={username => props.onOpenProfile?.(username)} onMessage={props.onMessage} onChanged={() => props.onReactionChanged?.(post)}
          onOpenPost={isDetail ? undefined : () => onOpenPost(post.id)}/>
        <div className={props.statsMetaClassName || "post-stats-meta"}>
          {props.showCommentCount !== false && ((post.comment_count || 0) > 0 || props.commentStatWhenZero) && <button type="button" className={props.commentStatClassName || "comment-stat"} onClick={() => props.onComment?.(post)}>{post.comment_count || 0} {(post.comment_count || 0) === 1 ? "comment" : "comments"}</button>}
          {props.showShareCount !== false && (post.share_count || 0) > 0 && <button type="button" className="share-stat" onClick={() => props.onOpenShares ? props.onOpenShares(post) : onOpenPost(post.id)}>{post.share_count} {(post.share_count || 0) === 1 ? "share" : "shares"}</button>}
        </div>
      </div>}
      {showActions && <div className="post-actions">
        {props.showLike !== false && props.onReact && <ReactionLikeButton outlineLike={props.likeOutline} reaction={post.my_reaction || null} onChoose={value => props.onReact?.(post, value)}/>}
        {props.showCommentAction !== false && props.onComment && <button type="button" onClick={() => props.onComment?.(post)}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a4 4 0 0 1-4 4H7l-4 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/></svg>Comment</button>}
        {props.showShareAction !== false && props.onShare && post.sharing_enabled !== 0 && post.visibility !== "private" && <button type="button" onClick={() => props.onShare?.(post)}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V3m-5 5 5-5 5 5"/><path d="M5 13v7h14v-7"/></svg>Share</button>}
      </div>}
      {props.children}
    </article>
  );
}
