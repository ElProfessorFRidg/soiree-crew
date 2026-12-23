import { useKeepAwake } from "expo-keep-awake";
import { router, Stack, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { duration, radius, size, space } from "@crew/design-tokens";
import type { GameId, PenaltyLedger } from "@crew/games";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Button, IconButton } from "@/ui/Button";
import { confirmAction } from "@/ui/confirm";
import { Row } from "@/ui/controls";
import { ScalePressable } from "@/ui/Pressable";
import { Text } from "@/ui/Text";
import { ToastHost } from "@/ui/Toast";
import { useGameUi } from "../hooks";
import { useGameT, type GameMessageKey } from "../i18n";
import { addTablePlayer, useGamesStore, type TablePlayer } from "../store";
import { HEADER_HEIGHT } from "../scene/SceneHeader";
import { DrinkFab } from "./DrinkFab";
import { RulesList } from "./Rules";
import { Sheet } from "./Sheet";
import { inputText } from "@/ui/inputText";

/** What a game that paints its own header needs from the shell. */
export interface ShellActions {
  back: () => void;
  showPlayers: () => void;
  showRules: () => void;
  /** Late in the night the way home matters more than the name of the game (level 3). */
  goHome: (() => void) | null;
}

interface Props {
  gameId: GameId;
  /** Round or cards left, under the title. */
  status?: string;
  /** What the player holding the turn is doing, above their name: "C'est à", "À la lecture". */
  turn?: string;
  /** The player holding the turn; shown prominently above the game area. */
  currentPlayerId?: string | null;
  /** The other participant when the game is a head-to-head round. */
  secondPlayerId?: string | null;
  /** Live timed phases (fuse, curve): the "?" is hidden so nobody stalls (research/games.md §2.0). */
  helpHidden?: boolean;
  /** The add-drink button in the header; off when the game has its own, or while nobody should stop. */
  drink?: boolean;
  /** Everyone who sat at the table this game. */
  players: readonly TablePlayer[];
  /** Ids still playing. */
  activeIds: ReadonlySet<string>;
  ledger: PenaltyLedger;
  onRemovePlayer?: (id: string) => void;
  onAddPlayer?: (player: TablePlayer) => void;
  onStop: () => void;
  /** Leaving loses nothing: the result is on screen, or the game has none. Otherwise it is asked first. */
  over?: boolean;
  /** Where back goes when leaving loses nothing. The previous screen by default. */
  onBack?: () => void;
  /** Others play on their own phones: leaving does not end the game for them. */
  online?: boolean;
  /** Pinned under the content, above the home indicator. */
  footer?: ReactNode;
  /** The step the footer button acts on. A touch that lands just as it changes was meant for the last one. */
  step?: string | number;
  /** Off while a gesture owns the screen (drawing), so the page never scrolls under the finger. */
  scroll?: boolean;
  /** Full-bleed games (fingers on the screen) manage their own layout. */
  bleed?: boolean;
  /** Online games: the rules sheet lists these instead of the pass-the-phone ones. */
  rules?: readonly GameMessageKey[];
  /** Online games: the line under a player in the players sheet (a score), in place of the penalty count. */
  playerNote?: (id: string) => string;
  /** The game is one full-screen drawing, header and buttons included. Replaces the children. */
  scene?: (shell: ShellActions) => ReactNode;
  /** A sheet or a question covers the game, then leaves: whatever runs against the clock stops meanwhile. */
  onHold?: (held: boolean) => void;
  children?: ReactNode;
}

