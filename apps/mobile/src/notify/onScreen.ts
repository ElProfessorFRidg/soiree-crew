/** Pages that already show, by themselves, what a notification would say about them. */
const shown = new Set<string>();

/** The page at this address is in front until the returned function is called. */
export function onScreen(route: string): () => void {
  shown.add(route);
  return () => void shown.delete(route);
}

export const isOnScreen = (route: unknown): boolean => typeof route === "string" && shown.has(route);
