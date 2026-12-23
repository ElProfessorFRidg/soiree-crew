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
  /** The band in the shade: one line along the bottom of every board that carries a name. */
  edge: string;
  /** Between the wall and the dock: a shelf, a shadow on the wall. */
  deep: string;
}

const TONES: Record<string, Omit<PersonTones, "band">> = {
  "#9BD8A8": { wall: "#2A7A52", floor: "#48A371", shade: "#2F7F56", dock: "#0F2A1E", edge: "#5FA579", deep: "#1D5A3C" },
  "#8CCBEA": { wall: "#1F6A96", floor: "#3C97C6", shade: "#25719A", dock: "#0A2536", edge: "#4F93B8", deep: "#154C6D" },
  "#F2C6A0": { wall: "#9A5A30", floor: "#CC8450", shade: "#9C5E33", dock: "#2D180B", edge: "#BC7F52", deep: "#74401F" },
  "#D6C8F2": { wall: "#6750A4", floor: "#8A7AB8", shade: "#6A54A4", dock: "#1D1435", edge: "#9784C2", deep: "#4B3A7C" },
  "#FF9C8A": { wall: "#A63A5B", floor: "#D9627C", shade: "#A84360", dock: "#330F1D", edge: "#C95F4D", deep: "#7D2843" },
  "#F4B33D": { wall: "#96600C", floor: "#C98A1C", shade: "#94640F", dock: "#2A1A03", edge: "#B97C17", deep: "#6E4506" },
  "#E8E3D2": { wall: "#7A6A2E", floor: "#A99850", shade: "#7D7036", dock: "#231E0A", edge: "#A9A492", deep: "#5A4E1F" },
};

const known = new Map<string, PersonTones>();

/** One object per colour: the drawings that take it are memoised. */
export const personTones = (personId: string): PersonTones => tonesOf(avatarColor(personId));

export function tonesOf(band: string): PersonTones {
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
  /** Machines and warnings: the rim of the wheel, the horns of a mine. */
  vermilion: "#D9482F",
  vermilionShade: "#A8311F",
  creamShade: "#CFC8B4",
  slate: "#46554F",
  slateEdge: "#2B3632",
  softCream: "#D9D5C6",
} as const;

/** A ground and its dock, for a moment that belongs to nobody in particular. */
export interface GroundTones {
  wall: string;
  dock: string;
  deep: string;
}
export const TABLE: GroundTones = { wall: "#17626A", dock: "#0A2A2F", deep: "#0E4950" };
export const DANGER: GroundTones = { wall: "#96352A", dock: "#35110C", deep: "#6E231B" };
