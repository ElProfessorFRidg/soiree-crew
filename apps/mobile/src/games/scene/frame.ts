export const HEADER_HEIGHT = 44;
/** On a tablet the buttons stay under a thumb instead of crossing the screen. */
export const DOCK_WIDTH = 620;
/** The line under the main button. */
export const DOCK_LINE = 44;

/** What every scene shares: a header on the drawing, a dock under it, the drawing in between. */
export interface SceneFrame {
  width: number;
  height: number;
  headTop: number;
  /** Bottom of the header: the drawing starts here. */
  head: number;
  /** Under the thumb line, the home indicator. */
  bottom: number;
  padding: number;
  button: number;
  dock: number;
  /** Top of the dock: the drawing ends here. */
  base: number;
  /** Height of the drawing. */
  room: number;
  low: boolean;
  /** A phone held sideways: things stand side by side. */
  wide: boolean;
  /** Above 1 on a tablet, where the same drawing has more air. */
  scale: number;
}

export function sceneFrame({ width, height, top, bottom: under, drunk }: { width: number; height: number; top: number; bottom: number; drunk: boolean }): SceneFrame {
  const low = height < 700;
  const wide = height < 520 && width > height;
  const headTop = Math.max(top, low ? 0 : 8);
  const head = headTop + HEADER_HEIGHT;
  const padding = low ? 12 : 16;
  const bottom = Math.max(under, low ? 2 : 8);
  const button = wide ? 56 : drunk ? 96 : 64;
  const dock = wide ? padding + button + 10 + bottom : padding + button + 4 + DOCK_LINE + bottom;
  const base = height - dock;
  const scale = wide ? 0.8 : width >= 600 ? Math.min(1.9, width / 390, (base - head) / 560) : low ? 0.88 : 1;
  return { width, height, headTop, head, bottom, padding, button, dock, base, room: base - head, low, wide, scale };
}
