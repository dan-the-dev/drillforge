import { DrillRenderer } from "@/components/DrillRenderer";
import type { MovementPathSegment } from "@/lib/buildDrawModeMovementPaths";
import {
  removeBallFromFrame,
  removeElementFromFrame,
  rotateElementInFrame,
  removePlayer,
  updateBallInFrame,
  updateElementInFrame,
  updatePlayerPosition,
  updateTeam,
} from "@/lib/drillEditorModel";
import type {
  Drill,
  DrillKeyframe,
  DrillRenderModel,
  ElementType,
} from "@/lib/drillTypes";
import { useCallback, useLayoutEffect, useRef } from "react";

const EMPTY_KEYFRAME: DrillKeyframe = {
  t: 0,
  players: {},
  balls: [],
  elements: [],
};

function colorInputValue(color: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) {
    return color;
  }
  return "#2563eb";
}

const ELEMENT_LABELS: Record<ElementType, string> = {
  cone: "Cinesino",
  big_cone: "Conetto",
  small_goal: "Porticina",
  goal: "Porta",
};

export interface DrillEditorProps {
  drill: Drill;
  keyframeIndex: number;
  /** What the field SVG shows (single keyframe or interpolated playback). */
  presentation: DrillRenderModel;
  presentationFrameIndex: number;
  /** When false, dragging is disabled (e.g. during playback). */
  interactionEnabled?: boolean;
  /** Optional overlay paths (Draw Mode). */
  movementPaths?: readonly MovementPathSegment[];
  /** When true, field shows static diagram (first keyframe + paths). */
  drawMode?: boolean;
  showPlayerNames?: boolean;
  onDrillChange: (next: Drill) => void;
}

