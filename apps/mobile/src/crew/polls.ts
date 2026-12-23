import type { PollSlot } from "@/server/pollData";

export const isOver = (slot: Pick<PollSlot, "endsAt">, now: number): boolean => slot.endsAt <= now;

const yesCount = (slot: PollSlot) => slot.answers.filter((a) => a.answer === "yes").length;

/** The night most people said yes to among those still ahead, the soonest of two equal ones. */
export function bestSlot(slots: readonly PollSlot[], now: number): PollSlot | null {
  return slots.filter((s) => !isOver(s, now)).sort((a, b) => yesCount(b) - yesCount(a) || a.startsAt - b.startsAt)[0] ?? null;
}
