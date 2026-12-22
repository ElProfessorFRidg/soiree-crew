import { create } from "zustand";
import { newId } from "@/state/store";
import { ApiError } from "./api";
import { sendSos } from "./radarData";
import { currentFix } from "./venueData";

export interface SosLocation {
  lat: number;
  lng: number;
  accuracy: number;
}

interface SosAlertState {
  /** "nobody": the server found no one to tell. Trying again changes nothing: only a call helps. */
  status: "idle" | "sending" | "sent" | "failed" | "nobody";
  /** The people the server told, by name. */
  reached: string[];
  /** One id per press, the same on every retry of it: the crew is never told twice about one call for help. */
  id: string | null;
  startedAt: number;
  partyId: string | undefined;
  location: SosLocation | null;
}

const IDLE: SosAlertState = { status: "idle", reached: [], id: null, startedAt: 0, partyId: undefined, location: null };

/** N-28: the alert this phone is sending. It outlives the SOS screen, so a failure is seen from anywhere. */
export const useSosAlert = create<SosAlertState>(() => IDLE);

/** Past this, trying again is a new call for help: the crew may have dealt with the first one. */
export const SAME_ALERT_MS = 10 * 60_000;
const LOCATION_WAIT_MS = 4_000;

/** A press on the SOS button is always a new alert. Nothing happens while one is on its way. */
export async function raiseSos(partyId?: string): Promise<void> {
  if (useSosAlert.getState().status === "sending") return;
  await send({ id: newId(), startedAt: Date.now(), partyId, location: null });
}

/** "Réessayer" on a failure: the same alert again, since the first try may have reached the server. */
export async function retrySos(): Promise<void> {
  const { status, id, startedAt, partyId, location } = useSosAlert.getState();
  if (status !== "failed" || !id) return;
  if (Date.now() - startedAt >= SAME_ALERT_MS) return raiseSos(partyId);
  await send({ id, startedAt, partyId, location });
}

async function send(alert: { id: string; startedAt: number; partyId: string | undefined; location: SosLocation | null }): Promise<void> {
  const { id, partyId } = alert;
  useSosAlert.setState({ ...alert, status: "sending", reached: [] });

  // Whatever the location does, the alert leaves: a failed fix is just an alert without a position.
  const found = await Promise.race([currentFix(null), new Promise<null>((resolve) => setTimeout(() => resolve(null), LOCATION_WAIT_MS))]).catch(() => null);
  // Closed meanwhile: the account changed on this phone.
  if (useSosAlert.getState().id !== id) return;
  if (found?.ok) useSosAlert.setState({ location: { lat: found.fix.lat, lng: found.fix.lng, accuracy: found.fix.accuracy } });
  const { location } = useSosAlert.getState();
  // Saying "sent" when nothing left would be the worst lie in the app (ADP-09): no alert created means nobody was told.
  const outcome = await sendSos({ id, ...(partyId ? { partyId } : {}), ...(location ? { location } : {}) }).then(
    ({ ids, reached = [] }): Pick<SosAlertState, "status" | "reached"> => ({ status: ids.length ? "sent" : "nobody", reached }),
    (error: unknown): Pick<SosAlertState, "status" | "reached"> => ({ status: error instanceof ApiError && error.failure.kind === "http" && error.failure.code === "nobody_to_alert" ? "nobody" : "failed", reached: [] }),
  );
  if (useSosAlert.getState().id === id) useSosAlert.setState(outcome);
}

export function closeSosAlert(): void {
  useSosAlert.setState(IDLE);
}
