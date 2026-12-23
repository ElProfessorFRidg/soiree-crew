import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { POISONING_CARD_THRESHOLD, type UiLevel } from "@crew/bac";
import { duration, palette, size, space } from "@crew/design-tokens";
import type { BacUnit } from "@crew/units";
import { lastDrink, logDrink, logWater } from "@/drinks/actions";
import { offerUndo, offerWaterUndo } from "@/drinks/undoToast";
import { againLabel, alternateUnit, bacText, drinkShortLabel, firstLabel, glassesText, unitCycle } from "@/drinks/display";
import { lastEveningOf, tonightOf } from "@/drinks/evening";
import { defaultPreset, presetFromEntry } from "@/drinks/presets";
import { withHousePint } from "@/drinks/catalogue";
import { useHousePintHere } from "@/drinks/housePint";
import { drinkKey } from "@/drinks/myRow";
import { MyDrinksRow } from "@/drinks/MyDrinksRow";
import { useT, type Translator } from "@/i18n";
import { formatClock, formatDuration } from "@/i18n/format";
import { easings } from "@/motion/easing";
import { haptic } from "@/motion/haptics";
import { showToast } from "@/ui/Toast";
import { useLiveBac, useNow, useUiLevel, type LiveBac } from "@/state/hooks";
import { useAppStore } from "@/state/store";
import { submit } from "@/sync/engine";
import { useTheme } from "@/theme";
import { BrandMark } from "@/ui/BrandMark";
import { Button, IconButton } from "@/ui/Button";
import { Panel, Row, Segmented, Tag } from "@/ui/controls";
import { Icon } from "@/ui/Icon";
import { moodIcon } from "@/crew/moods";
import { LiveDot } from "@/ui/LiveDot";
import { Numeral, Text } from "@/ui/Text";
import { AddDrinkButton } from "./AddDrinkButton";
import { CrewStrip, PartyDoor, useAloneAtParty } from "./CrewStrip";
import { MoreChips, QuickTiles } from "./QuickTiles";
import { ReconnectCard } from "@/crew/ReconnectCard";
import { SosBanner } from "@/crew/SosBanner";
import { NotificationBell } from "@/notify/NotificationBell";
import { useEco } from "@/power/eco";
import { TravelPrompt } from "@/travel/TravelPrompt";
import { VaultPrompt } from "@/vault/VaultPrompt";
import { setPartyStatus, useAmHome, useCrewData, useLiveParty, type PartyMood } from "@/server/crewData";
import { useSession } from "@/server/session";
import { useLevelNow } from "@/state/levelNow";
import { openRide, openTransit, RIDE_APPS } from "./rides";
import { BubbleField } from "./BubbleField";
import { moodColour } from "./mood";
import { UnwellBanner } from "./UnwellBanner";
import { refreshVenues, useVenueData } from "@/server/venueData";
import { RollingNumber } from "./RollingNumber";
import { DareOfTheNight } from "./DareOfTheNight";
import { variantKey } from "@/i18n/variants";
import { showFailure } from "@/server/errors";
import { FoodPicker } from "@/drinks/FoodPicker";
import { setEveningFood, useEveningFood } from "@/drinks/food";
import { greetingKey } from "./greeting";
import { nudgeDue } from "./nudge";
import { eveningStart } from "./rules";
import { NightAlerts } from "./NightAlerts";
import { PartyBoard } from "./PartyBoard";
import { DetectedSettingsCard, FirstNightPreview, FirstRunChecklist, NoEstimateCard } from "@/onboarding/FirstRun";
import { EstimatePreview } from "@/onboarding/ValueCards";
import { useContentLayout, useScreenSpacing } from "@/ui/layout";

const DAY_MS = 86_400_000;

/** JOY-02: the line above the title, from the night as it goes. */
function Greeting({ i18n, live, now, tonight }: { i18n: Translator; live: LiveBac; now: number; tonight: LevelProps["tonight"] }) {
  const current = useLiveParty();
  const parties = useCrewData((state) => state.parties);
  const drinks = useAppStore((state) => state.drinks);
  const boundary = useAppStore((state) => state.preferences.dayBoundaryHour);
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const me = useSession((state) => state.session?.userId);
  const mine = current?.live?.members.find((m) => m.userId === me);
  const evening = new Date(now - boundary * 3_600_000);
  const dayEnds = new Date(evening.getFullYear(), evening.getMonth(), evening.getDate() + 1, boundary).getTime();
  const dayStarts = dayEnds - DAY_MS;
  const later = parties.find((p) => p.myResponse === "going" && p.closedAt === null && p.startsAt > now && p.startsAt < dayEnds);
  const key = greetingKey({
    hour: new Date(now).getHours(),
    weekday: evening.getDay(),
    newYearsEve: evening.getMonth() === 11 && evening.getDate() === 31,
    waterTonight: tonight.water.length,
    outLastNight:
      drinks.some((d) => d.abv > 0 && d.consumedAt >= dayStarts - DAY_MS && d.consumedAt < now) ||
      parties.some((p) => p.myResponse === "going" && p.startsAt >= dayStarts - DAY_MS && p.startsAt < now),
    partyLater: later !== undefined,
    bac: live.estimate.bac,
    trend: live.estimate.trend,
    drinksTonight: tonight.drinks.length,
    partyStartedMs: current && current.party.startsAt <= now ? now - current.party.startsAt : null,
    designatedDriver: mine?.designatedDriver ?? false,
    homeSafe: mine?.homeSafeAt != null,
  });
  const about = later ? { party: later.name, time: formatClock(later.startsAt, i18n.language, hourCycle) } : undefined;
  return <Text variant="small">{i18n.t(variantKey(key, evening.toDateString()), about)}</Text>;
}

