import type { ReactNode, MouseEvent } from "react";
import Avatar from "./Avatar";

type CommentRowProps = {
  as?: "article" | "div";
  id?: string;
  className?: string;
  avatarName: string;
  avatarKey?: string | null;
  avatarSize?: number;
  avatarClassName?: string;
  avatarAriaLabel?: string;
  avatarFallback?: ReactNode;
  onAvatarClick?: () => void;
  contentClassName?: string;
  bubbleClassName?: string;
  onBubbleContextMenu?: (event: MouseEvent<HTMLDivElement>) => void;
  header?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  overlay?: ReactNode;
};

export default function CommentRow({
  as = "article", id, className, avatarName, avatarKey, avatarSize = 36, avatarClassName,
  avatarAriaLabel, avatarFallback, onAvatarClick, contentClassName, bubbleClassName,
  onBubbleContextMenu, header, children, footer, overlay,
}: CommentRowProps) {
  const content = contentClassName ? (
    <div className={contentClassName}>
      {bubbleClassName ? (
        <div className={bubbleClassName} onContextMenu={onBubbleContextMenu}>{header}{children}</div>
      ) : <>{header}{children}</>}
      {footer}
      {overlay}
    </div>
  ) : children;
  const avatar = (
    <Avatar as={onAvatarClick ? "button" : undefined} onClick={onAvatarClick} ariaLabel={avatarAriaLabel}
      name={avatarName} avatarKey={avatarKey} size={avatarSize} className={avatarClassName}>
      {avatarFallback}
    </Avatar>
  );
  return as === "div"
    ? <div id={id} className={className}>{avatar}{content}</div>
    : <article id={id} className={className}>{avatar}{content}</article>;
}
