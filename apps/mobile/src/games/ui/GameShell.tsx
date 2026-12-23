import { useKeepAwake } from "expo-keep-awake";
import { router, Stack, useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, Platform, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, size } from "@crew/design-tokens";
import type { GameId, PenaltyLedger } from "@crew/games";
import { useT } from "@/i18n";
import { haptic } from "@/motion/haptics";
import { useTheme } from "@/theme";
import { Avatar } from "@/ui/Avatar";
import { Button, IconButton } from "@/ui/Button";
import { confirmAction } from "@/ui/confirm";
import { Row } from "@/ui/controls";
import { ToastHost } from "@/ui/Toast";
import { useGameUi } from "../hooks";
import { useGameT, type GameMessageKey } from "../i18n";
import { addTablePlayer, useGamesStore, type TablePlayer } from "../store";
import { HEADER_HEIGHT } from "../scene/frame";
import { RulesList } from "./Rules";
import { Sheet } from "./Sheet";
import { inputText } from "@/ui/inputText";

/** What a game needs from the shell for its own header. */
export interface ShellActions {
  back: () => void;
  showPlayers: () => void;
  showRules: () => void;
  /** Late in the night the way home matters more than the name of the game (level 3). */
  goHome: (() => void) | null;
}

interface Props {
  gameId: GameId;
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
  /** Online games: the rules sheet lists these instead of the pass-the-phone ones. */
  rules?: readonly GameMessageKey[];
  /** Online games: the line under a player in the players sheet (a score), in place of the penalty count. */
  playerNote?: (id: string) => string;
  /** The game: one full-screen drawing, header and buttons included. */
  scene: (shell: ShellActions) => ReactNode;
  /** A sheet or a question covers the game, then leaves: whatever runs against the clock stops meanwhile. */
  onHold?: (held: boolean) => void;
}

/** What every game has around its drawing: the rules and players sheets, the way out, the messages. */
export function GameShell({ gameId, players, activeIds, ledger, onRemovePlayer, onAddPlayer, onStop, over = false, onBack, online = false, rules, playerNote, scene, onHold }: Props) {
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

  return (
    <View style={[styles.screen, { backgroundColor: theme.bg }]}>
      {/* A swipe from the edge is a card, a stroke or a finger on the play area before it is a way out. */}
      <Stack.Screen options={{ gestureEnabled: over && !onBack }} />
      <StatusBar style="light" />
      {scene({
        back,
        showPlayers: () => setSheet("players"),
        showRules: () => setSheet("rules"),
        goHome: ui.level === 3 ? () => router.replace("/(tabs)") : null,
      })}
      {/* The message takes the place of the title: clear of the way back, of the cup that sent it, and of the object.
          Large, it goes under the header instead: it must not cover the way home. */}
      <ToastHost bottomOffset={insets.bottom + 16} over={ui.big ? { top: headerTop + HEADER_HEIGHT + 8, left: 14, right: 14 } : { top: headerTop, left: 48, right: 94 }} large={ui.big} />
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
  addRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: { flex: 1, minHeight: size.input, borderRadius: radius.input, borderWidth: 1.5, paddingHorizontal: 14, ...inputText({ fontSize: 16, fontFamily: "Archivo-Medium" }) },
});