/** O-85: what was eaten tonight; changing it moves every drink of tonight with it. */
function EveningFood({ i18n, now }: { i18n: Translator; now: number }) {
  const food = useEveningFood(now);
  return <FoodPicker value={food} title={i18n.t("party.foodTonight")} onChange={(level) => setEveningFood(level)} />;
}

/** Drinks and water of this evening alone (QOL-02), the party's when there is one. */
function useTonight(now: number) {
  const drinks = useAppStore((state) => state.drinks);
  const water = useAppStore((state) => state.water);
  const boundary = useAppStore((state) => state.preferences.dayBoundaryHour);
  const partyStartsAt = eveningStart(useLiveParty()?.party);
  return useMemo(() => tonightOf({ drinks, water }, now, boundary, partyStartsAt), [drinks, water, boundary, now, partyStartsAt]);
}

/** ADP-08: says why the app looks calmer. */
function EcoNotice() {
  const i18n = useT();
  const eco = useEco((state) => state.eco);
  if (!eco) return null;
  return <Tag label={i18n.t("party.eco")} icon="battery" tone="amber" />;
}

/** MOT-02: the crew's drinks tonight, mine counted from the phone so the field answers at once. */
function LivingBackground({ mine, level }: { mine: number; level: number }) {
  const live = useLiveParty();
  const me = useSession((state) => state.session?.userId);
  const others = live?.live?.members.filter((m) => m.userId !== me).reduce((sum, m) => sum + m.drinks, 0) ?? 0;
  return <BubbleField drinks={mine + others} mood={(live?.party.mood as PartyMood | undefined) ?? "party"} level={level} />;
}

/** Until this hour, a level left from last night is this morning's business. */
const MORNING_ENDS_HOUR = 15;

/**
 * QOL-32: during a live party, after a long while with nothing logged, a quiet line offering the
 * same again, water, or nothing. It is a reminder to keep the count right, never a push to drink.
 */
function LoggingNudge({ i18n, tonight, now, onAgain, onWater, againLabel }: { i18n: Translator; tonight: ReturnType<typeof useTonight>; now: number; onAgain: () => void; onWater: () => void; againLabel: string }) {
  const live = useLiveParty();
  const dismissedAt = useAppStore((state) => state.nudgeDismissedAt);
  const me = useSession((state) => state.session?.userId);
  if (!live || live.party.startsAt > now) return null;
  // Already home, or driving tonight: nobody offers them the same again.
  const mine = live.live?.members.find((m) => m.userId === me);
  if (mine?.homeSafeAt || mine?.designatedDriver) return null;
  const logged = [...tonight.drinks.map((d) => d.consumedAt), ...tonight.water.map((w) => w.at)];
  const arrivedAt = mine?.arrivedAt !== undefined ? mine.arrivedAt : live.party.myArrivedAt;
  const lastLogAt = logged.length ? Math.max(...logged) : null;
  if (!nudgeDue({ startsAt: live.party.startsAt, arrivedAt, lastLogAt, dismissedAt, trip: live.party.kind === "trip", now })) return null;
  const dismiss = () => useAppStore.setState({ nudgeDismissedAt: Date.now() });
  return (
    <Panel>
      <Text>{i18n.t("nudge.body")}</Text>
      <View style={styles.actions}>
        <Button label={againLabel} variant="secondary" height={48} style={styles.flex} onPress={() => {
            onAgain();
            dismiss();
          }} />
        <Button label={i18n.t("party.waterShort")} variant="water" height={48} style={styles.flex} onPress={() => {
            onWater();
            dismiss();
          }} />
      </View>
      <Button label={i18n.t("nudge.nothing")} variant="outline" height={44} onPress={dismiss} />
    </Panel>
  );
}

/** The standing notice, and one tap to how the estimate is made (O-86). */
function EstimateNotice({ i18n }: { i18n: Translator }) {
  return (
    <Pressable accessibilityRole="link" accessibilityHint={i18n.t("estimate.open")} onPress={() => router.push("/estimate")} hitSlop={8}>
      <Text variant="disclaimer">
        {i18n.t("party.notice")} {i18n.t("estimate.open")}
      </Text>
    </Pressable>
  );
}