export function DrillEditor({
  drill,
  keyframeIndex,
  presentation,
  presentationFrameIndex,
  interactionEnabled = true,
  movementPaths,
  drawMode = false,
  showPlayerNames = true,
  onDrillChange,
}: DrillEditorProps) {
  const drillRef = useRef(drill);
  const keyframeIndexRef = useRef(keyframeIndex);

  useLayoutEffect(() => {
    drillRef.current = drill;
    keyframeIndexRef.current = keyframeIndex;
  }, [drill, keyframeIndex]);

  const safeKi =
    drill.keyframes.length === 0
      ? 0
      : Math.min(Math.max(0, keyframeIndex), drill.keyframes.length - 1);
  const currentKeyframe = drill.keyframes[safeKi] ?? EMPTY_KEYFRAME;

  const handleRemovePlayer = useCallback(
    (playerId: string) => {
      onDrillChange(removePlayer(drill, playerId));
    },
    [drill, onDrillChange],
  );

  const handleTeamName = useCallback(
    (teamId: string, name: string) => {
      onDrillChange(updateTeam(drill, teamId, { name }));
    },
    [drill, onDrillChange],
  );

  const handleTeamPrimaryColor = useCallback(
    (teamId: string, primaryColor: string) => {
      onDrillChange(updateTeam(drill, teamId, { primaryColor }));
    },
    [drill, onDrillChange],
  );

  const handleTeamSecondaryColor = useCallback(
    (teamId: string, secondaryColor: string) => {
      onDrillChange(updateTeam(drill, teamId, { secondaryColor }));
    },
    [drill, onDrillChange],
  );

  const handleRemoveBall = useCallback(
    (ballId: string) => {
      onDrillChange(
        removeBallFromFrame(drill, keyframeIndexRef.current, ballId),
      );
    },
    [drill, onDrillChange],
  );

  const handleRemoveElement = useCallback(
    (elementId: string) => {
      onDrillChange(
        removeElementFromFrame(drill, keyframeIndexRef.current, elementId),
      );
    },
    [drill, onDrillChange],
  );

  const handlePlayerMove = useCallback(
    (playerId: string, x: number, y: number) => {
      const next = updatePlayerPosition(
        drillRef.current,
        keyframeIndexRef.current,
        playerId,
        x,
        y,
      );
      drillRef.current = next;
      onDrillChange(next);
    },
    [onDrillChange],
  );

  const handleBallMove = useCallback(
    (ballId: string, x: number, y: number) => {
      const next = updateBallInFrame(
        drillRef.current,
        keyframeIndexRef.current,
        ballId,
        x,
        y,
      );
      drillRef.current = next;
      onDrillChange(next);
    },
    [onDrillChange],
  );

  const handleElementMove = useCallback(
    (elementId: string, x: number, y: number) => {
      const next = updateElementInFrame(
        drillRef.current,
        keyframeIndexRef.current,
        elementId,
        x,
        y,
      );
      drillRef.current = next;
      onDrillChange(next);
    },
    [onDrillChange],
  );

  const handleRotateGoal = useCallback(
    (elementId: string) => {
      const next = rotateElementInFrame(
        drillRef.current,
        keyframeIndexRef.current,
        elementId,
        90,
      );
      drillRef.current = next;
      onDrillChange(next);
    },
    [onDrillChange],
  );

  const moveHandlers = interactionEnabled
    ? {
        onPlayerMove: handlePlayerMove,
        onBallMove: handleBallMove,
        onElementMove: handleElementMove,
      }
    : {};

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-md border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-700 dark:bg-zinc-900/40">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Squadre
        </p>
        <div className="flex flex-col gap-3">
          {drill.teams.map((team) => (
            <div
              key={team.id}
              className="flex flex-col gap-2 rounded border border-zinc-200/80 bg-white/80 p-2 dark:border-zinc-700 dark:bg-zinc-950/60"
            >
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex min-w-32 flex-1 flex-col gap-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                  Nome ({team.id})
                  <input
                    type="text"
                    value={team.name}
                    onChange={(e) => handleTeamName(team.id, e.target.value)}
                    className="rounded border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-900 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                  Primario
                  <input
                    type="color"
                    value={colorInputValue(team.primaryColor)}
                    onChange={(e) =>
                      handleTeamPrimaryColor(team.id, e.target.value)
                    }
                    className="h-9 w-14 cursor-pointer rounded border border-zinc-300 bg-white p-0.5 dark:border-zinc-600"
                  />
                </label>
                <label className="flex flex-col gap-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                  Secondario
                  <input
                    type="color"
                    value={colorInputValue(team.secondaryColor)}
                    onChange={(e) =>
                      handleTeamSecondaryColor(team.id, e.target.value)
                    }
                    className="h-9 w-14 cursor-pointer rounded border border-zinc-300 bg-white p-0.5 dark:border-zinc-600"
                  />
                </label>
              </div>
              <ul className="ml-1 flex flex-col gap-1">
                {drill.players
                  .filter((p) => p.team === team.id)
                  .map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-700 dark:text-zinc-300"
                    >
                      <span>
                        <span className="font-mono text-xs text-zinc-500">
                          {p.id}
                        </span>{" "}
                        {p.name} #{p.number}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemovePlayer(p.id)}
                        className="shrink-0 rounded border border-red-200 bg-white px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-zinc-950 dark:text-red-300 dark:hover:bg-red-950/40"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-md border border-zinc-200 bg-zinc-50/80 p-3 dark:border-zinc-700 dark:bg-zinc-900/40">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Oggetti sul campo (keyframe corrente)
        </p>
        <ul className="flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
          {currentKeyframe.balls.map((b) => (
            <li
              key={`ball-${b.id}`}
              className="flex items-center justify-between gap-2 rounded bg-white/80 px-2 py-1 dark:bg-zinc-950/50"
            >
              <span>
                <span className="font-mono text-xs text-zinc-500">{b.id}</span>
                {" · "}
                Pallone
              </span>
              <button
                type="button"
                onClick={() => handleRemoveBall(b.id)}
                className="shrink-0 rounded border border-red-200 px-2 py-0.5 text-xs text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
              >
                Rimuovi
              </button>
            </li>
          ))}
          {currentKeyframe.elements.map((el) => (
            <li
              key={`el-${el.id}`}
              className="flex items-center justify-between gap-2 rounded bg-white/80 px-2 py-1 dark:bg-zinc-950/50"
            >
              <span>
                <span className="font-mono text-xs text-zinc-500">{el.id}</span>
                {" · "}
                {ELEMENT_LABELS[el.type]}
              </span>
              <div className="flex items-center gap-1">
                {el.type === "goal" || el.type === "small_goal" ? (
                  <button
                    type="button"
                    onClick={() => handleRotateGoal(el.id)}
                    className="shrink-0 rounded border border-sky-200 px-2 py-0.5 text-xs text-sky-700 hover:bg-sky-50 dark:border-sky-900 dark:text-sky-300 dark:hover:bg-sky-950/40"
                    title="Ruota di 90°"
                  >
                    ↻ 90°
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleRemoveElement(el.id)}
                  className="shrink-0 rounded border border-red-200 px-2 py-0.5 text-xs text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                >
                  Rimuovi
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <DrillRenderer
        drill={presentation}
        frameIndex={presentationFrameIndex}
        showPlayerNames={showPlayerNames}
        movementPaths={movementPaths}
        {...moveHandlers}
      />

      <p className="text-xs text-zinc-500 dark:text-zinc-500">
        {drawMode
          ? "Modalità Disegno: campo = keyframe 1; linee = spostamenti tra keyframe consecutivi. Modifica i keyframe dal pannello o passa ad Animazione per trascinare."
          : interactionEnabled
            ? "Trascina giocatori, palloni ed elementi sul campo. Lo YAML si aggiorna in automatico."
            : "Riproduzione: anteprima in movimento. Stop per modificare di nuovo sul campo."}
      </p>
    </div>
  );
}
