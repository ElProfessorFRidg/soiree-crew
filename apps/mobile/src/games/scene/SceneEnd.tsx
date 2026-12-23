import { router } from "expo-router";
import type { ReactNode } from "react";
import { useGameT } from "../i18n";
import type { NextGame } from "../store";
import { SharePicture, useGameEnd, type GameEnd, type GameEndInput } from "../ui/gameEnd";
import { DOCK_WIDTH, Dock, DockLine, DockLink, DockRow, SinkButton } from "./Dock";
import type { SceneFrame } from "./frame";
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
