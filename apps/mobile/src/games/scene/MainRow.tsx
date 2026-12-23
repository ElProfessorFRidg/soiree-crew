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
  // Each touch here changes what the button does: it takes a new one, a good moment later. Once the swap is
  // spent it stays, dead, so that the way on never grows under the finger that was asking for another forfeit.
  const side =
    second ??
    (payer && (offer || payer.forfeit)
      ? { label: g.t(payer.draw ? "penalty.drawForfeit" : "penalty.otherOne"), accessibilityLabel: payer.player.name ? g.t(payer.draw ? "penalty.drawForfeitFor" : "penalty.anotherFor", { name: payer.player.name }) : undefined, onPress: offer ? act(offer) : () => undefined }
      : null);
  const room = Math.min(frame.width, DOCK_WIDTH) - 32 - 26;
  const button = { height: frame.button, big: drunk, held: lock.locked || waiting, waiting, step };
  return (
    <DockRow>
      {side ? <SinkButton {...button} step={payer ? `${step}-${payer.draw ? "draw" : "swap"}` : step} waiting={!second && !offer} held={lock.locked || (!second && !offer)} kind="secondary" label={side.label} accessibilityLabel={side.accessibilityLabel} room={room} onPress={side.onPress} /> : null}
      <SinkButton {...button} label={label} room={room - (side ? 12 + secondaryWidth(side.label, drunk) : 0)} onPress={onPress} />
    </DockRow>
  );
}
