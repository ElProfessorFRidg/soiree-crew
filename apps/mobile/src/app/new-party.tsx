import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { duration, space } from "@crew/design-tokens";
import type { AccountMode } from "@/crew/AccountForm";
import { Field } from "@/crew/Field";
import { moodIcon } from "@/crew/moods";
import { useT } from "@/i18n";
import { formatClock } from "@/i18n/format";
import { haptic } from "@/motion/haptics";
import { useTheme } from "@/theme";
import { rememberHome } from "@/location/homePlace";
import { useWhere } from "@/location/useWhere";
import { AccountStep } from "@/onboarding/AccountStep";
import { PlaceChips } from "@/party/PartyPlace";
import { ApiError } from "@/server/api";
import { createParty, fetchHabits, useCrewData, type CrewHabits, type PartyMood, type PlaceChoice } from "@/server/crewData";
import { useSession } from "@/server/session";
import { linkCallToParty } from "@/server/radarData";
import { useAppStore } from "@/state/store";
import { Button } from "@/ui/Button";
import { Chip, Panel, Row, Segmented } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { Screen } from "@/ui/Screen";
import { hasNativeTimePicker, TimePicker } from "@/ui/native/TimePicker";
import { Stepper } from "@/ui/Stepper";
import { Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";
import { useDraft } from "@/state/drafts";
import { useFormId } from "@/state/formId";
import { failureMessage } from "@/server/errors";

const MOODS: readonly PartyMood[] = ["party", "home", "apero", "dinner", "games", "movie", "birthday", "champagne", "sunset", "costume", "wine", "fire", "night", "tropical"];
const STEP_MIN = 30;
const DAY_MS = 86_400_000;

/**
 * The wheel gives a clock time; the party counts minutes from the day it starts, past 24 h after
 * midnight. A time earlier than `from` is the next morning. Snapped to the stepper's step.
 */
function pickedMinutes(at: number, from: number): number {
  const picked = new Date(at);
  let minutes = picked.getHours() * 60 + picked.getMinutes();
  while (minutes < from) minutes += 24 * 60;
  if (minutes - 24 * 60 >= from) minutes -= 24 * 60;
  return Math.round(minutes / STEP_MIN) * STEP_MIN;
}

function atMinutes(dayStart: Date, minutes: number): number {
  const date = new Date(dayStart);
  date.setHours(0, minutes, 0, 0);
  return date.getTime();
}

export default function NewPartyScreen() {
  const i18n = useT();
  const crews = useCrewData((state) => state.crews);
  // QOL-21: a birthday reminder opens this screen with the name, the mood and the day filled in.
  const params = useLocalSearchParams<{ outCallId?: string; crewId?: string; name?: string; mood?: string; date?: string }>();
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const boundary = useAppStore((state) => state.preferences.dayBoundaryHour);
  // QOL-02: before the day boundary, "tonight" is the night already under way.
  const [nightBase] = useState(() => {
    const d = new Date();
    if (d.getHours() < boundary) d.setDate(d.getDate() - 1);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  });
  const minutesNow = Math.floor((Date.now() - nightBase) / 60_000);
  // Null: the party has no crew, people come in with its code.
  const [pickedCrew, setPickedCrew] = useState<string | null | undefined>(params.crewId);
  // Several crews: the one of my last night, since launching a party tells everyone in it.
  const parties = useCrewData((state) => state.parties);
  const usual = [...parties].sort((a, b) => b.startsAt - a.startsAt).find((p) => crews.some((c) => c.id === p.crewId))?.crewId ?? crews[0]?.id;
  const crewId = (pickedCrew === undefined ? usual : pickedCrew) ?? undefined;
  const [accountMode, setAccountMode] = useState<AccountMode>("create");
  const [pickedMood, setMood] = useState<PartyMood | null>(() => ((MOODS as readonly string[]).includes(params.mood ?? "") ? (params.mood as PartyMood) : null));
  const [name, setName, clearName] = useDraft("new-party:name", params.name ?? "");
  const [kind, setKind] = useState<"party" | "trip">("party");
  const [dayOffset, setDayOffset] = useState(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.date ?? "");
    if (!match) return 0;
    const offset = Math.round((new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime() - nightBase) / DAY_MS);
    // Only the seven days the picker offers.
    return Math.min(6, Math.max(0, offset));
  });
  // Minutes after midnight of the start day; the end may run past midnight.
  // A party created during the night starts now, rounded down to the half hour.
  const [start, setStart] = useState(() => (minutesNow > 21 * 60 ? Math.floor(minutesNow / STEP_MIN) * STEP_MIN : 21 * 60));
  const [end, setEnd] = useState(() => Math.max(27 * 60, Math.ceil((minutesNow + 3 * 60) / STEP_MIN) * STEP_MIN));
  const [tripDays, setTripDays] = useState(2);
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(false);
  const [partyId] = useFormId();
  // QOL-16: what this crew's nights usually look like, until the user sets things by hand.
  const [habits, setHabits] = useState<CrewHabits | null>(null);
  const [endTouched, setEndTouched] = useState(false);
  useEffect(() => {
    setHabits(null);
    if (!crewId) return;
    let cancelled = false;
    void fetchHabits(crewId)
      .then((found) => {
        if (cancelled) return;
        setHabits(found);
        const usual = found.endMinutes;
        if (!endTouched && usual !== null) setEnd((current) => (usual > start && usual <= start + 16 * 60 ? usual : current));
      })
      .catch(() => setHabits(null));
    return () => {
      cancelled = true;
    };
    // Only a new crew asks again; the start time does not.
  }, [crewId]);

  const day = useMemo(() => {
    const d = new Date(nightBase);
    d.setDate(d.getDate() + dayOffset);
    return d;
  }, [dayOffset, nightBase]);

  const startsAt = atMinutes(day, start);
  // Where I am says where the party is only when it starts now.
  const startsNow = dayOffset === 0 && startsAt <= Date.now() + STEP_MIN * 60_000;
  const where = useWhere(crewId, startsNow);
  // Offered from where I am, chosen only by a tap: it tells the others where we are.
  const [place, setPlace] = useState<PlaceChoice | null>(null);
  const me = useSession((state) => state.session);
  const crew = crews.find((c) => c.id === crewId);
  const mood = pickedMood ?? (place?.kind === "home" ? "home" : "party");
  const usualBar = habits?.venue ?? null;
  const placeBar = place?.kind === "venue" ? ([usualBar, ...where.near.flatMap((p) => (p.kind === "venue" ? [{ id: p.venueId, name: p.name }] : []))].find((v) => v?.id === place.venueId)?.name ?? null) : null;
  const host = place?.kind === "home" && place.hostId ? (crew?.members.find((m) => m.id === place.hostId)?.displayName ?? null) : null;

  const weekday = new Intl.DateTimeFormat(i18n.locale, { weekday: "long" }).format(day);
  // The crew's usual bar names the party only while nobody said where it is.
  const bar = place ? placeBar : usualBar?.name;
  const autoName = bar ? i18n.t("newParty.autoNameAt", { weekday, venue: bar }) : host ? i18n.t("newParty.autoNameHome", { weekday, name: host }) : i18n.t("newParty.autoName", { weekday });
  const endsAt = kind === "trip" ? atMinutes(new Date(day.getTime() + tripDays * DAY_MS), end - 24 * 60) : atMinutes(day, end);
  const dayChips = Array.from({ length: 7 }, (_, offset) => {
    if (offset === 0) return i18n.t("newParty.today");
    if (offset === 1) return i18n.t("newParty.tomorrow");
    const d = new Date(day.getTime() + (offset - dayOffset) * DAY_MS);
    return new Intl.DateTimeFormat(i18n.locale, { weekday: "short", day: "numeric" }).format(d);
  });

  // The account is asked here, when others come in, and the form opens right behind it.
  if (!me) {
    return (
      <Screen back title={i18n.t("newParty.title")} withToasts>
        <Text>{i18n.t("newParty.accountWhy")}</Text>
        <AccountStep titled={false} mode={accountMode} onModeChange={setAccountMode} birthDate={null} />
      </Screen>
    );
  }

  const shortDay = (at: number) => new Intl.DateTimeFormat(i18n.locale, { weekday: "short", day: "numeric" }).format(new Date(at));
  const clock = (minutes: number) => formatClock(atMinutes(day, minutes), i18n.language, hourCycle);

  return (
    <Screen
      back
      title={i18n.t("newParty.title")}
      withToasts
      footer={
        <Button
          label={i18n.t(startsNow ? "newParty.launch" : "newParty.create")}
          height={56}
          loading={busy}
          onPress={() => {
            setBusy(true);
            if (startsNow && where.here && place?.kind === "home" && place.hostId === me.userId) void rememberHome(where.here);
            createParty({ id: partyId, ...(crewId ? { crewId } : {}), name: name.trim() || autoName, mood, kind, startsAt, endsAt, place })
              .then(async () => {
                // N-03: the call becomes the party, and everyone who said "in" is going.
                if (params.outCallId) await linkCallToParty(params.outCallId, partyId).catch(() => undefined);
                haptic.confirmed();
                clearName();
                router.replace({ pathname: "/live", params: { id: partyId } });
              })
              .catch((error: unknown) => {
                haptic.error();
                showToast({
                  tone: "danger",
                  // A server from before parties without a crew refuses the form without saying why.
                  message: !crewId && error instanceof ApiError && error.failure.kind === "http" && error.failure.status === 400 ? i18n.t("newParty.serverNeedsCrew") : failureMessage(error, i18n),
                });
              })
              .finally(() => setBusy(false));
          }}
        />
      }
    >
      {crews.length ? (
        <Panel>
          <Text variant="label">{i18n.t("newParty.withWho")}</Text>
          <View style={styles.chips}>
            {crews.map((crew) => (
              <Chip
                key={crew.id}
                label={crew.name}
                selected={crew.id === crewId}
                onPress={() => {
                  setPickedCrew(crew.id);
                  // Its bars and its people are another crew's.
                  setPlace(null);
                }}
              />
            ))}
            <Chip
              label={i18n.t("newParty.noCrewChip")}
              icon="qr"
              selected={!crewId}
              onPress={() => {
                setPickedCrew(null);
                setPlace(null);
              }}
            />
          </View>
          {crewId ? null : <Text variant="small">{i18n.t("newParty.noCrewHint")}</Text>}
        </Panel>
      ) : (
        <Text>{i18n.t("newParty.noCrewHint")}</Text>
      )}

      <Panel>
        <Text variant="label">{i18n.t("newParty.place")}</Text>
        <PlaceChips
          crewId={crewId}
          value={place}
          near={where.near}
          {...(usualBar ? { extra: [usualBar] } : {})}
          onChange={setPlace}
        />
      </Panel>

      {/* Who and where is enough to start: the rest has an answer already, one tap away. */}
      <Panel>
        <Row
          title={i18n.t("newParty.summary", { day: dayChips[dayOffset]!, start: clock(start), end: kind === "trip" ? shortDay(endsAt) : clock(end) })}
          subtitle={[name.trim() || autoName, i18n.t(`newParty.moods.${mood}`)].join(", ")}
          leading={<Icon name={moodIcon(mood)} color={theme.textMuted} />}
          trailing={<Icon name={details ? "arrowup" : "arrowdn"} color={theme.textMuted} />}
          expanded={details}
          onPress={() => setDetails(!details)}
          last
        />
      </Panel>

      {details ? (
        <Animated.View entering={FadeIn.duration(duration.enter)} style={styles.details}>
          <Panel>
            <Text variant="label">{i18n.t("newParty.mood")}</Text>
            <View style={styles.chips}>
              {MOODS.map((value) => (
                <Chip
                  key={value}
                  label={i18n.t(`newParty.moods.${value}`)}
                  icon={moodIcon(value)}
                  selected={value === mood}
                  onPress={() => setMood(value)}
                />
              ))}
            </View>
          </Panel>

          <Field label={i18n.t("newParty.name")} placeholder={autoName} value={name} onChangeText={setName} maxLength={60} returnKeyType="done" />

          <Segmented<"party" | "trip">
            accessibilityLabel={i18n.t("newParty.kind")}
            value={kind}
            items={[
              { value: "party", label: i18n.t("newParty.party") },
              { value: "trip", label: i18n.t("newParty.trip") },
            ]}
            onChange={setKind}
          />

          <Panel>
            <Text variant="label">{i18n.t("newParty.day")}</Text>
            <View style={styles.chips}>
              {dayChips.map((label, offset) => (
                <Chip key={label} label={label} selected={offset === dayOffset} onPress={() => setDayOffset(offset)} />
              ))}
            </View>
          </Panel>

          <Panel>
            {hasNativeTimePicker ? (
              <View style={styles.timeRow}>
                <Text variant="label" style={styles.flex}>{i18n.t("newParty.start")}</Text>
                <TimePicker
                  value={atMinutes(day, start)}
                  min={day.getTime()}
                  max={day.getTime() + 2 * DAY_MS}
                  tintColor={theme.amber}
                  onChange={(at) => {
                    haptic.select();
                    setStart(Math.min(Math.max(pickedMinutes(at, 12 * 60), 12 * 60), Math.min(end - STEP_MIN, 30 * 60)));
                  }}
                />
              </View>
            ) : (
              <>
                <Text variant="label">{i18n.t("newParty.start")}</Text>
                <Stepper
                  value={start}
                  min={12 * 60}
                  max={Math.min(end - STEP_MIN, 30 * 60)}
                  step={STEP_MIN}
                  format={clock}
                  onChange={setStart}
                  decreaseLabel={i18n.t("newParty.earlier")}
                  increaseLabel={i18n.t("newParty.later")}
                />
              </>
            )}
            {kind === "trip" ? (
              <>
                <Text variant="label">{i18n.t("newParty.endDay")}</Text>
                <Stepper
                  value={tripDays}
                  min={1}
                  max={9}
                  format={(days) => new Intl.DateTimeFormat(i18n.locale, { weekday: "short", day: "numeric" }).format(new Date(day.getTime() + days * DAY_MS))}
                  onChange={setTripDays}
                  decreaseLabel={i18n.t("newParty.earlier")}
                  increaseLabel={i18n.t("newParty.later")}
                />
              </>
            ) : null}
            {hasNativeTimePicker && kind === "party" ? (
              <View style={styles.timeRow}>
                <Text variant="label" style={styles.flex}>{i18n.t("newParty.end")}</Text>
                <TimePicker
                  value={atMinutes(day, end)}
                  min={day.getTime()}
                  max={day.getTime() + 2 * DAY_MS}
                  tintColor={theme.amber}
                  onChange={(at) => {
                    haptic.select();
                    setEndTouched(true);
                    setEnd(Math.min(Math.max(pickedMinutes(at, start + STEP_MIN), start + STEP_MIN), start + 16 * 60));
                  }}
                />
              </View>
            ) : (
              <>
                <Text variant="label">{i18n.t("newParty.end")}</Text>
                <Stepper
                  value={end}
                  min={start + STEP_MIN}
                  max={start + 16 * 60}
                  step={STEP_MIN}
                  format={clock}
                  onChange={(next) => {
                    setEndTouched(true);
                    setEnd(next);
                  }}
                  decreaseLabel={i18n.t("newParty.earlier")}
                  increaseLabel={i18n.t("newParty.later")}
                />
              </>
            )}
            {habits?.endMinutes != null && kind === "party" ? <Text variant="small">{i18n.t("newParty.usualEnd", { time: clock(habits.endMinutes) })}</Text> : null}
          </Panel>
          {habits?.friends.length ? (
            <Text variant="small">{i18n.t("newParty.usualFriends", { names: habits.friends.map((f) => f.name).join(", ") })}</Text>
          ) : null}
        </Animated.View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  details: { gap: space.sectionGap },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  flex: { flex: 1 },
});