/** Frame of every game: header with back and "?", players sheet, add-drink button, toasts, and the level-3 way home. */
export function GameShell({ gameId, status, turn, currentPlayerId, secondPlayerId, helpHidden, drink = true, players, activeIds, ledger, onRemovePlayer, onAddPlayer, onStop, over = false, onBack, online = false, footer, step, scroll = true, bleed = false, rules, playerNote, scene, onHold, children }: Props) {
  useKeepAwake();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const i18n = useT();
  const g = useGameT();
  const ui = useGameUi();
  const [sheet, setSheet] = useState<"rules" | "players" | null>(null);
  const [asking, setAsking] = useState(false);
  const held = sheet !== null || asking;
  const hold = useRef(onHold);
  hold.current = onHold;
  useEffect(() => hold.current?.(held), [held]);
  const currentPlayer = currentPlayerId && activeIds.has(currentPlayerId) ? players.find((p) => p.id === currentPlayerId) : null;
  const secondPlayer = secondPlayerId && secondPlayerId !== currentPlayerId && activeIds.has(secondPlayerId) ? players.find((p) => p.id === secondPlayerId) : null;

  const headerTop = Math.max(insets.top, 8);
  const stopLabel = g.t(online ? "games.quickDraw.online.leave" : "shell.stop");
  const stop = () => {
    setAsking(true);
    setSheet(null);
    void confirmAction({
      title: g.t(online ? "games.quickDraw.online.leaveConfirm" : "shell.stopConfirm"),
      confirmLabel: stopLabel,
      cancelLabel: g.t("shell.resume"),
      large: ui.big,
    }).then((yes) => {
      setAsking(false);
      if (yes) onStop();
    });
  };
  const back = () => {
    if (!over) stop();
    else if (onBack) onBack();
    else if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/games");
  };
  const systemBack = useRef(back);
  systemBack.current = sheet ? () => setSheet(null) : back;
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        systemBack.current();
        return true;
      });
      return () => subscription.remove();
    }, []),
  );

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <IconButton icon="back" accessibilityLabel={i18n.t("common.back")} onPress={back} />
      {/* Late in the night the way home matters more than the name of the game. */}
      {ui.level === 3 ? (
        <Button label={g.t("shell.headHome")} icon="home" height={size.iconButton} variant="secondary" style={styles.title} onPress={() => router.replace("/(tabs)")} />
      ) : (
        <View style={styles.title}>
          <Text variant="h3" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} accessibilityRole="header">
            {g.t(`games.${gameId}.name`)}
          </Text>
          {status ? (
            <Text variant="small" numberOfLines={1}>
              {status}
            </Text>
          ) : null}
        </View>
      )}
      {drink ? <DrinkFab inHeader /> : null}
      <IconButton icon="users" accessibilityLabel={g.t("shell.showPlayers")} onPress={() => setSheet("players")} />
      {helpHidden ? null : (
        <ScalePressable accessibilityLabel={g.t("shell.showRules")} onPress={() => setSheet("rules")} style={[styles.help, { backgroundColor: theme.surface2 }]}>
          <Text variant="h3">?</Text>
        </ScalePressable>
      )}
    </View>
  );

  // One container whether it scrolls or not: swapping it would remount the game (and wipe a drawing) mid-round.
  const body = bleed ? (
    <View style={styles.flex}>{children}</View>
  ) : (
    <ScrollView
      scrollEnabled={scroll}
      contentContainerStyle={[styles.content, { paddingBottom: (footer ? 16 : insets.bottom + 24) }]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );

  return (
    <View style={[styles.screen, { backgroundColor: theme.bg }]}>
      {/* A swipe from the edge is a card, a stroke or a finger on the play area before it is a way out. */}
      <Stack.Screen options={{ gestureEnabled: over && !bleed && !onBack }} />
      {scene ? (
        <>
          <StatusBar style="light" />
          {scene({
            back,
            showPlayers: () => setSheet("players"),
            showRules: () => setSheet("rules"),
            goHome: ui.level === 3 ? () => router.replace("/(tabs)") : null,
          })}
        </>
      ) : (
        header
      )}
      {!scene && ui.level === 3 && status ? (
        <Text variant="small" align="center" style={styles.lateStatus}>
          {status}
        </Text>
      ) : null}
      {!scene && currentPlayer ? (
        <View style={styles.turnRow}>
        <Animated.View
          key={`${currentPlayer.id}-${secondPlayer?.id ?? ""}`}
          entering={ui.calmMotion ? undefined : FadeIn.duration(duration.toggle)}
          style={[styles.turnBanner, { backgroundColor: theme.surfaceRaised, borderColor: theme.amber }]}
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${turn ?? g.t(`games.${gameId}.name`)}: ${currentPlayer.name}${secondPlayer ? `, ${secondPlayer.name}` : ""}`}
        >
          <View style={[styles.turnAccent, { backgroundColor: theme.amber }]} />
          {secondPlayer ? (
            <View style={styles.pairRow}>
              {[currentPlayer, secondPlayer].map((player) => (
                <View key={player.id} style={styles.pairPlayer}>
                  <Avatar personId={player.id} name={player.name} size={ui.big ? 48 : 38} />
                  <Text variant="h3" numberOfLines={2} style={styles.pairName}>{player.name}</Text>
                </View>
              ))}
            </View>
          ) : (
            <>
              <Avatar personId={currentPlayer.id} name={currentPlayer.name} size={ui.big ? 52 : 44} />
              <View style={styles.turnText}>
                {turn ? <Text variant="small" numberOfLines={1} color={theme.textSoft}>{turn}</Text> : null}
                <Text variant="h2" numberOfLines={2}>{currentPlayer.name}</Text>
              </View>
            </>
          )}
        </Animated.View>
        </View>
      ) : null}
      {scene ? null : body}
      {footer ? <Footer step={step}>{footer}</Footer> : null}
      {/* In a scene the message takes the place of the title: clear of the way back, of the cup that sent it, and of the object.
          Large, it goes under the header instead: it must not cover the way home. */}
      <ToastHost bottomOffset={insets.bottom + 16} over={!scene ? undefined : ui.big ? { top: headerTop + HEADER_HEIGHT + 8, left: 14, right: 14 } : { top: headerTop, left: 48, right: 94 }} large={ui.big} />
      <Sheet
        visible={sheet === "rules"}
        title={g.t("shell.rules")}
        onClose={() => setSheet(null)}
        footer={<Button label={g.t("shell.resume")} height={ui.secondary} onPress={() => setSheet(null)} />}
      >
        <RulesList gameId={gameId} keys={rules} />
      </Sheet>
      <PlayersSheet
        visible={sheet === "players"}
        onClose={() => setSheet(null)}
        players={players}
        activeIds={activeIds}
        ledger={ledger}
        playerNote={playerNote}
        onRemovePlayer={onRemovePlayer}
        onAddPlayer={onAddPlayer}
        stopLabel={stopLabel}
        onStop={over ? undefined : stop}
      />
    </View>
  );
}

const FOOTER_GUARD_MS = 450;

/**
 * The main button changes role in place (pass, then next round). A second tap, or one that lands as the
 * phone changes the step by itself, would act on something nobody has read yet: it goes nowhere.
 */
function Footer({ step, children }: { step?: string | number; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [locked, setLocked] = useState(true);
  useLayoutEffect(() => {
    setLocked(true);
    const timer = setTimeout(() => setLocked(false), FOOTER_GUARD_MS);
    return () => clearTimeout(timer);
  }, [step]);
  return (
    <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]} pointerEvents={locked ? "none" : "auto"}>
      {children}
    </View>
  );
}

function PlayersSheet({
  visible,
  onClose,
  players,
  activeIds,
  ledger,
  playerNote,
  onRemovePlayer,
  onAddPlayer,
  stopLabel,
  onStop,
}: {
  visible: boolean;
  onClose: () => void;
  players: readonly TablePlayer[];
  activeIds: ReadonlySet<string>;
  ledger: PenaltyLedger;
  playerNote?: (id: string) => string;
  onRemovePlayer?: (id: string) => void;
  onAddPlayer?: (player: TablePlayer) => void;
  stopLabel: string;
  onStop?: () => void;
}) {
  const theme = useTheme();
  const g = useGameT();
  const ui = useGameUi();
  const table = useGamesStore((s) => s.table);
  const [name, setName] = useState("");
  const playing = players.filter((p) => activeIds.has(p.id));
  // People at the table who are not in this game: those who left it, and anyone on the saved list.
  const bench = [...players.filter((p) => !activeIds.has(p.id)), ...table.filter((t) => !players.some((p) => p.id === t.id))];

  const addNew = () => {
    const player = addTablePlayer(name);
    if (!player || !onAddPlayer) return;
    haptic.select();
    onAddPlayer(player);
    setName("");
  };

  return (
    <Sheet visible={visible} title={g.t("shell.players")} onClose={onClose} footer={onStop ? <Button label={stopLabel} variant="secondary" height={ui.secondary} onPress={onStop} /> : undefined}>
      {playing.map((player, index) => (
        <Row
          key={player.id}
          title={player.name}
          subtitle={playerNote ? playerNote(player.id) : g.plural("shell.penalties", ledger[player.id] ?? 0)}
          leading={<Avatar personId={player.id} name={player.name} />}
          trailing={
            onRemovePlayer ? (
              <IconButton
                icon="x"
                accessibilityLabel={g.t("shell.removeFromGame", { name: player.name })}
                onPress={() => {
                  haptic.select();
                  onRemovePlayer(player.id);
                }}
              />
            ) : null
          }
          last={index === playing.length - 1 && bench.length === 0}
        />
      ))}
      {onAddPlayer ? (
        <>
          {bench.map((player) => (
            <Row
              key={player.id}
              title={player.name}
              subtitle={ledger[player.id] ? g.plural("shell.penalties", ledger[player.id] ?? 0) : undefined}
              leading={<Avatar personId={player.id} name={player.name} faded />}
              trailing={<IconButton icon="plus" accessibilityLabel={`${g.t("shell.addToGame")}, ${player.name}`} onPress={() => onAddPlayer(player)} />}
            />
          ))}
          <View style={styles.addRow}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={g.t("setup.addPlaceholder")}
              placeholderTextColor={theme.textMuted}
              accessibilityLabel={g.t("setup.addPlayer")}
              autoComplete="name"
              returnKeyType="done"
              onSubmitEditing={addNew}
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.text }]}
            />
            <IconButton icon="plus" tone="amber" accessibilityLabel={g.t("setup.addPlayer")} onPress={addNew} />
          </View>
        </>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: { width: "100%", maxWidth: 980, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: space.screenX, paddingBottom: 8 },
  title: { flex: 1, minWidth: 0 },
  help: { width: size.iconButton, height: size.iconButton, borderRadius: radius.iconButton, alignItems: "center", justifyContent: "center" },
  turnBanner: { width: "100%", flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1.5, borderRadius: radius.card, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 8, overflow: "hidden" },
  turnRow: { width: "100%", maxWidth: 980, alignSelf: "center", paddingHorizontal: space.screenX },
  lateStatus: { paddingHorizontal: space.screenX, paddingBottom: 6 },
  turnAccent: { position: "absolute", left: 0, top: 0, bottom: 0, width: 5 },
  turnText: { flex: 1, minWidth: 0, gap: 2 },
  pairRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  pairPlayer: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
  pairName: { flex: 1, minWidth: 0 },
  content: { flexGrow: 1, width: "100%", maxWidth: 980, alignSelf: "center", paddingHorizontal: space.screenX, paddingTop: 8, gap: space.sectionGap },
  footer: { width: "100%", maxWidth: 980, alignSelf: "center", paddingHorizontal: space.screenX, paddingTop: 10, gap: 10 },
  addRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: { flex: 1, minHeight: size.input, borderRadius: radius.input, borderWidth: 1.5, paddingHorizontal: 14, ...inputText({ fontSize: 16, fontFamily: "Archivo-Medium" }) },
});
