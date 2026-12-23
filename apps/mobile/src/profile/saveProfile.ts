import { useSession } from "@/server/session";
import { useAppStore } from "@/state/store";
import { submit } from "@/sync/engine";
import type { StoredProfile } from "@/sync/types";
import type { ProfileDraft } from "./ProfileFields";

export function draftFromProfile(profile: StoredProfile | null): ProfileDraft {
  return {
    weightKg: profile?.weightKg ?? 70,
    declaredBody: profile?.declaredBody ?? "female",
    heightCm: profile?.heightCm ?? null,
  };
}

/** `edited` is false when the person went on without changing a value. */
export function saveProfile(draft: ProfileDraft, consentAt: number, edited = true): void {
  const { profile: previous, syncCursor, healthWithdrawnAt } = useAppStore.getState();
  const profile: StoredProfile = {
    weightKg: draft.weightKg,
    // "Other" uses the female body model: it gives the higher, safer estimate.
    bodyModel: draft.declaredBody === "male" ? "male" : "female",
    declaredBody: draft.declaredBody,
    // Given again after a withdrawal: a phone whose clock is slow must not date it before.
    healthConsentAt: Math.max(consentAt, (healthWithdrawnAt ?? 0) + 1),
  };
  if (draft.heightCm !== null) profile.heightCm = draft.heightCm;
  // Default values never go over the profile an account may already have: the first sync sends them
  // if it has none (sync/settings.ts).
  if (!edited && syncCursor === null && useSession.getState().session) {
    useAppStore.setState({ profile });
    return;
  }
  submit({ kind: "profile.set", profile, previous });
}
