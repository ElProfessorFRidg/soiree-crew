import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Bracket } from "@crew/games";
import { palette } from "@crew/design-tokens";
import { tonesOf, type PersonTones } from "@/games/scene/colours";

/** O-92: a draw is for tonight. The next evening starts with an empty page. */
const KEPT_MS = 14 * 3_600_000;

interface TeamsState {
  /** How many teams were asked for; null until someone touches it, then the table decides. */
  count: number | null;
  /** Names, not accounts: guests play too, and nothing here leaves the phone. */
  teams: string[][];
  bracket: Bracket | null;
  at: number;
}

export const NO_TEAMS: TeamsState = { count: null, teams: [], bracket: null, at: 0 };

export const useTeams = create<TeamsState>()(
  persist((): TeamsState => NO_TEAMS, { name: "teams-v1", storage: createJSONStorage(() => AsyncStorage) }),
);

/** Last night's teams are cleared once, when the page opens. */
export function clearOldTeams(now: number): void {
  const { at, teams } = useTeams.getState();
  if (teams.length && now - at > KEPT_MS) useTeams.setState(NO_TEAMS);
}

const EIGHTH: PersonTones = { band: "#C9D86B", wall: "#5B6B14", floor: "#87992F", shade: "#5F6F1A", dock: "#1B2006", edge: "#98A648", deep: "#414D0C" };

/** Two teams for a few, four from eight on; everyone alone is one more tap away. */
export const usualCount = (people: number): number => (people >= 8 ? 4 : 2);

export const TEAM_NAMES = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"] as const;

/** Seven colours for eight teams: the last one is the deep end of the first palette, so no two look alike. */
export const teamTones = (index: number): PersonTones => (index < palette.avatar.length ? tonesOf(palette.avatar[index]!) : EIGHTH);