function MoodBand() {
  const insets = useSafeAreaInsets();
  const live = useLiveParty();
  if (!live) return null;
  // JOY-04: the mood picked for the party tints the top of the screen (and the widget, Live Activity, recap).
  const colour = moodColour(live.party.mood);
  return <View pointerEvents="none" style={[styles.moodBand, { top: insets.top, backgroundColor: colour }]} />;
}

export function PartyScreen() {
  const layout = useContentLayout();
  const spacing = useScreenSpacing();
  const i18n = useT();
  const theme = useTheme();
  const preferences = useAppStore((state) => state.preferences);
  const [fastTick, setFastTick] = useState(false);
  const now = useNow(fastTick ? 5_000 : 15_000);
  const live = useLiveBac(now);
  const tonight = useTonight(now);
  const { level, manual } = useUiLevel(live?.estimate.bac ?? 0, now);
  const pendingDrink = tonight.drinks.some((d) => d.sync !== "saved");
  // At a bar whose house pint the crew set, Encore pours that strength.
  const houseAbv = useHousePintHere()?.abv ?? null;

  useEffect(() => {
    useLevelNow.setState({ level });
  }, [level]);

  useEffect(() => {
    // While the BAC rises, refresh faster so the number visibly climbs after a drink.
    setFastTick(live?.estimate.trend === "rising");
  }, [live?.estimate.trend]);

  const party = useLiveParty();
  const [unitIndex, setUnitIndex] = useState(0);
  const units = live ? unitCycle(live.rules, preferences.bacUnit) : [preferences.bacUnit];
  const unit = units[unitIndex % units.length] ?? preferences.bacUnit;

  // Without the health consent there is no estimate: the rest of the night still works.
  if (!live) return <NoEstimateParty />;

  const again = (() => {
    const last = lastDrink();
    const preset = withHousePint(last ? presetFromEntry(last) : defaultPreset(preferences.unitSystem), houseAbv);
    // A named drink shows its short name alone next to the "+", which already says "again": "Encore :
    // Flash vodka Red Bull" does not fit the button. Screen readers still hear the whole sentence.
    const label = tonight.drinks.length ? againLabel(preset, i18n) : firstLabel(preset, i18n);
    const shown = preset.kind === "custom" ? drinkShortLabel(preset, i18n) : label;
    return { preset, label, shown, key: drinkKey({ presetId: preset.id, kind: preset.kind, volumeMl: preset.volumeMl, abv: preset.abv, name: preset.name }) };
  })();

  // The morning after: what is left comes from last night. Water first, and nobody asks how to get home.
  const morning = tonight.drinks.length === 0 && live.estimate.bac > 0 && !party && new Date(now).getHours() < MORNING_ENDS_HOUR;

  const onAgain = () => {
    const drink = logDrink(again.preset, Date.now());
    if (drink) offerUndo(drink, i18n, preferences.hourCycle);
  };
  const onWater = () => {
    const water = logWater();
    if (water) offerWaterUndo(water, i18n);
  };
  const flipUnit = () => {
    haptic.select();
    setUnitIndex((index) => index + 1);
  };
  const setLevel = (next: UiLevel | null) =>
    submit({ kind: "uiLevel.set", manual: next, previous: useAppStore.getState().manualLevel });

  const common: LevelProps = {
    i18n,
    live,
    unit,
    flipUnit,
    tonight,
    againLabel: again.label,
    againShown: again.shown,
    againKey: again.key,
    onAgain,
    onWater,
    pendingDrink,
    level,
    manual,
    setLevel,
    morning,
    now,
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.bg }]}>
      <LivingBackground mine={tonight.drinks.length} level={level} />
      <MoodBand />
      <ScrollView
        contentContainerStyle={[styles.content, { maxWidth: level === 0 && layout.split ? 1280 : 760, paddingLeft: spacing.left, paddingRight: spacing.right, paddingTop: spacing.top, paddingBottom: spacing.bottom }]}
        contentInsetAdjustmentBehavior="never"
      >
        <SosBanner />
        <NightAlerts />
        <UnwellBanner />
        <VaultPrompt />
        <EcoNotice />
        <LoggingNudge i18n={i18n} tonight={tonight} now={now} onAgain={onAgain} onWater={onWater} againLabel={again.label} />
        <TravelPrompt />
        {/* Late in the night a password is nobody's priority: the card waits for a calmer screen. */}
        {level < 2 ? <ReconnectCard /> : null}
        {/* ADP-01: one level fades into the next, the rest of the screen slides to its new place. */}
        <Animated.View
          key={`level-${level}`}
          entering={FadeIn.duration(duration.enter).easing(easings.out)}
          exiting={FadeOut.duration(Math.round(duration.enter / 2))}
          layout={LinearTransition.duration(duration.reorder).easing(easings.reorder)}
          style={styles.level}
        >
          {level === 0 ? <LevelZero {...common} /> : null}
          {level === 1 ? <LevelOne {...common} /> : null}
          {level === 2 ? <LevelTwo {...common} /> : null}
          {level === 3 ? <LevelThree {...common} /> : null}
        </Animated.View>
        {live.estimate.bac >= POISONING_CARD_THRESHOLD ? <PoisoningCard live={live} i18n={i18n} /> : null}
      </ScrollView>
    </View>
  );
}

