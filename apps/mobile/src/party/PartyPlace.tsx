import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { duration } from "@crew/design-tokens";
import { useCrewNames } from "@/crew/names";
import { usePeople } from "./people";
import { useT, type Translator } from "@/i18n";
import type { PlaceGuess } from "@/location/guessPlace";
import { rememberHome } from "@/location/homePlace";
import { useWhere } from "@/location/useWhere";
import { setPartyPlace, type Party, type PartyPlace, type PlaceChoice } from "@/server/crewData";
import { showFailure } from "@/server/errors";
import { useSession } from "@/server/session";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { Chip, Panel } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { ScalePressable } from "@/ui/Pressable";
import { Text } from "@/ui/Text";

/** The guess as an answer: what it would say about the party. */
export function choiceOf(guess: PlaceGuess | null, me: string | undefined): PlaceChoice | null {
  if (!guess) return null;
  if (guess.kind === "venue") return { kind: "venue", venueId: guess.venueId };
  return { kind: "home", hostId: guess.kind === "me" ? (me ?? null) : null };
}

export const placeText = (place: PartyPlace, me: string | undefined, i18n: Translator): string => {
  if (place.kind === "outside") return i18n.t("partyPlace.outside");
  if (place.kind === "venue") return place.name ?? i18n.t("partyPlace.inBar");
  if (place.hostId && place.hostId === me) return i18n.t("partyPlace.yours");
  return place.name ? i18n.t("partyPlace.at", { name: place.name }) : i18n.t("partyPlace.someone");
};

const placeIcon = (kind: PartyPlace["kind"]) => (kind === "venue" ? "pin" : kind === "home" ? "home" : "moon");

/** The bars around, home, someone's place, outside. Choosing "Chez moi" teaches this phone where home is. */
export function PlaceChips({
  crewId,
  partyId,
  value,
  near,
  extra,
  canName = true,
  onChange,
}: {
  crewId: string | undefined;
  /** Without a crew, whose place it is comes from who is there. */
  partyId?: string;
  value: PlaceChoice | null;
  near: readonly PlaceGuess[];
  /** Bars worth offering besides the ones around: the party's own, the crew's usual one. */
  extra?: readonly { id: string; name: string }[];
  /** Whose home it is can be said by the crew or by whoever launched the party, not by a guest. */
  canName?: boolean;
  onChange: (choice: PlaceChoice) => void;
}) {
  const i18n = useT();
  const me = useSession((state) => state.session?.userId);
  const people = usePeople(crewId, partyId);
  const crewName = useCrewNames(crewId);
  const bars = new Map([...near.flatMap((p) => (p.kind === "venue" ? [[p.venueId, p.name] as const] : [])), ...(extra ?? []).map((v) => [v.id, v.name] as const)]);
  const mine = value?.kind === "home" && value.hostId === me;
  const theirs = value?.kind === "home" && !mine;
  const home = <Chip label={i18n.t("partyPlace.mine")} icon="home" selected={mine} onPress={() => onChange({ kind: "home", hostId: me ?? null })} />;
  // What the phone recognised comes first, never already chosen.
  const homeFirst = near[0]?.kind === "me";
  return (
    <>
      <View style={styles.chips}>
        {homeFirst ? home : null}
        {[...bars].map(([id, name]) => (
          <Chip key={id} label={name} icon="pin" selected={value?.kind === "venue" && value.venueId === id} onPress={() => onChange({ kind: "venue", venueId: id })} />
        ))}
        {/* No bar of ours around: saying "a bar" is enough, naming it is never required. */}
        {bars.size === 0 ? <Chip label={i18n.t("partyPlace.bar")} icon="pin" selected={value?.kind === "venue"} onPress={() => onChange({ kind: "venue", venueId: null })} /> : null}
        {homeFirst ? null : home}
        <Chip label={i18n.t("partyPlace.someone")} icon="users" selected={theirs} onPress={() => onChange({ kind: "home", hostId: null })} />
        <Chip label={i18n.t("partyPlace.outside")} icon="moon" selected={value?.kind === "outside"} onPress={() => onChange({ kind: "outside" })} />
      </View>
      {theirs && canName ? (
        <View style={styles.chips}>
          {people
            .filter((m) => m.id !== me)
            .map((m) => (
              <Chip
                key={m.id}
                label={i18n.t("partyPlace.at", { name: crewName(m.id, m.displayName) })}
                selected={value.hostId === m.id}
                onPress={() => onChange({ kind: "home", hostId: value.hostId === m.id ? null : m.id })}
              />
            ))}
        </View>
      ) : null}
    </>
  );
}

