import type { ProfileDraft } from "@/profile/ProfileFields";
import type { Audience, VisibilityKey } from "./visibility";

// O-01 to O-05, PREF-02, PROF-01, PROF-02: which arrival steps a person sees, in which order. Kept free
// of React so the order, the progress count and the way back are tested on their own.

export type Step =
  | "welcome"
  | "account"
  | "back"
  | "photo"
  | "consent"
  | "bac"
  | VisibilityKey
  | "crew"
  | "notifications"
  | "closing";

/** Steps older versions had: a draft left on one of them goes on from where it stood. */
type FormerStep = "birth" | "region" | "location";

export type PermissionAnswer = "granted" | "skipped";

/** What the arrival flow keeps between launches: every answer is written as it is given. */
export interface OnboardingDraft {
  step: Step | FormerStep;
  /** The account existed before this phone: nothing it already knows is asked again. */
  existing?: boolean;
  /** Came with an invite, or back to crews: the crew step has nothing left to ask. */
  hasCrew?: boolean;
  /** The account form opens on a new account or on "J'ai déjà un compte". */
  accountMode: "create" | "signin";
  /** The account step was opened at least once, so it counts in the progress. */
  accountVisited: boolean;
  health: boolean;
  /** "Continuer sans calcul de taux": no body data, no profile step. */
  skippedHealth: boolean;
  consentAt: number | null;
  profile: ProfileDraft;
  /** A value of `profile` was changed by hand; missing in the drafts of older versions. */
  profileEdited?: boolean;
  /** Date of birth as YYYY-MM-DD; only the age is ever shown. */
  birthDate: string | null;
  /** The profile photo, a small JPEG as a data address, kept on this phone. */
  photo: string | null;
  /** The photo is on the server too; false until it was sent (it needs an account). */
  photoSent: boolean;
  /** Picked under "your crew and friends see it"; a photo picked before that wording stays private. */
  photoShown?: boolean;
  /** The audience chosen on each visibility screen; missing means not answered yet. */
  visibility: Partial<Record<VisibilityKey, Audience>>;
  permissions: Partial<Record<"notifications" | "location", PermissionAnswer>>;
  /** What was typed in the account form, all but the password, so a closed app does not lose it. */
  account?: AccountDraft;
  savedAt: number;
}

export interface AccountDraft {
  firstName: string;
  username: string;
  email: string;
  birthDate: string | null;
}

/** First days on the Party screen: the checklist, the settings card and what ticks them. */
export interface FirstRun {
  /** On once the new arrival flow was finished; older installs never see the cards. */
  active: boolean;
  /** Cards closed by hand. */
  dismissed: FirstRunCard[];
  invitedAt: number | null;
  playedAt: number | null;
}

export type FirstRunCard = "settings" | "checklist" | "preview" | "notifications";

export interface FlowContext {
  signedIn: boolean;
  accountVisited: boolean;
  /** The account existed before this phone. */
  existing?: boolean;
  hasCrew?: boolean;
  health: boolean;
  /** An invite link brought them here. Without one nobody is asked for a crew: a night works on its own. */
  invited: boolean;
  /** A browser tab cannot send local reminders, so the web has no notifications step. */
  notificationsSupported: boolean;
  /** The phone's own question was answered already, either way: asking again changes nothing. */
  notificationsAnswered?: boolean;
}

/** The visibility screens, in the order they come. They need an account: the server keeps what was chosen. */
export const VISIBILITY_STEPS: readonly VisibilityKey[] = ["venues", "titles", "badges", "find", "presence"];

/**
 * The steps actually shown, welcome first. Country, units and currency are read from the phone and
 * corrected from the Party screen; the position is asked at the first check-in, where it is used.
 */
export function visibleSteps(context: FlowContext): Step[] {
  const steps: Step[] = ["welcome"];
  // The date of birth is asked inside the account form, only when an account is created: a guest or someone signing in is never asked.
  if (context.accountVisited || context.existing) steps.push("account");
  const reminders = context.notificationsSupported && !context.notificationsAnswered;
  if (context.existing) {
    // Photo, consent, weight and privacy choices are the account's: asking again would write over them.
    steps.push("back");
    if (context.invited && !context.hasCrew) steps.push("crew");
    if (reminders) steps.push("notifications");
    return steps;
  }
  steps.push("photo", "consent");
  if (context.health) steps.push("bac");
  if (context.signedIn) steps.push(...VISIBILITY_STEPS);
  if (context.signedIn && context.invited && !context.hasCrew) steps.push("crew");
  if (reminders) steps.push("notifications");
  steps.push("closing");
  return steps;
}

