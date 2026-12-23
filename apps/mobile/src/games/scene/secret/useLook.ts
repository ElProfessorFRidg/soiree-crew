import { useEffect, useRef, useState } from "react";
import { useOnBackground } from "../../hooks";
import { useEvent } from "../useEvent";
import { useTimers } from "../useTimers";

/** Nobody has read a word in less: a phone tapped by reflex is not a secret seen. */
export const A_LOOK = 500;
/** The second touch of a double tap does not shut what the first one opened. */
const SAME = 320;

interface Look {
  /** The secret is on the screen right now. It is written only while this is true. */
  open: boolean;
  shut: () => void;
  press: { onPressIn: () => void; onPressOut: () => void; onPress: () => void };
}

interface Options {
  /** Whose secret it is: another person starts with everything shut. */
  who: string;
  enabled: boolean;
  /** One touch opens and the next one shuts, for a hand that no longer holds still. */
  taps: boolean;
  isLocked: () => boolean;
  /** They have really had it before their eyes. */
  onSeen: () => void;
}

/**
 * A secret on a phone that goes round. A finger opens it, lifting that finger shuts it, and so does
 * everything that takes the eyes away: a sheet, a call, the app switcher.
 */
export function useLook({ who, enabled, taps, isLocked, onSeen }: Options): Look {
  // By name: the frame that changes hands never shows the next person's secret.
  const [shownTo, setShownTo] = useState<string | null>(null);
  const open = enabled && shownTo === who;
  const { after, cancel } = useTimers<"seen">();
  const touched = useRef(-Infinity);
  const since = useRef(0);
  const seen = useEvent(onSeen);
  const shut = useEvent(() => {
    cancel("seen");
    setShownTo(null);
  });
  const show = useEvent(() => {
    if (!enabled || isLocked()) return;
    since.current = Date.now();
    setShownTo(who);
    after("seen", A_LOOK, seen);
  });
  useEffect(() => shut, [who, enabled]);
  useOnBackground(shut);
  const onPressIn = useEvent(() => {
    touched.current = Infinity;
    if (!taps) show();
  });
  const onPressOut = useEvent(() => {
    touched.current = Date.now();
    if (!taps) shut();
  });
  const onPress = useEvent(() => {
    // With no finger just before it, this is a screen reader's double tap.
    if (!taps && Date.now() - touched.current < SAME) return;
    if (!open) show();
    else if (Date.now() - since.current > SAME) shut();
  });
  return { open, shut, press: { onPressIn, onPressOut, onPress } };
}