/**
 * Where this party is. The phone may recognise the place and offer it; the crew only learns it once
 * someone going taps it, because a place says where people are.
 */
export function PartyPlaceRow({ party }: { party: Party }) {
  const i18n = useT();
  const theme = useTheme();
  const me = useSession((state) => state.session?.userId);
  const [open, setOpen] = useState(false);
  const canSay = party.live && party.myResponse === "going" && (!party.guest || party.withoutCrew === true);
  const { near, guess, here } = useWhere(party.guest || party.withoutCrew ? undefined : party.crewId, canSay);
  const place = party.place;
  // A server from before this feature says nothing about places.
  if (place === undefined || (!place && !canSay)) return null;

  const canName = !party.guest || party.createdBy === me;

  const say = (choice: PlaceChoice, done = true) => {
    if (done) setOpen(false);
    if (choice.kind === "home" && choice.hostId === me && here) void rememberHome(here);
    void setPartyPlace(party.id, choice).catch(showFailure(i18n));
  };
  // Someone's place is too vague to offer. At home while the party is elsewhere: I left, it did not move.
  const offered = guess && guess.kind !== "friend" && !(guess.kind === "me" && place) && !(guess.kind === "venue" && guess.venueId === place?.venueId) ? guess : null;
  const current: PlaceChoice | null = !place ? null : place.kind === "venue" ? { kind: "venue", venueId: place.venueId } : place.kind === "home" ? { kind: "home", hostId: place.hostId } : { kind: "outside" };

  if (!canSay && place)
    return (
      <View style={styles.row}>
        <Icon name={placeIcon(place.kind)} color={theme.textMuted} />
        <Text style={styles.flex}>{placeText(place, me, i18n)}</Text>
      </View>
    );
  return (
    <Panel>
      <ScalePressable
        pressedScale={0.99}
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={place ? `${i18n.t("partyPlace.where")} ${placeText(place, me, i18n)}` : i18n.t("partyPlace.where")}
        style={styles.row}
      >
        <Icon name={place ? placeIcon(place.kind) : "pin"} color={theme.textMuted} />
        <Text variant="h3" style={styles.flex}>
          {place ? placeText(place, me, i18n) : i18n.t("partyPlace.where")}
        </Text>
        <Icon name={open ? "arrowup" : "arrowdn"} color={theme.textMuted} />
      </ScalePressable>
      {offered && !open ? (
        <Button
          label={offered.kind === "venue" ? offered.name : i18n.t("partyPlace.mine")}
          icon={offered.kind === "venue" ? "pin" : "home"}
          variant="secondary"
          height={48}
          onPress={() => say(choiceOf(offered, me)!)}
        />
      ) : null}
      {open ? (
        <Animated.View entering={FadeIn.duration(duration.enter)} style={styles.list}>
          <PlaceChips
            crewId={party.crewId}
            partyId={party.id}
            value={current}
            near={near}
            canName={canName}
            {...(place?.kind === "venue" && place.venueId ? { extra: [{ id: place.venueId, name: place.name ?? "" }] } : {})}
            // Whose home comes right after "Chez quelqu'un": the list stays open for it.
            onChange={(choice) => say(choice, !(canName && choice.kind === "home" && choice.hostId === null))}
          />
        </Animated.View>
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  list: { gap: 12 },
  flex: { flex: 1 },
});
