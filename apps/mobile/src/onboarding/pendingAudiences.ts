import { ApiError } from "@/server/api";
import { saveProfile } from "@/server/profileData";
import { useAppStore } from "@/state/store";
import { findableFor, type Audience, type VisibilityKey } from "./visibility";

/** Nobody answered: the choice stands and leaves later. A refusal of the server is final. */
const unreachable = (error: unknown) => error instanceof ApiError && (error.failure.kind !== "http" || error.failure.status >= 500 || error.failure.status === 429);

function send(choices: Partial<Record<VisibilityKey, Audience>>): Promise<unknown> {
  const findable = choices.find ? findableFor(choices.find) : undefined;
  return saveProfile({ audiences: choices, ...(findable ? { findable } : {}) });
}

/**
 * PROF-01: sends one visibility choice. Without network it waits on the phone (sendPendingAudiences) and
 * the arrival goes on: a cellar never locks someone out of the app. Throws only when the server refuses.
 */
export async function chooseAudience(key: VisibilityKey, audience: Audience): Promise<void> {
  try {
    await send({ [key]: audience });
  } catch (error) {
    if (!unreachable(error)) throw error;
    useAppStore.setState((state) => ({ pendingAudiences: { ...state.pendingAudiences, [key]: audience } }));
  }
}

/** Sends the choices made without network, with every catch-up. */
export async function sendPendingAudiences(): Promise<void> {
  const choices = useAppStore.getState().pendingAudiences;
  if (Object.keys(choices).length === 0) return;
  try {
    await send(choices);
  } catch (error) {
    if (unreachable(error)) return;
  }
  // A choice changed while these were leaving stays for the next time.
  useAppStore.setState((state) => ({
    pendingAudiences: Object.fromEntries(Object.entries(state.pendingAudiences).filter(([key, audience]) => choices[key as VisibilityKey] !== audience)),
  }));
}
