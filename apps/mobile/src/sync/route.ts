/** Where queued writes go. "wait" keeps them in the queue: not sent, and not marked saved either. */
export type WriteRoute = "server" | "phone" | "wait";

/**
 * Without a session, history that already belongs to an account waits for it: a Keychain that
 * answers late or not at all is not a guest. A store that could not be read may belong to one too.
 * History that never had an account is safe on the phone alone: linking one later sends all of it.
 */
export function writeRoute(signedIn: boolean, store: { loadFailed: boolean; accountUserId: string | null }): WriteRoute {
  if (signedIn) return "server";
  return store.loadFailed || store.accountUserId !== null ? "wait" : "phone";
}
