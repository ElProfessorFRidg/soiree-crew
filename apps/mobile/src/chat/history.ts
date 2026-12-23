import { EMPTY_META, type ChatMessage, type ChatMeta } from "./store";

/** Two copies of one conversation as one, oldest first; where they differ, `current` is the newer copy. */
export function mergeHistory(saved: ChatMessage[], current: ChatMessage[]): ChatMessage[] {
  if (!current.length) return saved;
  const known = new Set(current.map((m) => m.id));
  return [...saved.filter((m) => !known.has(m.id)), ...current].sort((a, b) => a.at - b.at);
}

/** The saved settings, plus what was held or read before they were loaded. */
export function mergeMeta(saved: ChatMeta | null, early: ChatMeta): ChatMeta {
  const base = { ...EMPTY_META, ...saved };
  return {
    ...base,
    settings: { ...EMPTY_META.settings, ...base.settings },
    held: [...base.held, ...early.held],
    lastRead: { ...base.lastRead, ...early.lastRead },
    lastReadAt: { ...base.lastReadAt, ...early.lastReadAt },
    // Muted before the server could know: it hears about all of them.
    quietPending: saved?.quietPending ?? base.quiet,
  };
}
