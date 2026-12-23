import type { PollSlot } from "@/server/pollData";

export const isOver = (slot: Pick<PollSlot, "endsAt">, now: number): boolean => slot.endsAt <= now;

const yesCount = (slot: PollSlot) => slot.answers.filter((a) => a.answer === "yes").length;

/** The night that is clearly ahead: more yes than any other. Nothing to push before the crew has leaned one way. */
export function leadingSlot(slots: readonly PollSlot[], now: number): PollSlot | null {
  const best = bestSlot(slots, now);
  return best && slots.every((s) => s === best || isOver(s, now) || yesCount(s) < yesCount(best)) && yesCount(best) > 1 ? best : null;
}

/** The night most people said yes to among those still ahead, the soonest of two equal ones. */
export function bestSlot(slots: readonly PollSlot[], now: number): PollSlot | null {
  return slots.filter((s) => !isOver(s, now)).sort((a, b) => yesCount(b) - yesCount(a) || a.startsAt - b.startsAt)[0] ?? null;
}
