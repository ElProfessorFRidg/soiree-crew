import { avatarColor, palette } from "@crew/design-tokens";

/** One person's colours in a game scene: the ground, the band with their name, the dock. */
export interface PersonTones {
  /** Their colour across the app. */
  band: string;
  wall: string;
  floor: string;
  shade: string;
  /** Darkest tone, under the buttons. */
  dock: string;
}

const TONES: Record<string, Omit<PersonTones, "band">> = {
  "#9BD8A8": { wall: "#2A7A52", floor: "#48A371", shade: "#2F7F56", dock: "#0F2A1E" },
  "#8CCBEA": { wall: "#1F6A96", floor: "#3C97C6", shade: "#25719A", dock: "#0A2536" },
  "#F2C6A0": { wall: "#9A5A30", floor: "#CC8450", shade: "#9C5E33", dock: "#2D180B" },
  "#D6C8F2": { wall: "#6750A4", floor: "#8A7AB8", shade: "#6A54A4", dock: "#1D1435" },
  "#FF9C8A": { wall: "#A63A5B", floor: "#D9627C", shade: "#A84360", dock: "#330F1D" },
  "#F4B33D": { wall: "#96600C", floor: "#C98A1C", shade: "#94640F", dock: "#2A1A03" },
  "#E8E3D2": { wall: "#7A6A2E", floor: "#A99850", shade: "#7D7036", dock: "#231E0A" },
};

const known = new Map<string, PersonTones>();

/** One object per colour: the drawings that take it are memoised. */
export function personTones(personId: string): PersonTones {
  const band = avatarColor(personId);
  let tones = known.get(band);
  if (!tones) {
    tones = { band, ...(TONES[band.toUpperCase()] ?? TONES["#E8E3D2"]!) };
    known.set(band, tones);
  }
  return tones;
}

/** The colours of the drawings: the same in the light and the dark theme, a game is one poster. */
export const paint = {
  ink: "#0F1413",
  cream: palette.dark.text,
  amber: palette.accent.amber,
  amberEdge: "#A86F12",
  coral: "#FF7A66",
  /** The number on a penalty slip. */
  red: "#B5382A",
  slate: "#46554F",
  slateEdge: "#2B3632",
  softCream: "#D9D5C6",
} as const;
