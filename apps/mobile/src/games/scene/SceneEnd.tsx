import { router } from "expo-router";
import type { ReactNode } from "react";
import type { GameId } from "@crew/games";
import { useGameT, type GamePluralKey } from "../i18n";
import type { NextGame } from "../store";
import { SharePicture, useGameEnd, type GameEnd, type GameEndInput } from "../ui/gameEnd";
import type { ShellActions } from "../ui/GameShell";
import { personTones } from "./colours";
import { DOCK_WIDTH, Dock, DockLine, DockLink, DockRow, SinkButton } from "./Dock";
import { EndShelf, type ShelfObject } from "./EndShelf";
import type { SceneFrame } from "./frame";
import { Stage } from "./Stage";
import type { Scene } from "./useScene";
import type { SceneLock } from "./useSceneLock";

interface Props {
  input: GameEndInput;
  frame: Pick<SceneFrame, "width" | "dock" | "padding" | "button" | "wide">;
  lock: SceneLock;
  /** Adaptive levels 2 and 3. */
  drunk: boolean;
  dockColour: string;
  onAgain: (next?: NextGame) => void;
  shelf: (end: GameEnd) => ReactNode;
}

/** The end of a game that is one drawing: its shelf, then again, share, or another game. */
export function SceneEnd({ input, frame, lock, drunk, dockColour, onAgain, shelf }: Props) {
  const g = useGameT();
  const end = useGameEnd(input);
  const again = () => {
    if (!lock.isLocked()) onAgain({ seats: input.players.map((p) => p.id), gone: end.gone });
  };
  return (
    <>
      {shelf(end)}
      <Dock height={frame.dock} colour={dockColour} padding={frame.padding}>
        <DockRow>
          <SinkButton label={g.t("end.again")} height={frame.button} big={drunk} held={lock.locked} room={Math.min(frame.width, DOCK_WIDTH) - 58} onPress={again} />
        </DockRow>
        {frame.wide ? null : (
          <DockLine>
            <DockLink label={g.t("end.share")} disabled={end.sharing} onPress={end.share} />
            <DockLink label={g.t("end.otherGames")} onPress={() => router.replace("/(tabs)/games")} />
          </DockLine>
        )}
      </Dock>
      <SharePicture end={end} session={input.session} />
    </>
  );
}

interface LastProps {
  scene: Scene;
  shell: ShellActions;
  gameId: GameId;
  input: GameEndInput;
  object: ShelfObject;
  record: { tally: Readonly<Record<string, number>>; key: GamePluralKey } | null;
  onAgain: (next?: NextGame) => void;
}

/** The last screen of a game, in the colour of whoever took the most. */
export function LastScene({ scene, shell, gameId, input, object, record, onAgain }: LastProps) {
  const { frame, lock, drunk, calm } = scene;
  const taken = (id: string) => input.ledger[id] ?? 0;
  const worst = input.players.reduce((most, p) => (taken(p.id) > taken(most.id) ? p : most), input.players[0]!);
  const tones = personTones(worst.id);
  return (
    <Stage scene={scene} shell={shell} gameId={gameId} status={null} tones={tones} dockColour={tones.dock} dockKey="end" dock={null} spoken={null}>
      <SceneEnd
        input={input}
        frame={frame}
        lock={lock}
        drunk={drunk}
        dockColour={tones.dock}
        onAgain={onAgain}
        shelf={(end) => <EndShelf end={end} frame={frame} object={object} record={record} notEnough={input.endReason === "notEnoughPlayers"} calm={calm} />}
      />
    </Stage>
  );
}
