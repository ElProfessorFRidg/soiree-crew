import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Field } from "@/crew/Field";
import { moodIcon } from "@/crew/moods";
import { partyOn, placeOnMap } from "@/crew/nights";
import { PlaceField } from "@/crew/PlaceField";
import { useT } from "@/i18n";
import { formatClock } from "@/i18n/format";
import { addDays, atMinutes, pickedMinutes, shiftStart, slotLimits, slotOf, slotTimes, STEP_MIN, TRIP_END_MIN, TRIP_MAX_DAYS, type PartySlot } from "@/party/times";
import { liveRoute } from "@/party/rules";
import { haptic } from "@/motion/haptics";
import { useTheme } from "@/theme";
import { createParty, fetchHabits, moveParty, useCrewData, type CrewHabits, type PartyMood } from "@/server/crewData";
import { useDefaultCrew } from "@/server/defaultCrew";
import { linkCallToParty } from "@/server/radarData";
import { useVenueData } from "@/server/venueData";
import { useAppStore } from "@/state/store";
import { Button } from "@/ui/Button";
import { Chip, Panel, Row, Segmented } from "@/ui/controls";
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
  const [crewId, setCrewId] = useState(opensOn?.id ?? "");
  const [mood, setMood] = useState<PartyMood>(() => ((MOODS as readonly string[]).includes(params.mood ?? "") ? (params.mood as PartyMood) : "party"));
  const [name, setName, clearName] = useDraft("new-party:name", params.name ?? "");
  const [place, setPlace, clearPlace] = useDraft(moving ? `move-party:${moving.id}:place` : "new-party:place", moving?.place ?? "");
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
  const [partyId] = useFormId();
  // QOL-16: what this crew's nights usually look like, until the user sets things by hand.
  const [habits, setHabits] = useState<CrewHabits | null>(null);
  const [endTouched, setEndTouched] = useState(false);
  useEffect(() => {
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

  const weekday = new Intl.DateTimeFormat(i18n.locale, { weekday: "long" }).format(day);
  // Tonight, the bar I am in says more than the one we usually go to.
  const venues = useVenueData((state) => state.byCrew[crewId]?.venues);
  const openCheckIn = useVenueData((state) => state.openCheckIn);
  const here = day === nightBase && openCheckIn ? venues?.find((v) => v.id === openCheckIn.venueId)?.name : undefined;
  // A name of one's own says nothing about our usual bar: the place is then only what is written.
  const assumed = moving ? undefined : (here ?? (name.trim() ? undefined : habits?.venue?.name));
  // The name and the place agree, and a free text ("chez Ana") never ends up inside a sentence.
  const venueName = place.trim() ? placeOnMap(place, venues?.filter((v) => v.kind !== "home"))?.name : assumed;
  const where = place.trim() || (assumed ?? "");
  const autoName = venueName ? i18n.t("newParty.autoNameAt", { weekday, venue: venueName }) : i18n.t("newParty.autoName", { weekday });
  const already = useCrewData((state) => (moving ? null : partyOn(state.parties, crewId, day)));
  const { startsAt, endsAt } = slotTimes(slot);
  const week = Array.from({ length: 7 }, (_, offset) => addDays(nightBase, offset));
  // A party planned further away keeps its own day in the list.
  const days = [...new Set([...week, ...(moving ? [slotOf(moving).day] : [])])].sort((a, b) => a - b);
  const dayLabel = (at: number) => (at === week[0] ? i18n.t("newParty.today") : at === week[1] ? i18n.t("newParty.tomorrow") : new Intl.DateTimeFormat(i18n.locale, { weekday: "short", day: "numeric" }).format(at));

  if (!crews.length) {
    return (
      <Screen back title={i18n.t("newParty.title")}>
        <Text>{i18n.t("newParty.noCrew")}</Text>
      </Screen>
    );
  }

  const save = async () => {
    if (moving) {
      await moveParty(moving.id, { startsAt, endsAt, place: where });
      haptic.confirmed();
      clearPlace();
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)/crew");
      return;
    }
    await createParty({ id: partyId, crewId, name: name.trim() || autoName, mood, kind, startsAt, endsAt, place: where });
    // N-03: the call becomes the party, and everyone who said "in" is going.
    if (params.outCallId) await linkCallToParty(params.outCallId, partyId).catch(() => undefined);
    haptic.confirmed();
    clearName();
    clearPlace();
    router.replace({ pathname: "/live", params: { id: partyId } });
  };

  const clock = (minutes: number) => formatClock(atMinutes(day, minutes), i18n.language, hourCycle);

  return (
    <Screen
      back
      title={i18n.t(moving ? "live.move" : "newParty.title")}
      withToasts
      footer={
        <Button
          label={i18n.t(moving ? "live.save" : "newParty.create")}
          height={56}
          loading={busy}
          onPress={() => {
            setBusy(true);
            save()
              .catch((error: unknown) => {
                haptic.error();
                showToast({ tone: "danger", message: failureMessage(error, i18n) });
              })
              .finally(() => setBusy(false));
          }}
        />
      }
    >
      {moving ? null : (
        <>
        {crews.length > 1 ? (
          <Panel>
            <Text variant="label">{i18n.t("newParty.crew")}</Text>
            <View style={styles.chips}>
              {crews.map((crew) => (
                <Chip key={crew.id} label={crew.name} selected={crew.id === crewId} onPress={() => setCrewId(crew.id)} />
              ))}
            </View>
          </Panel>
        ) : null}

        <Panel>
          <Text variant="label">{i18n.t("newParty.mood")}</Text>
          <View style={styles.chips}>
            {MOODS.map((value) => (
              <Chip
                key={value}
                label={i18n.t(`newParty.moods.${value}`)}
                icon={moodIcon(value)}
                selected={value === mood}
                onPress={() => {
                  haptic.select();
                  setMood(value);
                }}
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
        </>
      )}

      <PlaceField crewId={crewId} value={place} assumed={assumed} onChange={setPlace} />

      <Panel>
        <Text variant="label">{i18n.t("newParty.day")}</Text>
        <View style={styles.chips}>
          {days.map((at) => (
            <Chip key={at} label={dayLabel(at)} selected={at === day} onPress={() => patch({ day: at })} />
          ))}
        </View>
        {already ? <Row title={i18n.t("newParty.already", { party: already.name })} last onPress={() => router.push(liveRoute(already.id))} /> : null}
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
      {habits?.friends.length ? (
        <Text variant="small">{i18n.t("newParty.usualFriends", { names: habits.friends.map((f) => f.name).join(", ") })}</Text>
      ) : null}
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
  timeRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  flex: { flex: 1 },
});
