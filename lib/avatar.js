// A small, deliberately limited palette for per-person avatar color, kept
// distinct from the brand/winning/losing hues so it never reads as a status.
const AVATAR_COLORS = ['#3B82C4', '#6366F1', '#0EA5A5', '#D1477A', '#A3733D', '#64748B'];

export function avatarColorFor(id) {
  if (!id) return AVATAR_COLORS[0];
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function initialFor(name) {
  const trimmed = (name || '').trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : '?';
}
