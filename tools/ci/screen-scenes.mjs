// What CI can photograph: the main screens, the situations people really meet, and what each screen needs to
// show something. plan-screens.mjs picks from it, take-screens.mjs takes the pictures (docs/ALTSTORE.md).

/** Always pictured. The same screens, in the same order, as "Screens on iOS" in build.yml (a test compares them). */
export const BASE = [
  "/", "/crew", "/games", "/bars", "/me", "/settings", "/my-stats", "/add-drink", "/curve", "/limits", "/leaderboard",
  "/history", "/versions", "/profile", "/edit-profile", "/privacy-summary",
];

/** Never pictured, and why. */
export const EXCLUDED = {
  "/operator": "for the server's operators",
  "/reports": "moderation, private to the crew's admins",
  "/diagnostic-log": "technical log",
  "/map-check": "pictured on its own by the iOS job",
  "/quick/[action]": "a shortcut: it acts and closes",
  "/health-consent": "legal text",
  "/server-status": "pictured on its own by the iOS job",
  "/join": "an invite link: it opens another screen",
  "/befriend": "a friend link: it opens another screen",
  "/chat/scan": "needs a camera",
  "/chat/[id]": "needs two phones that exchanged keys",
  "/chat/info": "needs two phones that exchanged keys",
  "/chat/safety": "needs two phones that exchanged keys",
};

/** The situations, with the words of their captions. seed-screens.mjs creates the people in each. */
export const STATES = {
  "first-run": "First launch",
  alone: "Nobody and no crew",
  invited: "Invited to a party that has started",
  "bar-party": "In a live party at a bar",
  "home-party": "Party at my own home",
  "host-party": "Party at someone's home",
  "two-crews": "Two crews",
  "no-crew-party": "Party outside, without a crew",
  "morning-after": "The morning after",
  "keep-group": "The morning after, asked to keep the group",
};
export const DEFAULT_STATE = "bar-party";
/** Pictured last: the clock of the server only goes forward. */
export const NEXT_MORNING = ["morning-after", "keep-group"];

const NO_CREW = "the server cannot hold a party without a crew yet";

/**
 * Pictured every time, one group per situation. `needs` marks what the app may not be able to say yet: the seed
 * tries it on the real server, and the group is skipped with these words as long as the answer is no.
 */
export const SITUATIONS = [
  { state: "bar-party", routes: ["/", "/live", "/bars"] },
  { state: "home-party", routes: ["/", "/live"] },
  { state: "host-party", routes: ["/", "/live"] },
  { state: "no-crew-party", routes: ["/", "/live"], needs: NO_CREW },
  { state: "invited", routes: ["/", "/crew"] },
  { state: "two-crews", routes: ["/", "/crew"] },
  { state: "alone", routes: ["/", "/crew"] },
  { state: "morning-after", routes: ["/", "/morning", "/recap"] },
  { state: "keep-group", routes: ["/crew"], needs: NO_CREW },
];

/** Screens that only make sense in one situation; the others are pictured in DEFAULT_STATE. */
export const STATE_OF = { "/onboarding": "first-run", "/morning": "morning-after", "/recap": "morning-after" };

/** Ids the seed gives. A screen that asks for one of these by name gets it with nothing to add below. */
export const SEEDED = ["crewId", "partyId", "venueId", "poolId", "userId", "drinkId"];

/** What a screen's parameters mean when their name does not say it: "$name" is a seeded id, the rest is used as is. */
export const PARAMS = {
  "/live": { id: "$partyId" },
  "/home": { id: "$partyId" },
  "/recap": { id: "$partyId" },
  "/morning": { id: "$partyId" },
  "/venue": { id: "$venueId" },
  "/pool": { id: "$poolId" },
  "/edit-drink": { id: "$drinkId" },
  "/recipe": { id: "mojito" },
  "/games/[gameId]": { gameId: "neverEver" },
  "/games/play/[gameId]": { gameId: "neverEver" },
};

/**
 * Screens that show something with a profile alone, the only thing the iOS job has: no account, no crew.
 * `store`: may come first in the AltStore source when it changed. Never a screen of settings or about safety, nor
 * one that is mostly empty without friends.
 */
export const ON_ITS_OWN = {
  "/": { store: true },
  "/add-drink": { store: true },
  "/curve": { store: true },
  "/games": { store: true },
  "/my-stats": { store: true },
  "/history": { store: true },
  "/bars": { store: true },
  "/bar": { store: true },
  "/recipe": { store: true },
  "/mixer": { store: true },
  "/games/[gameId]": { store: false },
  "/games/gribouille": { store: false },
  "/onboarding": { store: false },
  "/alibi": { store: false },
  "/estimate": { store: false },
  "/sos": { store: false },
  "/drive-warning": { store: false },
};
