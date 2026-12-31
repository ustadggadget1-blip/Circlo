import type { KeyboardEvent, MouseEvent } from "react";
import Avatar from "./Avatar";
import VerifiedBadge from "./VerifiedBadge";

type EmbeddedMedia = { key: string; type: "image" | "video"; mimeType?: string | null };
type EmbeddedPost = {
  id: string;
  author_id?: string;
  body: string;
  created_at: string;
  visibility?: string;
  username: string;
  display_name: string;
  avatar_key?: string | null;
  verified?: number | boolean;
  media?: EmbeddedMedia[];
};
type SharedPostSource = EmbeddedPost & {
  shared_post_id?: string | null;
  shared_post?: EmbeddedPost | null;
  shared_unavailable?: boolean;
};

type PostCardProps = {
  variant: "embedded";
  post: SharedPostSource;
  onOpenPost: (postId: string) => void;
  asOriginal?: boolean;
};

function VisibilityIcon({ visibility }: { visibility?: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (visibility === "private") return <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" {...common}><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>;
  if (visibility === "friends") return <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" {...common}><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M17 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5"/></svg>;
  return <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" {...common}><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>;
}

export default function PostCard({ variant, post, onOpenPost, asOriginal = false }: PostCardProps) {
  if (variant !== "embedded") return null;
  const original = asOriginal ? post : post.shared_post || null;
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
    <section
      className="shared-post-embed"
      role={unavailable || !original ? "group" : "button"}
      tabIndex={unavailable || !original ? -1 : 0}
      aria-label={unavailable || !original ? "Unavailable shared content" : "Open original post"}
      onClick={openOriginal}
      onKeyDown={handleKeyDown}
    >
      {unavailable || !original ? (
        <div className="shared-post-unavailable"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><span>This content isn't available</span></div>
      ) : (
        <>
          <header>
            <Avatar name={original.display_name || original.username} avatarKey={original.avatar_key} size={36} className="shared-post-avatar"/>
            <span>
              <strong>{original.display_name || original.username} <VerifiedBadge verified={original.verified}/></strong>
              <small>{new Date(original.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · <VisibilityIcon visibility={original.visibility}/></small>
            </span>
          </header>
          {original.body && <p>{original.body}</p>}
          {original.media?.slice(0, 3).map(media => (
            <div className="shared-post-media" key={media.key}>
              {media.type === "video"
                ? <video src={"/api/media/" + encodeURIComponent(media.key)} controls playsInline preload="metadata" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}/>
                : <img src={"/api/media/" + encodeURIComponent(media.key)} alt="Shared post media"/>}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