/**
 * The Party screen of someone who went on without the health consent: no figure, a calm word on
 * what the estimate needs with a button to give it, and the parts of the night that work anyway.
 */
function NoEstimateParty() {
  const spacing = useScreenSpacing();
  const i18n = useT();
  const theme = useTheme();
  const tiles: { label: string; icon: "dice" | "wine" | "users" | "alert"; variant?: "danger"; go: () => void }[] = [
    { label: i18n.t("party.tileGames"), icon: "dice", go: () => router.push("/(tabs)/games") },
    { label: i18n.t("bar.title"), icon: "wine", go: () => router.push("/bar") },
    { label: i18n.t("crew.tab"), icon: "users", go: () => router.push("/(tabs)/crew") },
    { label: i18n.t("party.sos"), icon: "alert", variant: "danger", go: () => router.push("/sos") },
  ];
  return (
    <View style={[styles.screen, { backgroundColor: theme.bg }]}>
      <MoodBand />
      <ScrollView contentContainerStyle={[styles.content, { paddingLeft: spacing.left, paddingRight: spacing.right, paddingTop: spacing.top, paddingBottom: spacing.bottom }]} contentInsetAdjustmentBehavior="never">
        <SosBanner />
        <View style={styles.header}>
          <View style={styles.flex}>
            <BrandMark />
            <PartyTitle i18n={i18n} />
          </View>
          <NotificationBell />
        </View>
        <ReconnectCard />
        <CrewStrip />
        <DetectedSettingsCard />
        <Animated.View entering={FadeIn.duration(duration.enter).easing(easings.out)} style={styles.level}>
          <NoEstimateCard />
          <EstimatePreview accent={false} sample />
        </Animated.View>
        <FirstRunChecklist />
        <View style={styles.actions}>
          {tiles.map((tile) => (
            <Button
              key={tile.label}
              label={tile.label}
              icon={tile.icon}
              vertical
              height={76}
              fontSize={13}
              variant={tile.variant ?? "secondary"}
              style={styles.noEstimateTile}
              onPress={tile.go}
            />
          ))}
        </View>
        <PartyBoard />
      </ScrollView>
    </View>
  );
}

interface LevelProps {
  i18n: Translator;
  live: LiveBac;
  unit: BacUnit;
  flipUnit: () => void;
  tonight: ReturnType<typeof useTonight>;
  /** Last night is still in the figure and this evening has not begun. */
  morning: boolean;
  againLabel: string;
  /** What the Encore button shows: the drink's name alone when it has one. */
  againShown: string;
  /** The Encore drink, left out of the row of my drinks under it. */
  againKey: string;
  onAgain: () => void;
  onWater: () => void;
  pendingDrink: boolean;
  level: UiLevel;
  manual: UiLevel | null;
  setLevel: (level: UiLevel | null) => void;
  now: number;
}

const zeroTaps = { current: 0, last: 0 };

