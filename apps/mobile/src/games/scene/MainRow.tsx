import { useGameT } from "../i18n";
import type { Payer } from "../ui/penalties";
import { DOCK_WIDTH, DockRow, secondaryWidth, SinkButton } from "./Dock";
import type { Scene } from "./useScene";

interface Props {
  scene: Scene;
  label: string;
  onPress: () => void;
  /** What the button does right now: a touch that began on another step was meant for that one. */
  step: string;
  /** Something is counting down, or nothing is chosen yet. */
  waiting?: boolean;
  /** Another choice, on the left. */
  second?: { label: string; onPress: () => void; accessibilityLabel?: string } | null;
  /** The only one who pays: their forfeit is one tap away, beside the way on. */
  payer?: Payer | undefined;
}

/** The buttons of a scene: one main one, and at most one other. */
export function MainRow({ scene, label, onPress, step, waiting = false, second = null, payer }: Props) {
  const g = useGameT();
  const { frame, drunk, lock, act } = scene;
  const offer = payer && (payer.draw ?? payer.swap);
  const side =
    second ??
    (payer && offer
      ? { label: g.t(payer.draw ? "penalty.drawForfeit" : "penalty.otherOne"), accessibilityLabel: g.t(payer.draw ? "penalty.drawForfeitFor" : "penalty.anotherFor", { name: payer.player.name }), onPress: act(offer, 400) }
      : null);
  const room = Math.min(frame.width, DOCK_WIDTH) - 32 - 26;
  const button = { height: frame.button, big: drunk, held: lock.locked || waiting, waiting, step };
  return (
    <DockRow>
      {side ? <SinkButton {...button} waiting={false} held={lock.locked} kind="secondary" label={side.label} accessibilityLabel={side.accessibilityLabel} room={room} onPress={side.onPress} /> : null}
      <SinkButton {...button} label={label} room={room - (side ? 12 + secondaryWidth(side.label, drunk) : 0)} onPress={onPress} />
    </DockRow>
  );
}
