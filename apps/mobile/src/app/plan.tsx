import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";
import { duration, radius } from "@crew/design-tokens";
import { Field } from "@/crew/Field";
import { useComputedGameUi, type GameUi } from "@/games/hooks";
import { useT } from "@/i18n";
import { formatClock, formatDate, formatDuration } from "@/i18n/format";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { INK, PLAN } from "@/night/colours";
import { nextStop, onTheNight, proposedAt, severalDays, STOP_STEP_MIN, stopWindow } from "@/night/stops";
import { addDays } from "@/party/times";
import { refreshLiveParty, useCrewData, type LiveParty, type Stop } from "@/server/crewData";
import { showFailure } from "@/server/errors";
import { addStop, stopAction } from "@/server/nightData";
import { refreshVenues, useVenueData } from "@/server/venueData";
import { useNow } from "@/state/hooks";
import { newId, useAppStore } from "@/state/store";
import { useTheme } from "@/theme";
import { Button } from "@/ui/Button";
import { confirmAction } from "@/ui/confirm";
import { Chip } from "@/ui/controls";
import { EmptyState } from "@/ui/EmptyState";
import { Icon } from "@/ui/Icon";
import { Loading, useLoading } from "@/ui/Loading";
import { hasNativeTimePicker, TimePicker } from "@/ui/native/TimePicker";
import { ScalePressable } from "@/ui/Pressable";
import { Screen } from "@/ui/Screen";
import { Sheet } from "@/ui/Sheet";
import { Stepper } from "@/ui/Stepper";
import { Numeral, Text } from "@/ui/Text";
import { showToast } from "@/ui/Toast";

const MINUTE_MS = 60_000;
/** A departure announced by mistake is taken back within this long; past it, it happened. */
const STAY_MS = 10 * MINUTE_MS;
const NONE: readonly Stop[] = [];
const GO = { bg: PLAN.dock, fg: PLAN.band };