function BacHero({ i18n, live, unit, flipUnit, size: fontSize }: LevelProps & { size: number }) {
  const theme = useTheme();
  const { estimate, ratio, rules } = live;
  const shown = bacText(estimate.bac, unit, ratio, i18n);
  const alternate = alternateUnit(rules, unit) ?? (unit === "g_per_l_blood" ? "mg_per_l_breath" : "g_per_l_blood");
  const alt = bacText(estimate.bac, alternate, ratio, i18n);
  const format = (value: number) => bacText(value, unit, ratio, i18n).value;

  return (
    <Animated.View entering={FadeIn.duration(duration.enter).easing(easings.out)}>
      <View style={styles.heroRow} accessible accessibilityLabel={`${shown.value} ${i18n.t(`units.long.${unit}`)}`}>
        {/* JOY-07: ten taps on a zero say thanks (EASTER_EGGS.md). Nothing happens above zero. */}
        <Pressable
          disabled={estimate.bac > 0}
          onPress={() => {
            const now = Date.now();
            zeroTaps.current = now - zeroTaps.last > 3_000 ? 1 : zeroTaps.current + 1;
            zeroTaps.last = now;
            if (zeroTaps.current === 10) {
              haptic.confirmed();
              showToast({ message: i18n.t("party.eggZero") });
            }
          }}
        >
          <RollingNumber value={estimate.bac} format={format} size={fontSize} color={theme.amberText} />
        </Pressable>
        {/* Only the unit switches units: a stray tap on the number must not change what it means (ADP-09). */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={i18n.t(`units.long.${unit}`)}
          accessibilityHint={i18n.t("party.changeUnit")}
          onPress={flipUnit}
          hitSlop={12}
          style={styles.heroUnit}
        >
          <Text variant="h3">{shown.unit}</Text>
          <Text variant="small">{i18n.t("party.alternate", { value: alt.value, unit: i18n.t(`units.long.${alternate}`) })}</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

function trendLine({ i18n, live, unit }: LevelProps, hourCycle: "h12" | "h23"): string {
  const { estimate, ratio } = live;
  if (estimate.bac === 0 && estimate.trend !== "rising") return i18n.t("party.atZero");
  if (estimate.trend === "rising" && estimate.peak) {
    const peak = bacText(estimate.peak.bac, unit, ratio, i18n);
    return i18n.t("party.rising", {
      value: peak.value,
      unit: peak.unit,
      time: formatClock(estimate.peak.at, i18n.language, hourCycle),
    });
  }
  return estimate.trend === "falling" ? i18n.t("party.falling") : i18n.t("party.steady");
}

function DrivingPanels(props: LevelProps) {
  const { i18n, live, now } = props;
  const theme = useTheme();
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const { estimate, driving } = live;
  const zeroTolerance = driving.limitBac === 0;
  const clock = (at: number) => formatClock(at, i18n.language, hourCycle);

  const backToZero = estimate.backToZeroAt ? formatDuration(estimate.backToZeroAt - now, i18n.language) : null;
  const later = driving.underLimitAt !== null && driving.underLimitAt > now ? driving.underLimitAt : null;
  // O-87, read as a floor: the conservative time back under the limit (slow elimination) is the
  // earliest it can be, so it shows as "not before" even while the level still climbs, with a line
  // saying it can only move later. Only a clear margin reads "under the limit"; near it, "too close".
  let tint: "danger" | "amber" | "ok";
  let body: ReactNode;
  if (driving.tooCloseToCall) {
    tint = "amber";
    body = (
      <>
        <Text variant="h2" color={theme.amberText}>
          {i18n.t("party.tooClose")}
        </Text>
        {later ? <Text variant="small">{i18n.t("party.earliestAt", { time: clock(later) })}</Text> : null}
      </>
    );
  } else if (later) {
    tint = "danger";
    body = (
      <>
        <Text variant="small" color={theme.text}>
          {i18n.t("party.notBefore")}
        </Text>
        <Numeral size={34} color={theme.text}>
          {clock(later)}
        </Numeral>
        <Text variant="small">{driving.rising ? i18n.t("party.mayMoveLater") : i18n.t("party.inDuration", { duration: formatDuration(later - now, i18n.language) })}</Text>
      </>
    );
  } else {
    tint = "ok";
    body = (
      <Text variant="h2" color={theme.okText}>
        {i18n.t("party.drivingOk")}
      </Text>
    );
  }

  return (
    <View style={styles.grid2}>
      <Panel style={[styles.flex, styles.drivingPanel]}>
        <Text variant="label">{i18n.t("party.backToZero")}</Text>
        {backToZero && estimate.backToZeroAt ? (
          <>
            <Numeral size={34}>{backToZero}</Numeral>
            <Text variant="small">{i18n.t("party.around", { time: clock(estimate.backToZeroAt) })}</Text>
          </>
        ) : (
          <Text variant="h2" color={theme.okText}>
            {i18n.t("party.alreadyZero")}
          </Text>
        )}
      </Panel>
      <Panel tint={tint} style={[styles.flex, styles.drivingPanel]}>
        <View style={styles.titleRow}>
          <Icon name="car" size={16} color={tint === "ok" ? theme.okText : tint === "amber" ? theme.amberText : theme.dangerText} />
          <Text variant="label">{i18n.t("party.driving")}</Text>
        </View>
        {body}
        {zeroTolerance && estimate.bac > 0 ? <Text variant="small">{i18n.t("party.zeroTolerance")}</Text> : null}
      </Panel>
    </View>
  );
}

function StatusRow({ i18n, tonight, pendingDrink, live }: LevelProps) {
  const stored = useAppStore((state) => state.drinks);
  const water = useAppStore((state) => state.water);
  const boundary = useAppStore((state) => state.preferences.dayBoundaryHour);
  // The day after, the level still above zero comes from last night: "0 drinks" next to it would look like a mistake.
  const before = useMemo(
    () => (tonight.drinks.length === 0 && live.estimate.bac > 0 ? lastEveningOf({ drinks: stored, water }, boundary) : null),
    [tonight.drinks.length, live.estimate.bac > 0, stored, water, boundary],
  );
  const anySaved = tonight.drinks.length + tonight.water.length > 0;
  if (!anySaved && !before) return null;
  const queued = tonight.drinks.some((d) => d.sync === "queued");
  return (
    <View style={styles.statusRow}>
      <Text variant="small">
        {before ? i18n.t("party.lastNight", { glasses: glassesText(before.drinks.length, before.water.length, i18n) }) : glassesText(tonight.drinks.length, tonight.water.length, i18n)}
      </Text>
      {pendingDrink ? (
        <Tag label={queued ? i18n.t("common.waitingNetwork") : i18n.t("common.sending")} icon="clock" />
      ) : anySaved ? (
        <Animated.View key={tonight.drinks.length} entering={FadeIn.duration(duration.enter)}>
          <Tag label={i18n.t("common.saved")} tone="ok" icon="check" />
        </Animated.View>
      ) : null}
    </View>
  );
}

function LevelPicker({ i18n, level, setLevel }: LevelProps) {
  const note = i18n.t(`party.levelNote${level}` as const);
  return (
    <View style={styles.block}>
      <Segmented
        accessibilityLabel={i18n.t("party.levelPicker")}
        height={52}
        value={level}
        items={([0, 1, 2, 3] as const).map((value) => ({ value, label: String(value) }))}
        onChange={(value) => {
          haptic.select();
          setLevel(value);
        }}
      />
      <Text variant="small">{note}</Text>
    </View>
  );
}

/** HUB-01: the venue I'm checked in at, its boss, and the live leaderboard one tap away. */
function CurrentVenueRow({ i18n }: { i18n: Translator }) {
  const theme = useTheme();
  const live = useLiveParty();
  const open = useVenueData((state) => state.openCheckIn);
  const venue = useVenueData((state) => {
    if (!open) return undefined;
    for (const crew of Object.values(state.byCrew)) {
      const found = crew.venues.find((v) => v.id === open.venueId);
      if (found) return found;
    }
    return undefined;
  });
  const crews = useCrewData((state) => state.crews);
  // After a restart the check-in is known before the bars are.
  useEffect(() => {
    if (open && !venue) for (const crew of crews) void refreshVenues(crew.id).catch(() => undefined);
  }, [open?.id, !venue, crews.length]);
  return (
    <>
      {venue ? (
        <Row
          title={venue.name}
          subtitle={venue.bossName ? i18n.t("bars.boss", { name: venue.bossName }) : i18n.t("bars.noBoss")}
          leading={<Icon name="crown" color={theme.amberText} />}
          trailing={<Icon name="chev" color={theme.textMuted} />}
          onPress={() => router.push({ pathname: "/venue", params: { id: venue.id } })}
        />
      ) : null}
      {live && !live.party.withoutCrew ? (
        <Row
          title={i18n.t("ranking.seeAll")}
          leading={<Icon name="trophy" color={theme.textMuted} />}
          trailing={<Icon name="chev" color={theme.textMuted} />}
          onPress={() => router.push({ pathname: "/leaderboard", params: { crewId: live.party.crewId } })}
        />
      ) : null}
    </>
  );
}

function PartyTitle({ i18n, morning = false }: { i18n: Translator; morning?: boolean }) {
  const current = useLiveParty();
  if (!current) return <Text variant="h3">{i18n.t(morning ? "party.thisMorning" : "party.tonight")}</Text>;
  return (
    <View style={styles.titleRow}>
      {/* The live dot only shows while a party is really live (DESIGN.md §5). */}
      <LiveDot />
      {/* O-35: the mood picked at creation, as its icon. */}
      <Icon name={moodIcon(current.party.mood)} size={20} />
      <Text variant="h3" style={styles.flex}>
        {current.party.name}
      </Text>
    </View>
  );
}

function LevelZero(props: LevelProps) {
  const atParty = useLiveParty() !== null;
  const alone = useAloneAtParty();
  const layout = useContentLayout();
  const { i18n, now } = props;
  const theme = useTheme();
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  return (
    <>
      <View style={styles.header}>
        <View style={styles.flex}>
          <BrandMark />
          <Greeting i18n={i18n} live={props.live} now={now} tonight={props.tonight} />
          <PartyTitle i18n={i18n} morning={props.morning} />
        </View>
        <NotificationBell />
        <IconButton icon="clock" accessibilityLabel={i18n.t("party.history")} onPress={() => router.push("/history")} />
      </View>
      <View style={[styles.dashboard, { flexDirection: layout.split ? "row" : "column" }]}>
      <View style={[styles.dashboardColumn, layout.split ? styles.flex : undefined]}>
      <DetectedSettingsCard />
      <BacHero {...props} size={124} />
      <Text>{trendLine(props, hourCycle)}</Text>
      <DrivingPanels {...props} />
      <EstimateNotice i18n={i18n} />
      <View style={styles.actions}>
        {props.morning ? (
          <Button label={i18n.t("party.water")} icon="drop" variant="water" height={size.partyAction} style={styles.flex} onPress={props.onWater} />
        ) : (
          <AddDrinkButton label={props.againShown} accessibilityLabel={props.againLabel} pending={props.pendingDrink} onPress={props.onAgain} height={size.partyAction} />
        )}
        <Button
          label=""
          icon="glass"
          variant="secondary"
          height={size.partyAction}
          style={styles.square}
          accessibilityLabel={i18n.t("party.otherDrink")}
          onPress={() => router.push("/add-drink")}
        />
        {props.morning ? null : (
          <Button
            label=""
            icon="drop"
            variant="water"
            height={size.partyAction}
            style={styles.square}
            accessibilityLabel={i18n.t("party.water")}
            onPress={props.onWater}
          />
        )}
      </View>
      {/* Before a night, starting or joining one is seen without scrolling, on a small phone too; during it, my drinks are,
          once somebody else is in. */}
      {atParty && !alone ? null : <CrewStrip />}
      {props.morning ? null : <MyDrinksRow now={now} exclude={props.againKey} big={false} />}
      {atParty && !alone ? <CrewStrip /> : null}
      <StatusRow {...props} />
      <EveningFood i18n={i18n} now={now} />
      </View>
      <View style={[styles.dashboardColumn, layout.split ? styles.flex : undefined]}>
      <FirstNightPreview />
      <FirstRunChecklist />
      <QuickTiles i18n={i18n} />
      <PartyBoard />
      <View>
        <CurrentVenueRow i18n={i18n} />
      </View>
      <DareOfTheNight now={props.now} />
      <MoreChips i18n={i18n} />
      <LevelPicker {...props} />
      </View>
      </View>
    </>
  );
}

function LevelOne(props: LevelProps) {
  const { i18n } = props;
  const theme = useTheme();
  const rising = props.live.estimate.trend === "rising";
  const hourCycle = useAppStore((state) => state.preferences.hourCycle);
  const unitLabel = i18n.t(`units.${props.unit}`);
  return (
    <>
      <View style={styles.header}>
        <View style={styles.flex}>
          <BrandMark />
          <Greeting i18n={i18n} live={props.live} now={props.now} tonight={props.tonight} />
          <Text variant="h3">{i18n.t(props.morning ? "party.thisMorning" : "party.tonight")}</Text>
        </View>
        <Tag label={i18n.t("party.level", { level: 1 })} tone="amber" />
        <NotificationBell />
      </View>
      <BacHero {...props} size={140} />
      <View style={styles.underNumber}>
        <CrewStrip big />
      </View>
      <Text style={{ fontSize: 18, lineHeight: 24 }}>
        {rising ? `${unitLabel}. ${i18n.t("party.stillRising")}` : trendLine(props, hourCycle)}
      </Text>
      <EstimateNotice i18n={i18n} />
      {props.morning ? null : (
        <>
          <View style={styles.actions}>
            <AddDrinkButton
              label={props.againShown}
              accessibilityLabel={props.againLabel}
              pending={props.pendingDrink}
              onPress={props.onAgain}
              height={72}
              fontSize={20}
              iconSize={26}
            />
          </View>
          <MyDrinksRow now={props.now} exclude={props.againKey} big />
        </>
      )}
      <View style={styles.grid2}>
        <Button label={i18n.t("party.waterShort")} icon="drop" variant="water" height={64} fontSize={18} iconSize={24} style={styles.flex} onPress={props.onWater} />
        <Button
          label={i18n.t("party.otherShort")}
          icon="glass"
          variant="secondary"
          height={64}
          fontSize={18}
          iconSize={24}
          style={styles.flex}
          onPress={() => router.push("/add-drink")}
        />
      </View>
      <StatusRow {...props} />
      <Row
        title={i18n.t("party.history")}
        trailing={<Icon name="chev" size={22} color={theme.textMuted} />}
        onPress={() => router.push("/history")}
      />
      <Row title={i18n.t("cheers.title")} trailing={<Icon name="chev" size={22} color={theme.textMuted} />} onPress={() => router.push("/cheers")} />
      <Button label={i18n.t("party.sos")} icon="alert" variant="danger" height={60} fontSize={18} onPress={() => router.push("/sos")} />
      <LevelPicker {...props} />
    </>
  );
}

function LevelTwo(props: LevelProps) {
  const { i18n, live, unit } = props;
  const theme = useTheme();
  return (
    <>
      <View style={styles.header}>
        <Numeral size={72} color={theme.amberText}>
          {bacText(live.estimate.bac, unit, live.ratio, i18n).value}
        </Numeral>
        <Text variant="h3">{i18n.t(`units.${unit}`)}</Text>
        <View style={styles.flex} />
        <Tag label={i18n.t("party.level", { level: 2 })} tone="amber" />
        <NotificationBell />
      </View>
      <EstimateNotice i18n={i18n} />
      <View style={styles.bigGrid}>
        {props.morning ? null : (
          <Button
            label={i18n.t("party.drinkShort")}
            icon="plus"
            iconSize={34}
            fontSize={20}
            vertical
            height={140}
            style={styles.bigCell}
            onPress={props.onAgain}
            accessibilityLabel={props.againLabel}
          />
        )}
        <Button label={i18n.t("party.waterShort")} icon="drop" iconSize={34} fontSize={20} vertical height={140} variant="water" style={styles.bigCell} onPress={props.onWater} />
        <Button
          label={i18n.t("party.otherShort")}
          icon="glass"
          iconSize={34}
          fontSize={20}
          vertical
          height={140}
          variant="secondary"
          style={styles.bigCell}
          onPress={() => router.push("/add-drink")}
        />
        <Button label={i18n.t("party.sos")} icon="alert" iconSize={34} fontSize={20} vertical height={140} variant="danger" style={styles.bigCell} onPress={() => router.push("/sos")} />
      </View>
      <PartyDoor />
      <StatusRow {...props} />
      <LevelPicker {...props} />
    </>
  );
}

function LevelThree(props: LevelProps) {
  const { i18n } = props;
  const live = useLiveParty();
  const me = useSession((state) => state.session?.userId);
  const rideApp = useAppStore((state) => state.preferences.rideApp);
  const ride = RIDE_APPS.find((a) => a.id === rideApp) ?? RIDE_APPS[0];
  const mine = live?.live?.members.find((m) => m.userId === me);
  // The morning after, the night is behind: everyone is wherever they slept.
  const home = useAmHome() || props.morning;
  const offline = showFailure(i18n);
  const markHome = () => {
    if (!live) return;
    haptic.confirmed();
    void setPartyStatus(live.party.id, { homeSafe: true })
      .then(() =>
        showToast({
          message: i18n.t("party.homeMarked"),
          durationMs: 5_000,
          action: { label: i18n.t("common.undo"), onPress: () => void setPartyStatus(live.party.id, { homeSafe: false }).catch(offline) },
        }),
      )
      .catch(offline);
  };
  // ADP-09: the rare, risky actions sit at the top; the way home sits under the thumb.
  return (
    <>
      <Text style={styles.levelThreeTitle}>{home ? i18n.t(variantKey("greeting.home", new Date(props.now).toDateString())) : i18n.t("party.howHome")}</Text>
      <LevelPicker {...props} />
      <Button label={i18n.t("party.addAnyway")} variant="outline" height={56} onPress={props.onAgain} />
      <Button label={i18n.t("party.water")} icon="drop" iconSize={30} fontSize={24} height={size.levelThreeTarget} variant="water" onPress={props.onWater} />
      {home ? null : (
        <Button
          label={i18n.t("goingHome.rideWith", { app: ride.name })}
          icon="car"
          iconSize={30}
          fontSize={24}
          height={size.levelThreeTarget}
          variant="secondary"
          onPress={() => void openRide(ride).catch(offline)}
        />
      )}
      {!home && new Date().getHours() < 6 ? (
        <Button label={i18n.t("goingHome.lastTransit")} icon="bus" height={64} variant="secondary" onPress={() => void openTransit().catch(offline)} />
      ) : null}
      {mine && mine.homeSafeAt === null ? (
        <Button label={i18n.t("live.imHome")} icon="home" iconSize={30} fontSize={24} height={104} onPress={markHome} />
      ) : null}
      <Button label={i18n.t("party.sos")} icon="alert" iconSize={30} fontSize={24} height={size.levelThreeTarget} variant="danger" onPress={() => router.push("/sos")} />
    </>
  );
}

function PoisoningCard({ live, i18n }: { live: LiveBac; i18n: Translator }) {
  const number = live.rules.emergency.ambulance ?? live.rules.emergency.primary;
  return (
    <Panel tint="danger">
      <Text variant="h3" color={palette.tint.dangerTextStrong}>
        {i18n.t("party.poisoningTitle")}
      </Text>
      <Text color={palette.tint.dangerText}>{i18n.t("party.poisoningBody", { number })}</Text>
      <Button label={i18n.t("party.callEmergency", { number })} icon="phone" variant="danger" onPress={() => void Linking.openURL(`tel:${number}`)} />
      {/* O-88: the crew can be called from here too. */}
      <Button label={i18n.t("party.sos")} icon="alert" variant="secondary" onPress={() => router.push("/sos")} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  // The comma of the big number hangs below its line.
  underNumber: { marginTop: 8, gap: 10 },
  moodBand: { position: "absolute", left: 0, right: 0, height: 4, zIndex: 2, opacity: 0.9 },
  screen: { flex: 1 },
  content: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    paddingHorizontal: space.screenX,
    gap: 14,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  dashboard: { gap: 24, alignItems: "stretch" },
  dashboardColumn: { minWidth: 0, gap: 14 },
  flex: { flex: 1 },
  block: { gap: space.blockGap },
  heroRow: { flexDirection: "row", alignItems: "flex-end", gap: 12, flexWrap: "wrap" },
  heroUnit: { paddingBottom: 14, gap: 2, flexShrink: 1 },
  grid2: { flexDirection: "row", gap: 10 },
  drivingPanel: { gap: 4 },
  actions: { flexDirection: "row", gap: 10 },
  square: { width: size.partyAction, paddingHorizontal: 0 },
  statusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  // ADP-09: 20 px between big cells, so a thumb that lands off logs the right thing or nothing.
  bigGrid: { flexDirection: "row", flexWrap: "wrap", gap: 20 },
  bigCell: { flexBasis: "44%", flexGrow: 1 },
  levelThreeTitle: { fontSize: 20, lineHeight: 26, fontFamily: "Archivo-Bold" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  level: { gap: 14 },
  noEstimateTile: { flex: 1, paddingHorizontal: 4 },
});