/**
 * Where a draft opens again. A step that is no longer shown leads to the next one that is: nobody goes
 * back to the welcome because the app was updated, or because an answer came in meanwhile.
 */
export function resumeStep(saved: Step | FormerStep, context: FlowContext): Step {
  const steps = visibleSteps(context);
  if ((steps as string[]).includes(saved)) return saved as Step;
  if (saved === "birth") return context.signedIn ? "photo" : context.accountVisited ? "account" : "welcome";
  const order: (Step | FormerStep)[] = ["account", "back", "photo", "consent", "bac", "region", ...VISIBILITY_STEPS, "crew", "notifications", "location", "closing"];
  const after = order.slice(order.indexOf(saved) + 1);
  return steps.find((step) => after.includes(step)) ?? steps[steps.length - 1]!;
}

/** The step after this one, or "done". A step that is no longer shown leads to the one that comes after its place. */
export function nextStep(step: Step, context: FlowContext): Step | "done" {
  const steps = visibleSteps(context);
  const index = steps.indexOf(step);
  if (index === -1) return steps[1] ?? "done";
  return steps[index + 1] ?? "done";
}

export type AccountGap = "birth" | "tooYoung" | "firstName" | "username" | "password";

/** The first thing the new-account form still needs, in the order it is filled; null when it can be sent. */
export function accountGap(form: { birthDate: string | null; firstName: string; usernameOk: boolean; passwordOk: boolean }, minAge: number, now: number): AccountGap | null {
  if (form.birthDate === null) return "birth";
  if ((ageFromBirthDate(form.birthDate, now) ?? 0) < minAge) return "tooYoung";
  if (!form.firstName.trim()) return "firstName";
  if (!form.usernameOk) return "username";
  return form.passwordOk ? null : "password";
}

/** The way back skips the account form once the account exists: there is nothing left to fill. */
export function previousStep(step: Step, context: FlowContext): Step | null {
  const steps = visibleSteps(context).filter((s) => s === step || s !== "account" || !context.signedIn);
  const index = steps.indexOf(step);
  return index > 0 ? (steps[index - 1] ?? null) : null;
}

/** Progress after the welcome screen: "step n of total", counting only the steps shown. */
export function progress(step: Step, context: FlowContext): { index: number; total: number } {
  const steps = visibleSteps(context).slice(1);
  return { index: Math.max(0, steps.indexOf(step)), total: steps.length };
}

/** Legal drinking age of the country picked for the legal limit (O-02, decision D-04). */
export function legalAge(country: string): number {
  return country.startsWith("US") ? 21 : 18;
}

/** The age on the day `now`, from a YYYY-MM-DD date; null when the text is not a real date. */
export function ageFromBirthDate(birthDate: string, now: number): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  const today = new Date(now);
  const before = today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d);
  return today.getUTCFullYear() - y - (before ? 1 : 0);
}

export function birthDateText(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function freshDraft(profile: ProfileDraft, health: boolean): OnboardingDraft {
  return {
    step: "welcome",
    accountMode: "create",
    accountVisited: false,
    health,
    skippedHealth: false,
    consentAt: null,
    profile,
    birthDate: null,
    photo: null,
    photoSent: false,
    visibility: {},
    permissions: {},
    savedAt: Date.now(),
  };
}

/**
 * What the body step shows. The draft may be older than the sign-in that brought the account's
 * profile: it only wins once someone changed it.
 */
export function bodyDraft(draft: Pick<OnboardingDraft, "profile" | "profileEdited">, stored: ProfileDraft | null): ProfileDraft {
  return draft.profileEdited || !stored ? draft.profile : stored;
}

export interface ChecklistState {
  hasLogged: boolean;
  invited: boolean;
  played: boolean;
  /** The account has a way back in. Null without an account, or while its server has not said. */
  canReturn: boolean | null;
}

/** The first-run checklist goes once every item is ticked; it never comes back. */
export function checklistDone(state: ChecklistState): boolean {
  return state.hasLogged && state.invited && state.played && state.canReturn !== false;
}
