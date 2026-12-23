import { draftFromProfile } from "@/profile/saveProfile";
import { isOnboarded, useAppStore } from "@/state/store";
import { freshDraft, type AccountDraft, type OnboardingDraft } from "./flow";

/** Somebody waits for this person: the questions of the arrival come later, from the first screen. */
export function skipArrival(): void {
  const state = useAppStore.getState();
  if (isOnboarded(state)) return;
  // Signed in without a draft: the account was there before this phone, its first steps are behind it.
  const existing = state.onboarding?.existing ?? true;
  useAppStore.setState({ onboardedAt: Date.now(), onboarding: null, ...(existing ? {} : { firstRun: { ...state.firstRun, active: true } }) });
}

/** What the code screen learns goes in the same draft as the arrival, which goes on from there and asks nothing twice. */
export function noteArrival(change: Partial<OnboardingDraft>): void {
  const state = useAppStore.getState();
  if (isOnboarded(state)) return;
  useAppStore.setState({ onboarding: { ...freshDraft(draftFromProfile(state.profile), false), ...state.onboarding, ...change, savedAt: Date.now() } });
}

export const noteTyped = (account: AccountDraft) => noteArrival({ account, birthDate: account.birthDate });
