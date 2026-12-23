/**
 * O-43, COM-08: screens that keep a server list on show (friends, moderation notices, a pool) listen here.
 * "open" fires each time the live socket (re)connects: anything sent while it was down is
 * refetched then, so a list never stays stale after a disconnect.
 */
const HINTS = ["open", "crew.changed", "friends.changed", "moderation.notice", "gribouille.changed", "party.changed"] as const;
export type LiveHint = (typeof HINTS)[number];

const listeners = new Set<(hint: LiveHint) => void>();

export function onLiveHint(listener: (hint: LiveHint) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitLiveHint(hint: string): void {
  const known = HINTS.find((h) => h === hint);
  if (!known) return;
  for (const listener of listeners) {
    try {
      listener(known);
    } catch {
      // One screen failing to refresh must not stop the others.
    }
  }
}
