import { avatarColor } from "@crew/design-tokens";
import { othersHere } from "@/map/whereTo";
import type { VenueSummary } from "@/server/venueData";
import { initials } from "@/ui/pure/initials";

// Apple's balloons carry a white symbol or white initials on one flat colour, with the title under them.

/** The same hue, deep enough for white on it: our colours for people are pastels. */
export function deepTint(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const spread = max - min;
  const hue = spread === 0 ? 0 : max === r ? ((g - b) / spread + 6) % 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
  // A near-grey stays quiet, a colour gets its strength back.
  const saturation = spread < 0.12 ? 0.14 : 0.62;
  const lightness = 0.38;
  const channel = (n: number) => {
    const k = (n + hue * 2) % 12;
    const value = lightness - saturation * Math.min(lightness, 1 - lightness) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

const SYMBOLS: Record<VenueSummary["kind"], string> = { bar: "wineglass.fill", club: "music.note", spot: "mappin", home: "house.fill" };
/** Never visited (TER-08), known to the crew, people there now, happy hour now. */
const TINTS = { fog: "#5E6B67", known: "#2F7BB0", live: "#2E8B57", happy: "#C4720A" } as const;

export interface ApplePin {
  title: string;
  tintColor: string;
  systemImage?: string;
  monogram?: string;
}

/** What a venue looks like on Apple's map: its boss first, then what is going on there. */
export function applePin(venue: VenueSummary): ApplePin {
  const others = othersHere(venue);
  const title = others > 0 ? `${venue.name} · ${others}` : venue.name;
  if (venue.bossId && venue.bossName) return { title, monogram: initials(venue.bossName), tintColor: deepTint(avatarColor(venue.bossId)) };
  const tintColor = venue.happyNow ? TINTS.happy : others > 0 ? TINTS.live : venue.explored ? TINTS.known : TINTS.fog;
  return { title, systemImage: SYMBOLS[venue.kind], tintColor };
}
