/** A connected device: anything with a send method, so tests can use a fake. */
export interface LiveSocket {
  send(data: string): void;
  close?(code: number, reason: string): void;
}

/** Close codes of the live channel. With either, trying the same token again is no use. */
export const LIVE_UNAUTHENTICATED = 4401;
export const LIVE_SESSION_REVOKED = 4403;

export type LiveEvent =
  | { type: "party.changed"; partyId: string }
  /** N-36: someone at the party does not feel well; `near` when only the nearest were told so far. */
  | { type: "party.unwell"; partyId: string; userId: string; near?: boolean }
  /** N-29: a member gave no sign of life for longer than the party's threshold. */
  | { type: "party.quiet"; partyId: string; userId: string; batteryLow: boolean }
  /** O-88: a member's estimate went past 2.0 g/L. */
  | { type: "party.danger"; partyId: string; userId: string }
  /** N-25: the night is over; everyone going says when they are home. */
  | { type: "party.homeCheck"; partyId: string }
  | { type: "crew.changed"; crewId: string }
  /** O-36, COM-05: something waiting for my answer changed (party invitation, join request, friend request). */
  | { type: "invites.changed" }
  /** N-31: someone mentioned me, or reacted, in the crew feed. */
  | { type: "feed.changed"; crewId: string; mention?: boolean }
  | { type: "sync"; reason: "own_write" }
  | { type: "security.newDevice" }
  /** MSG-01: a conversation's group changed (devices, timer); without an id, look at all of them. */
  | { type: "chat.roster"; conversationId?: string }
  | { type: "chat.message"; conversationId: string }
  | { type: "chat.typing"; conversationId: string; userId: string }
  /** JOY-01: the other phone of a knock; `proof` when it also confirmed both check-ins. */
  | { type: "cheers"; withUserId: string; withName: string; proof: boolean }
  /** O-43: a friend request, an answer or a removal; the friends list refetches. */
  | { type: "friends.changed" }
  /** COM-08: a moderation decision about my content or my report (statement of reasons). */
  | { type: "moderation.notice" }
  /** O-63: a Gribouille room changed (a player, a guess, strokes, a new turn); the phone asks the room for the rest. */
  | { type: "gribouille.changed"; roomId: string }
  /** O-38: a new inbox item; `alert` when the phone should show it (not muted, not held for the morning). */
  | { type: "notification"; id: string; kind: string; alert: boolean };

/**
 * Pushes hints, never data: a device that hears "party.changed" refetches what
 * it is allowed to see through the normal endpoints, so access rules live in one place.
 */
export class LiveHub {
  /** Per account, each socket with the token hash of the session it was opened with. */
  private readonly sockets = new Map<string, Map<LiveSocket, string | null>>();

  add(userId: string, socket: LiveSocket, sessionHash: string | null = null): () => void {
    const mine = this.sockets.get(userId) ?? new Map<LiveSocket, string | null>();
    mine.set(socket, sessionHash);
    this.sockets.set(userId, mine);
    return () => {
      mine.delete(socket);
      if (mine.size === 0 && this.sockets.get(userId) === mine) this.sockets.delete(userId);
    };
  }

  /** SEC-07: sessions ended from elsewhere hear nothing more, even if their phone never answers the close. */
  revoke(userId: string, sessionHashes: ReadonlySet<string>): void {
    const mine = this.sockets.get(userId);
    if (!mine) return;
    for (const [socket, hash] of mine) {
      if (hash === null || !sessionHashes.has(hash)) continue;
      mine.delete(socket);
      try {
        socket.close?.(LIVE_SESSION_REVOKED, "session_revoked");
      } catch {
        // Already closing.
      }
    }
    if (mine.size === 0) this.sockets.delete(userId);
  }

  notify(userIds: Iterable<string>, event: LiveEvent): void {
    const payload = JSON.stringify(event);
    for (const userId of userIds) {
      for (const socket of this.sockets.get(userId)?.keys() ?? []) {
        try {
          socket.send(payload);
        } catch {
          // A socket closing mid-send is cleaned up by its close handler.
        }
      }
    }
  }

  connectedCount(): number {
    let count = 0;
    for (const mine of this.sockets.values()) count += mine.size;
    return count;
  }
}
