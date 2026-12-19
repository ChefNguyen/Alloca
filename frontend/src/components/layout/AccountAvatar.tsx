export function AccountAvatar({ name, className = '' }: { name?: string; className?: string }) {
  const initials = name?.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => [...part][0]).join('').toUpperCase();
  return <span className={`workspace-avatar ${className}`} aria-hidden="true">{initials || 'A'}</span>;
}
