/**
 * QOL-30: the fixed notification taxonomy. Six channels at most; every kind belongs to one.
 * The app has the same list (apps/mobile/src/notify/kinds.ts) for its settings screen.
 */
export const CHANNELS = ["safety", "plans", "party", "game", "messages", "account"] as const;
export type Channel = (typeof CHANNELS)[number];

export interface KindSpec {
  channel: Channel;
  /** Safety goes through whatever the settings, quiet hours and party mutes say. */
  safety: boolean;
  /** Can wait for the end of quiet hours (QOL-20); the rest goes out without sound instead. */
  canWait: boolean;
  /** QOL-03: the iOS category, i.e. the action buttons. Party kinds get "mute until morning". */
  category: "outCall" | "round" | "home" | "party" | null;
}

export const KINDS = {
  /** Crew members together at night, someone with no night going on: "launch it?" (outing.ts). */
  crewNearby: { channel: "plans", safety: false, canWait: false, category: null },
  /** QOL-17: three or more of the crew at one venue and no party running: "start one together?" (suggestions.ts). */
  gathering: { channel: "plans", safety: false, canWait: false, category: null },
  /** QOL-17: a crew mate just launched a party. */
  partyStarted: { channel: "plans", safety: false, canWait: false, category: null },
  /** N-04: a crew mate asks which night suits. */
  pollOpened: { channel: "plans", safety: false, canWait: true, category: null },
  /** O-36: a crew mate set a party for later, or a poll found its date. */
  partyPlanned: { channel: "plans", safety: false, canWait: true, category: null },
  /** O-36: a party planned a while ago starts in a couple of hours, and this person has not answered. */
  partySoon: { channel: "plans", safety: false, canWait: false, category: null },
  /** O-40: a party someone said yes to takes place at another time. */
  partyMoved: { channel: "plans", safety: false, canWait: true, category: null },
  /** O-40: a party someone said yes to is called off. */
  partyCancelled: { channel: "plans", safety: false, canWait: true, category: null },
  /** N-03: "I'm going out, who's in?" */
  outCall: { channel: "plans", safety: false, canWait: false, category: "outCall" },
  /** N-18: someone logged a round that includes you. */
  round: { channel: "party", safety: false, canWait: false, category: "round" },
  /** QOL-17: the venue someone is checked in at closes in half an hour. */
  closingSoon: { channel: "party", safety: false, canWait: false, category: null },
  /** AC-07: a member logged a drink in the live party; the others present can confirm it so it counts on the crew board. */
  confirmDrink: { channel: "party", safety: false, canWait: false, category: "party" },
  /** N-41: someone opened a round of missions; it starts once enough people are in. */
  missionsOpen: { channel: "party", safety: false, canWait: false, category: "party" },
  /** N-41: to the target alone: "got you", true or not? */
  missionClaim: { channel: "party", safety: false, canWait: false, category: "party" },
  /** N-43: everyone moves to the next stop of the plan. */
  moveOn: { channel: "party", safety: false, canWait: false, category: "party" },
  /** O-41 */
  recapReady: { channel: "party", safety: false, canWait: true, category: "party" },
  /** TER-04: a venue changed boss; `mine` when it was taken from the recipient. */
  takeover: { channel: "game", safety: false, canWait: true, category: null },
  /** RANK-02 */
  overtaken: { channel: "game", safety: false, canWait: false, category: "party" },
  /** AC-09 */
  cheatAttempt: { channel: "game", safety: false, canWait: true, category: null },
  /** N-28 */
  sos: { channel: "safety", safety: true, canWait: false, category: null },
  /** N-29 */
  quietMember: { channel: "safety", safety: true, canWait: false, category: "party" },
  /** O-88: someone's estimate passed 2.0 g/L. */
  danger: { channel: "safety", safety: true, canWait: false, category: "party" },
  /** N-36 */
  unwell: { channel: "safety", safety: true, canWait: false, category: "party" },
  /** N-25: to the person, once the night is over: are you home? */
  homeCheck: { channel: "safety", safety: true, canWait: false, category: "home" },
  /** N-25: to the crew, a while later: who has not said they are home. */
  notHome: { channel: "safety", safety: true, canWait: false, category: "party" },
  /** SEC-07 */
  newDevice: { channel: "account", safety: true, canWait: false, category: null },
  /** MSG-04: never the content, never the sender's words. */
  chatMessage: { channel: "messages", safety: false, canWait: true, category: null },
} as const satisfies Record<string, KindSpec>;

/** About one moment of one night: a day later there is nothing left to do or to check. */
export const PASSING_KINDS = ["crewNearby", "gathering", "partyStarted", "partySoon", "closingSoon", "confirmDrink", "missionsOpen", "missionClaim", "moveOn", "overtaken", "quietMember", "danger", "unwell", "homeCheck", "notHome"] as const satisfies readonly (keyof typeof KINDS)[];

export type NotificationKind = keyof typeof KINDS;
export const KIND_NAMES = Object.keys(KINDS) as NotificationKind[];

export function isKind(value: string): value is NotificationKind {
  return Object.hasOwn(KINDS, value);
}
