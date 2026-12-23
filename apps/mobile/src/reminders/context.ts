/** What the reminders need to know of the party going on now, or of the one that ended a few hours ago. */
export interface PartyNow {
  /** A notification about tonight or tomorrow morning opens this party. */
  id: string;
  /** When its evening started, while it goes on; null once it is over, and on a trip, where each day has its own evening. */
  liveSince: number | null;
  /** When this person said they were home, or null. */
  homeSafeAt: number | null;
}

let read: () => PartyNow | null = () => null;

/** The crew data tells the reminders about the party: they cannot import it, it already imports them. */
export function providePartyNow(reader: () => PartyNow | null): void {
  read = reader;
}

export const partyNow = (): PartyNow | null => read();
