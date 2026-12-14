import type { ReactNode } from "react";

type AvatarProps = {
  name?: string;
  avatarKey?: string | null;
  size?: number;
  className?: string;
  children?: ReactNode;
  badge?: ReactNode;
};

function initials(name: string) {
  return (name || "U").trim().split(/\\s+/).slice(0, 2).map(part => part[0] || "").join("").toUpperCase();
}

export default function Avatar({ name = "", avatarKey, size, className = "", children, badge }: AvatarProps) {
  return (
    <span className={`circlo-avatar ${className}`} style={size ? { width: size, height: size, flexBasis: size } : undefined}>
      {children ?? (avatarKey ? <img src={`/api/media/${encodeURIComponent(avatarKey)}`} alt="" /> : initials(name))}
      {badge && <i className="circlo-avatar-badge">{badge}</i>}
    </span>
  );
}
