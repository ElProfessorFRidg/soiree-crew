import { useEffect } from "react";
import { nightKey } from "@crew/units";
import { refreshCrewCards, useCrewCards } from "@/games/crewCards";
import { useGameT } from "@/games/i18n";
import { useT } from "@/i18n";
import type { MessageKey } from "@/i18n/types";
import { haptic } from "@/motion/haptics";
import { useAmHome, useLiveParty } from "@/server/crewData";
import { useAppStore } from "@/state/store";
import { Button } from "@/ui/Button";
import { Panel } from "@/ui/controls";
import { Text } from "@/ui/Text";
import { dareOf, dareTime } from "./rules";

/** Dares for a whole evening, in every language: the game decks speak of turns and only two languages. */
const NIGHT_DARES = Array.from({ length: 24 }, (_, i) => `party.nightDare.v${i + 1}` as MessageKey);

/** Cards naming {player} or {other} need the game to fill them in: left out here. */
const standalone = (text: string) => !text.includes("{");

/**
 * JOY-12: a light dare on the Party screen during a party, Normal level only, until it is done.
 * The crew's own approved dares (N-33) share the nights with the app's.
 */
export function DareOfTheNight({ now }: { now: number }) {
  const i18n = useT();
  const live = useLiveParty();
  const home = useAmHome();
  const boundary = useAppStore((state) => state.preferences.dayBoundaryHour);
  const done = useAppStore((state) => state.dareDone);
  const g = useGameT();
  const crewId = live?.party.crewId;
  const cards = useCrewCards((state) => (crewId ? state.byCrew[crewId] : undefined));
  useEffect(() => {
    if (crewId) void refreshCrewCards(crewId).catch(() => undefined);
  }, [crewId]);
  if (!live || !dareTime(live.party.kind, home, new Date(now).getHours(), boundary)) return null;
  const night = nightKey(now, -new Date(now).getTimezoneOffset(), boundary);
  const occasion = `${live.party.id}:${night}`;
  if (done === occasion) return null;
  const own = (cards ?? []).filter((c) => c.status === "approved" && c.kind === "dare" && c.level === "normal" && standalone(c.text)).map((c) => c.text);
  const { dare, ours } = dareOf(own, NIGHT_DARES.map((key) => i18n.t(key)), live.party.crewId, night);
  if (!dare) return null;
  return (
    <Panel>
      <Text variant="label">{i18n.t("party.dareTitle")}</Text>
      <Text variant="h3">{dare}</Text>
      {ours ? <Text variant="small">{i18n.t("party.dareCrewHint")}</Text> : null}
      <Button
        label={g.t("games.truthDare.done")}
        icon="check"
        variant="outline"
        height={44}
        onPress={() => {
          haptic.confirmed();
          useAppStore.setState({ dareDone: occasion });
        }}
      />
    </Panel>
  );
}