/** N-43: where the night goes and when, and the signal to leave that reaches every phone. */
export default function PlanScreen() {
  const { partyId } = useLocalSearchParams<{ partyId: string }>();
  const i18n = useT();
  const theme = useTheme();
  const ui = useComputedGameUi();
  const now = useNow(30_000);
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const live = useCrewData((state) => state.live[partyId]);
  const { problem, follow } = useLoading();
  const [editing, setEditing] = useState<Stop | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => follow(refreshLiveParty(partyId));
  useEffect(() => void load(), [partyId]);

  const stops = live?.night?.stops ?? NONE;
  const closed = !!live && live.party.closedAt !== null;
  const next = closed ? null : nextStop(stops, now);
  const clock = (at: number) => formatClock(at, i18n.language, hourCycle);

  const run = async (action: () => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      await action();
      return true;
    } catch (error) {
      showFailure(i18n)(error);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const leave = async (stop: Stop) => {
    haptic.select();
    const sure = await confirmAction({ title: i18n.t("night.plan.goTitle", { place: stop.name }), body: i18n.t("night.plan.goBody"), confirmLabel: i18n.t("night.plan.tell"), cancelLabel: i18n.t("common.back"), destructive: false, large: ui.big });
    if (sure && (await run(() => stopAction(partyId, stop.id, { action: "move" })))) {
      haptic.confirmed();
      showToast({ message: i18n.t("night.plan.sent") });
    }
  };

  return (
    <Screen
      back
      title={i18n.t("night.plan.title")}
      withToasts
      onRefresh={load}
      footer={live && !closed ? <Button label={i18n.t("night.plan.add")} icon="plus" variant={next ? "secondary" : "primary"} height={ui.action} onPress={() => setEditing("new")} /> : undefined}
    >
      {!live ? <Loading problem={problem} onRetry={load} rows={3} /> : null}
      {live && !stops.length ? <EmptyState icon="x:map" text={i18n.t("night.plan.empty")} /> : null}
      <View>
        {stops.map((stop, i) => {
          const current = stop.id === next?.id;
          const past = !current && (closed || (next ? i < stops.indexOf(next) : true));
          const wait = stop.at - now;
          return (
            <Animated.View key={stop.id} layout={LinearTransition.duration(duration.reorder).easing(easings.reorder)} entering={FadeIn.duration(duration.enter)} style={styles.stop}>
              <View style={styles.rail}>
                <View style={[styles.wire, { backgroundColor: i === 0 ? "transparent" : theme.lineStrong }]} />
                <View style={[styles.dot, current ? { backgroundColor: PLAN.band, borderColor: PLAN.wall } : past ? { backgroundColor: theme.lineStrong, borderColor: theme.lineStrong } : { borderColor: PLAN.band, backgroundColor: theme.bg }]} />
                <View style={[styles.wire, styles.long, { backgroundColor: i === stops.length - 1 ? "transparent" : theme.lineStrong }]} />
              </View>
              <ScalePressable
                disabled={closed}
                pressedScale={0.99}
                accessibilityLabel={`${clock(stop.at)}, ${stop.name}. ${i18n.t("night.plan.edit")}`}
                onPress={() => setEditing(stop)}
                style={[styles.card, current ? { backgroundColor: PLAN.band, borderBottomColor: PLAN.edge, borderBottomWidth: 6 } : { backgroundColor: theme.surface }]}
              >
                <View style={styles.head}>
                  <Numeral size={current ? 40 : 28} color={current ? INK : past ? theme.textMuted : theme.text}>
                    {clock(stop.at)}
                  </Numeral>
                  <Text variant="small" color={current ? INK : undefined} style={styles.right}>
                    {stop.movedAt !== null ? i18n.t("night.plan.left", { time: clock(stop.movedAt) }) : current ? (wait > 0 ? i18n.t("night.plan.inTime", { duration: formatDuration(wait, i18n.language) }) : i18n.t("night.plan.late", { duration: formatDuration(-wait, i18n.language) })) : ""}
                  </Text>
                </View>
                <Text variant={current ? "h2" : "h3"} color={current ? INK : past ? theme.textMuted : theme.text}>
                  {stop.name}
                </Text>
                {current ? <Button label={i18n.t("night.plan.go")} icon="send" tones={GO} height={ui.action} loading={busy} onPress={() => void leave(stop)} /> : null}
                {stop.movedAt !== null && !closed && now - stop.movedAt < STAY_MS ? (
                  <Button label={i18n.t("night.plan.stay")} variant="outline" height={ui.big ? 56 : 44} disabled={busy} onPress={() => void run(() => stopAction(partyId, stop.id, { action: "stay" }))} />
                ) : null}
              </ScalePressable>
            </Animated.View>
          );
        })}
      </View>
      {live && editing ? <StopForm key={editing === "new" ? "new" : editing.id} live={live} stops={stops} stop={editing === "new" ? null : editing} ui={ui} busy={busy} run={run} onClose={() => setEditing(null)} /> : null}
    </Screen>
  );
}

const PLACES = 8;

function StopForm({ live, stops, stop, ui, busy, run, onClose }: { live: LiveParty; stops: readonly Stop[]; stop: Stop | null; ui: GameUi; busy: boolean; run: (action: () => Promise<void>) => Promise<boolean>; onClose: () => void }) {
  const i18n = useT();
  const theme = useTheme();
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const { party } = live;
  const [name, setName] = useState(stop?.name ?? "");
  const [at, setAt] = useState(() => stop?.at ?? proposedAt(stops, party, Date.now()));
  const id = useRef(newId());
  const { min, max } = stopWindow(party);
  // The crew's own bars, the ones it goes to: one tap instead of a keyboard at midnight.
  const venues = useVenueData((state) => state.byCrew[party.crewId]?.venues);
  useEffect(() => {
    if (!venues && !party.guest) void refreshVenues(party.crewId).catch(() => undefined);
  }, [party.crewId]);
  const places = useMemo(() => [...new Set([...(party.place ? [party.place] : []), ...(venues ?? []).map((v) => v.name)])].filter((place) => place === stop?.name || !stops.some((s) => s.name === place)).slice(0, PLACES), [venues, party.place, stops, stop]);
  const days = useMemo(() => {
    if (!severalDays(party)) return [];
    const list: number[] = [];
    for (let day = new Date(min).setHours(0, 0, 0, 0); day <= max; day = addDays(day, 1)) list.push(day);
    return list;
  }, [party, min, max]);
  const dayOf = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const onDay = (day: number) => {
    const clock = new Date(at);
    setAt(Math.min(Math.max(new Date(day).setHours(clock.getHours(), clock.getMinutes(), 0, 0), min), max));
  };

  const save = async () => {
    const text = name.trim();
    if (!text) return;
    const done = await run(() => (stop ? stopAction(party.id, stop.id, { action: "edit", name: text, at }) : addStop(party.id, { id: id.current, name: text, at })));
    if (!done) return;
    haptic.confirmed();
    onClose();
  };
  const remove = async () => {
    if (stop && (await run(() => stopAction(party.id, stop.id, { action: "remove" })))) {
      haptic.select();
      onClose();
    }
  };
  return (
    <Sheet visible title={i18n.t(stop ? "night.plan.edit" : "night.plan.add")} onClose={onClose}>
      <Field label={i18n.t("night.plan.place")} placeholder={i18n.t("night.plan.placeholder")} value={name} onChangeText={setName} maxLength={60} returnKeyType="done" />
      {places.length ? (
        <View style={styles.chips}>
          {places.map((place) => (
            <Chip key={place} label={place} selected={place === name} onPress={() => setName(place)} />
          ))}
        </View>
      ) : null}
      {days.length ? (
        <View style={styles.chips}>
          {days.map((day) => (
            <Chip key={day} label={formatDate(day, i18n, { weekday: "short", day: "numeric" })} selected={day === dayOf(at)} onPress={() => onDay(day)} />
          ))}
        </View>
      ) : null}
      {hasNativeTimePicker ? (
        <View style={styles.time}>
          <Text variant="label" style={styles.flex}>
            {i18n.t("night.plan.time")}
          </Text>
          <TimePicker
            value={at}
            // The wheel gives an hour of the day; which day it falls on is worked out from the party.
            min={addDays(min, -1)}
            max={addDays(max, 1)}
            tintColor={theme.amber}
            onChange={(picked) => {
              haptic.select();
              setAt(onTheNight(picked, at, party));
            }}
          />
        </View>
      ) : (
        <>
          <Text variant="label">{i18n.t("night.plan.time")}</Text>
          <Stepper value={at / MINUTE_MS} min={min / MINUTE_MS} max={max / MINUTE_MS} step={STOP_STEP_MIN} format={(minutes) => formatClock(minutes * MINUTE_MS, i18n.language, hourCycle)} editable={false} onChange={(minutes) => setAt(minutes * MINUTE_MS)} decreaseLabel={i18n.t("newParty.earlier")} increaseLabel={i18n.t("newParty.later")} />
        </>
      )}
      <Button label={i18n.t(stop ? "night.plan.save" : "night.plan.add")} height={ui.action} disabled={!name.trim()} loading={busy} onPress={() => void save()} />
      {stop ? <Button label={i18n.t("night.plan.remove")} icon="trash" variant="outline" height={ui.secondary} disabled={busy} onPress={() => void remove()} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stop: { flexDirection: "row", gap: 12 },
  rail: { width: 20, alignItems: "center" },
  wire: { width: 3, height: 26 },
  long: { flex: 1, height: undefined },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 4 },
  card: { flex: 1, borderRadius: radius.button, padding: 14, gap: 8, marginBottom: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  right: { flex: 1, textAlign: "right" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  time: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
});
