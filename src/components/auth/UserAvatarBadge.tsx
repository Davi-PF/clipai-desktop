import { useState } from 'react';

interface UserAvatarBadgeProps {
  displayName: string;
  username: string;
  avatarUrl: string | null;
}

function getInitials(displayName: string, username: string): string {
  const source = (displayName || username).trim();
  if (!source) {
    return 'CL';
  }
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function UserAvatarBadge({ displayName, username, avatarUrl }: UserAvatarBadgeProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(avatarUrl) && !imageFailed;

  return (
    <div className="relative h-12 w-12 shrink-0">
      {showImage ? (
        <img
          src={avatarUrl ?? undefined}
          alt={`Avatar de ${displayName || username}`}
          onError={() => setImageFailed(true)}
          className="h-12 w-12 rounded-card border border-border-muted bg-bg-deep object-cover"
        />
      ) : (
        <div
          aria-label={`Iniciais de ${displayName || username}`}
          className="flex h-12 w-12 items-center justify-center rounded-card border border-border-muted bg-bg-elevated font-display text-display-md uppercase tracking-[0.06em] text-text-primary"
        >
          {getInitials(displayName, username)}
        </div>
      )}
      <span
        aria-hidden="true"
        className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-bg-surface bg-success"
      />
    </div>
  );
}
