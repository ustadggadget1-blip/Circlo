import type { ReactNode } from "react";

type AvatarProps = {
  name?: string;
  avatarKey?: string | null;
  size?: number;
  className?: string;
  as?: "span" | "button";
  onClick?: () => void;
  ariaLabel?: string;
  children?: ReactNode;
  badge?: ReactNode;
};

function initials(name: string) {
  return (name || "U").trim().split(/\s+/).slice(0, 2).map(part => part[0] || "").join("").toUpperCase();
}

export default function Avatar({ name = "", avatarKey, size, className = "", as = "span", onClick, ariaLabel, children, badge }: AvatarProps) {
  const Tag = as;
  return (
    <Tag className={`circlo-avatar ${className}`} style={size ? { width: size, height: size, flexBasis: size } : undefined} onClick={event=>{if(as==="button")event.stopPropagation();onClick?.();}} aria-label={ariaLabel} {...(as === "button" ? { type: "button" as const } : {})}>
      {children ?? (avatarKey ? <img src={`/api/media/${encodeURIComponent(avatarKey)}`} alt="" /> : initials(name))}
      {badge && <i className="circlo-avatar-badge">{badge}</i>}
    </Tag>
  );
}
