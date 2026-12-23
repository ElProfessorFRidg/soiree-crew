import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { duration, space } from "@crew/design-tokens";
import type { AccountMode } from "@/crew/AccountForm";
import { Field } from "@/crew/Field";
import { moodIcon } from "@/crew/moods";
import { useT } from "@/i18n";
import { formatClock } from "@/i18n/format";
import { addDays, atMinutes, pickedMinutes, shiftStart, slotLimits, slotOf, slotTimes, STEP_MIN, TRIP_END_MIN, TRIP_MAX_DAYS, type PartySlot } from "@/party/times";
import { haptic } from "@/motion/haptics";
import { useTheme } from "@/theme";
import { rememberHome } from "@/location/homePlace";
import { useWhere } from "@/location/useWhere";
import { AccountStep } from "@/onboarding/AccountStep";
import { PlaceChips } from "@/party/PartyPlace";
import { liveRoute } from "@/party/rules";
import { ApiError } from "@/server/api";
import { createParty, fetchHabits, moveParty, useCrewData, type CrewHabits, type PartyMood, type PlaceChoice } from "@/server/crewData";
import { useDefaultCrew } from "@/server/defaultCrew";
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
export default function NewPartyScreen() {
  const i18n = useT();
  const theme = useTheme();
  const crews = useCrewData((state) => state.crews);
  // QOL-21: a birthday reminder opens this screen with the name, the mood and the day filled in.
  const params = useLocalSearchParams<{ outCallId?: string; crewId?: string; name?: string; mood?: string; date?: string; partyId?: string }>();
  // O-40: the same form moves a party that has not started yet.
  const moving = useCrewData((state) => (params.partyId ? state.parties.find((p) => p.id === params.partyId) : undefined));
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
  const opensOn = useDefaultCrew(params.crewId);
  // Null: the party has no crew, people come in with its code.
  const [pickedCrew, setPickedCrew] = useState<string | null | undefined>(params.crewId);
  const crewId = (pickedCrew === undefined ? opensOn?.id : pickedCrew) ?? undefined;
  const [accountMode, setAccountMode] = useState<AccountMode>("create");
  const [pickedMood, setMood] = useState<PartyMood | null>(() => ((MOODS as readonly string[]).includes(params.mood ?? "") ? (params.mood as PartyMood) : null));
  const [name, setName, clearName] = useDraft("new-party:name", params.name ?? "");
  const [slot, setSlot] = useState<PartySlot>(() => {
    if (moving) return slotOf(moving);
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.date ?? "");
    const asked = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime() : nightBase;
    // A party created during the night starts now, rounded down to the half hour.
    const tonight = asked <= nightBase;
    const start = tonight && minutesNow > 21 * 60 ? Math.floor(minutesNow / STEP_MIN) * STEP_MIN : 21 * 60;
    // Only the seven days the picker offers.
    const day = Math.min(addDays(nightBase, 6), Math.max(nightBase, asked));
    return { kind: "party", day, start, end: Math.max(27 * 60, start + 3 * 60), tripDays: 2, tripEnd: TRIP_END_MIN };
  });
  const { kind, day, start } = slot;
  const patch = (change: Partial<PartySlot>) =>
    setSlot((current) => {
      const next = { ...current, ...change };
      // A trip that starts late cannot end that same morning.
      return { ...next, tripEnd: Math.max(next.tripEnd, slotLimits(next).tripEnd.min) };
    });
  const limits = slotLimits(slot);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(false);
  const [partyId] = useFormId();
  // QOL-16: what this crew's nights usually look like, until the user sets things by hand.
  const [habits, setHabits] = useState<CrewHabits | null>(null);
  const [endTouched, setEndTouched] = useState(false);
  useEffect(() => {
    setHabits(null);
    if (!crewId || moving) return;
    let cancelled = false;
    void fetchHabits(crewId)
      .then((found) => {
        if (cancelled) return;
        setHabits(found);
        const usual = found.endMinutes;
        if (!endTouched && usual !== null) setSlot((current) => (usual >= slotLimits(current).end.min && usual <= slotLimits(current).end.max ? { ...current, end: usual } : current));
      })
      .catch(() => setHabits(null));
    return () => {
      cancelled = true;
    };
    // Only a new crew asks again; the start time does not.
  }, [crewId]);

  const { startsAt, endsAt } = slotTimes(slot);
  // Where I am says where the party is only when it starts now.
  const startsNow = !moving && day === nightBase && startsAt <= Date.now() + STEP_MIN * 60_000;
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
  const week = Array.from({ length: 7 }, (_, offset) => addDays(nightBase, offset));
  // A party planned further away keeps its own day in the list.
  const days = [...new Set([...week, ...(moving ? [slotOf(moving).day] : [])])].sort((a, b) => a - b);
  const shortDay = (at: number) => new Intl.DateTimeFormat(i18n.locale, { weekday: "short", day: "numeric" }).format(at);
  const dayLabel = (at: number) => (at === week[0] ? i18n.t("newParty.today") : at === week[1] ? i18n.t("newParty.tomorrow") : shortDay(at));

  // The account is asked here, when others come in, and the form opens right behind it.
  if (!me) {
    return (
      <Screen back title={i18n.t("newParty.title")} withToasts>
        <Text>{i18n.t("newParty.accountWhy")}</Text>
        <AccountStep titled={false} mode={accountMode} onModeChange={setAccountMode} />
      </Screen>
    );
  }

  const save = async () => {
    if (moving) {
      await moveParty(moving.id, { startsAt, endsAt });
      haptic.confirmed();
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)/crew");
      return;
    }
    if (startsNow && where.here && place?.kind === "home" && place.hostId === me.userId) void rememberHome(where.here);
    await createParty({ id: partyId, ...(crewId ? { crewId } : {}), name: name.trim() || autoName, mood, kind, startsAt, endsAt, place });
    // N-03: the call becomes the party, and everyone who said "in" is going.
    if (params.outCallId) await linkCallToParty(params.outCallId, partyId).catch(() => undefined);
    haptic.confirmed();
    clearName();
    router.replace(liveRoute(partyId));
  };
  // A server from before parties without a crew refuses the form without saying why.
  const refusal = (error: unknown) =>
    !moving && !crewId && error instanceof ApiError && error.failure.kind === "http" && error.failure.status === 400 ? i18n.t("newParty.serverNeedsCrew") : failureMessage(error, i18n);

  const clock = (minutes: number) => formatClock(atMinutes(day, minutes), i18n.language, hourCycle);

  const whenPanels = (
    <>
      <Panel>
        <Text variant="label">{i18n.t("newParty.day")}</Text>
        <View style={styles.chips}>
          {days.map((at) => (
            <Chip key={at} label={dayLabel(at)} selected={at === day} onPress={() => patch({ day: at })} />
          ))}
        </View>
      </Panel>

      <Panel>
        <TimeField label={i18n.t("newParty.start")} base={day} value={start} {...limits.start} clock={clock} onChange={(next) => setSlot((current) => shiftStart(current, next))} />
        {kind === "trip" ? (
          <>
            <Text variant="label">{i18n.t("newParty.endDay")}</Text>
            <Stepper
              value={slot.tripDays}
              min={1}
              max={TRIP_MAX_DAYS}
              format={(count) => new Intl.DateTimeFormat(i18n.locale, { weekday: "short", day: "numeric" }).format(addDays(day, count))}
              onChange={(tripDays) => patch({ tripDays })}
              decreaseLabel={i18n.t("newParty.earlier")}
              increaseLabel={i18n.t("newParty.later")}
            />
            <TimeField label={i18n.t("newParty.end")} base={addDays(day, slot.tripDays)} value={slot.tripEnd} {...limits.tripEnd} clock={clock} onChange={(tripEnd) => patch({ tripEnd })} />
          </>
        ) : (
          <TimeField
            label={i18n.t("newParty.end")}
            base={day}
            value={slot.end}
            {...limits.end}
            clock={clock}
            onChange={(end) => {
              setEndTouched(true);
              patch({ end });
            }}
          />
        )}
        {habits?.endMinutes != null && kind === "party" ? <Text variant="small">{i18n.t("newParty.usualEnd", { time: clock(habits.endMinutes) })}</Text> : null}
      </Panel>
    </>
  );

  return (
    <Screen
      back
      title={i18n.t(moving ? "live.move" : "newParty.title")}
      withToasts
      footer={
        <Button
          label={i18n.t(moving ? "live.save" : startsNow ? "newParty.launch" : "newParty.create")}
          height={56}
          loading={busy}
          onPress={() => {
            setBusy(true);
            save()
              .catch((error: unknown) => {
                haptic.error();
                showToast({ tone: "danger", message: refusal(error) });
              })
              .finally(() => setBusy(false));
          }}
        />
      }
    >
      {moving ? (
        whenPanels
      ) : (
        <>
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
              title={i18n.t("newParty.summary", { day: dayLabel(day), start: clock(start), end: kind === "trip" ? shortDay(endsAt) : clock(slot.end) })}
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
                onChange={(value) => patch({ kind: value })}
              />

              {whenPanels}
              {habits?.friends.length ? (
                <Text variant="small">{i18n.t("newParty.usualFriends", { names: habits.friends.map((f) => f.name).join(", ") })}</Text>
              ) : null}
            </Animated.View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

/** A time of the party: the system's own picker where there is one, steps of half an hour elsewhere. */
function TimeField({ label, base, value, min, max, clock, onChange }: { label: string; base: number; value: number; min: number; max: number; clock: (minutes: number) => string; onChange: (minutes: number) => void }) {
  const i18n = useT();
  const theme = useTheme();
  if (!hasNativeTimePicker)
    return (
      <>
        <Text variant="label">{label}</Text>
        <Stepper value={value} min={min} max={max} step={STEP_MIN} format={clock} onChange={onChange} decreaseLabel={i18n.t("newParty.earlier")} increaseLabel={i18n.t("newParty.later")} />
      </>
    );
  return (
    <View style={styles.timeRow}>
      <Text variant="label" style={styles.flex}>{label}</Text>
      <TimePicker
        value={atMinutes(base, value)}
        min={base}
        max={addDays(base, 2)}
        tintColor={theme.amber}
        onChange={(at) => {
          haptic.select();
          onChange(Math.min(Math.max(pickedMinutes(at, min), min), max));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  details: { gap: space.sectionGap },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  flex: { flex: 1 },
});
