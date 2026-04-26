"use client";

import { DrillEditor } from "@/components/DrillEditor";
import { KeyframeTimeline } from "@/components/KeyframeTimeline";
import { YamlEditor } from "@/components/YamlEditor";
import { YamlSideDrawer } from "@/components/YamlSideDrawer";
import { buildDrawModeMovementPaths } from "@/lib/buildDrawModeMovementPaths";
import { buildFramesFromKeyframes, toDrillRenderModel } from "@/lib/buildFramesFromKeyframes";
import { createNewDrill } from "@/lib/defaultDrill";
import {
  downloadDrillExport,
  exportDrillToPngBlob,
  exportDrillToWebmBlob,
  sanitizeDrillFileBase,
} from "@/lib/drillExport";
import {
  addBallToFrame,
  addElementToFrame,
  addKeyframe,
  addPlayer,
  clampKeyframeIndex,
  removeKeyframesFromIndex,
} from "@/lib/drillEditorModel";
import { formatParseErrors, parseDrillYaml } from "@/lib/drillParser";
import { serializeDrillToYaml } from "@/lib/drillSerializer";
import { ELEMENT_TYPES } from "@/lib/drillTypes";
import type { Drill, ElementType } from "@/lib/drillTypes";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

const SAMPLE_DRILL_YAML = `meta:
  name: Passaggio base
  duration: 30
  fps: 2
field:
  type: half
  orientation: horizontal
teams:
  - id: home
    name: Casa
    primaryColor: "#2563eb"
    secondaryColor: "#1e3a8a"
  - id: away
    name: Ospiti
    primaryColor: "#dc2626"
    secondaryColor: "#7f1d1d"
players:
  - id: p1
    name: GK
    number: 1
    team: home
    role: goalkeeper
  - id: p2
    name: CB
    number: 4
    team: home
  - id: p3
    name: ST
    number: 9
    team: away
keyframes:
  - t: 0
    players:
      p1:
        x: 8
        y: 50
      p2:
        x: 35
        y: 45
      p3:
        x: 72
        y: 55
    balls:
      - id: b1
        x: 50
        y: 50
    elements:
      - id: e1
        type: cone
        x: 40
        y: 60
  - t: 1
    players:
      p1:
        x: 8
        y: 50
      p2:
        x: 42
        y: 50
      p3:
        x: 68
        y: 48
    balls:
      - id: b1
        x: 55
        y: 49
    elements:
      - id: e1
        type: cone
        x: 40
        y: 60
interpolations: []
`;

const SPEED_OPTIONS = [
  { label: "0.5x", value: 0.5 },
  { label: "1x", value: 1 },
  { label: "1.5x", value: 1.5 },
  { label: "2x", value: 2 },
  { label: "3x", value: 3 },
  { label: "5x", value: 5 },
  { label: "10x", value: 10 },
  { label: "25x", value: 25 },
  { label: "50x", value: 50 },
] as const;

type SpeedMultiplier = (typeof SPEED_OPTIONS)[number]["value"];
type FieldToolChoice = ElementType | "ball";
type EditorMode = "animation" | "draw";

const SPEED_VALUES: readonly number[] = SPEED_OPTIONS.map((o) => o.value);
const CONTROL_BUTTON_CLASS =
  "rounded-lg border border-zinc-300/90 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 shadow-sm transition-colors hover:bg-zinc-100 active:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:active:bg-zinc-700";
const PRIMARY_BUTTON_CLASS =
  "rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-zinc-800 active:bg-black disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 dark:active:bg-zinc-300";

function isSpeedMultiplier(n: number): n is SpeedMultiplier {
  return SPEED_VALUES.includes(n);
}

function computePlaybackIntervalMs(
  fps: number,
  speedMultiplier: number,
): number {
  const safeFps = fps > 0 && Number.isFinite(fps) ? fps : 1;
  const safeSpeedUi =
    speedMultiplier > 0 && Number.isFinite(speedMultiplier)
      ? speedMultiplier
      : 1;
  const effectiveSpeed = safeSpeedUi * 2;
  return (1000 / safeFps) / effectiveSpeed;
}

export default function Home() {
  const [yamlInput, setYamlInput] = useState(SAMPLE_DRILL_YAML);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [currentKeyframeIndex, setCurrentKeyframeIndex] = useState(0);
  const [playbackFrameIndex, setPlaybackFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] =
    useState<SpeedMultiplier>(1);
  const [yamlPanelOpen, setYamlPanelOpen] = useState(true);
  const [yamlPanelWidth, setYamlPanelWidth] = useState(380);
  const [showPlayerNames, setShowPlayerNames] = useState(true);
  const [elementType, setElementType] = useState<FieldToolChoice>("cone");
  const [mode, setMode] = useState<EditorMode>("animation");
  const headerRef = useRef<HTMLElement | null>(null);
  const [headerHeight, setHeaderHeight] = useState(92);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const generatedFrames = useMemo(() => {
    if (drill == null) {
      return [];
    }
    return buildFramesFromKeyframes(drill.keyframes, drill.interpolations);
  }, [drill]);

  const editPresentation = useMemo(() => {
    if (drill == null) {
      return null;
    }
    const ki = clampKeyframeIndex(
      currentKeyframeIndex,
      drill.keyframes.length,
    );
    const kf = drill.keyframes[ki];
    return toDrillRenderModel(drill, kf ? [kf] : []);
  }, [drill, currentKeyframeIndex]);

  const playPresentation = useMemo(() => {
    if (drill == null) {
      return null;
    }
    return toDrillRenderModel(drill, generatedFrames);
  }, [drill, generatedFrames]);

  const renderPresentation = useMemo(() => {
    if (drill == null) {
      return null;
    }
    if (mode === "draw") {
      const k0 = drill.keyframes[0];
      return toDrillRenderModel(drill, k0 ? [k0] : []);
    }
    if (isPlaying) {
      return playPresentation ?? toDrillRenderModel(drill, generatedFrames);
    }
    return editPresentation ?? toDrillRenderModel(drill, []);
  }, [
    drill,
    mode,
    isPlaying,
    playPresentation,
    editPresentation,
    generatedFrames,
  ]);

  const movementPaths = useMemo(() => {
    if (drill == null || mode !== "draw") {
      return undefined;
    }
    const paths = buildDrawModeMovementPaths(drill);
    return paths.length > 0 ? paths : undefined;
  }, [drill, mode]);

  useLayoutEffect(() => {
    const node = headerRef.current;
    if (node == null) {
      return;
    }
    const measure = () => setHeaderHeight(node.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const clearPlaybackInterval = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearPlaybackInterval();
  }, [clearPlaybackInterval]);

  useEffect(() => {
    if (mode === "draw") {
      clearPlaybackInterval();
      setIsPlaying(false);
    }
  }, [mode, clearPlaybackInterval]);

  const keyframeCount = drill?.keyframes.length ?? 0;
  useEffect(() => {
    if (drill == null) {
      return;
    }
    setCurrentKeyframeIndex((i) =>
      clampKeyframeIndex(i, drill.keyframes.length),
    );
  }, [drill, keyframeCount]);

  useEffect(() => {
    if (generatedFrames.length === 0) {
      return;
    }
    setPlaybackFrameIndex((i) =>
      clampKeyframeIndex(i, generatedFrames.length),
    );
  }, [generatedFrames.length]);

  useEffect(() => {
    if (
      mode !== "animation" ||
      !isPlaying ||
      drill == null ||
      generatedFrames.length < 2
    ) {
      clearPlaybackInterval();
      return;
    }
    const ms = computePlaybackIntervalMs(drill.meta.fps, speedMultiplier);
    clearPlaybackInterval();
    const frameCount = generatedFrames.length;
    intervalRef.current = setInterval(() => {
      setPlaybackFrameIndex((i) => (i + 1) % frameCount);
    }, ms);
    return () => clearPlaybackInterval();
  }, [
    mode,
    isPlaying,
    speedMultiplier,
    drill,
    generatedFrames.length,
    clearPlaybackInterval,
  ]);

  const handleShow = useCallback(() => {
    clearPlaybackInterval();
    setIsPlaying(false);
    const result = parseDrillYaml(yamlInput);
    if (result.ok) {
      setDrill(result.drill);
      setParseError(null);
      setCurrentKeyframeIndex((prev) =>
        clampKeyframeIndex(prev, result.drill.keyframes.length),
      );
    } else {
      setDrill(null);
      setParseError(formatParseErrors(result.errors));
    }
  }, [yamlInput, clearPlaybackInterval]);

  const handleDrillChange = useCallback((next: Drill) => {
    setDrill(next);
    setYamlInput(serializeDrillToYaml(next));
    setParseError(null);
  }, []);

  const handleCreateNew = useCallback(() => {
    clearPlaybackInterval();
    setIsPlaying(false);
    const next = createNewDrill();
    setDrill(next);
    setYamlInput(serializeDrillToYaml(next));
    setParseError(null);
    setCurrentKeyframeIndex(0);
  }, [clearPlaybackInterval]);

  const applyDrillUpdate = useCallback((updater: (current: Drill) => Drill) => {
    setDrill((current) => {
      if (current == null) {
        return current;
      }
      const next = updater(current);
      setYamlInput(serializeDrillToYaml(next));
      setParseError(null);
      return next;
    });
  }, []);

  const handleAddKeyframe = useCallback(() => {
    if (drill == null) {
      return;
    }
    const safeIndex = clampKeyframeIndex(
      currentKeyframeIndex,
      drill.keyframes.length,
    );
    const next = addKeyframe(drill, safeIndex);
    setDrill(next);
    setYamlInput(serializeDrillToYaml(next));
    setParseError(null);
    setCurrentKeyframeIndex(safeIndex + 1);
  }, [currentKeyframeIndex, drill]);

  const handleAddPlayerToTeam = useCallback(
    (teamId: string) => {
      applyDrillUpdate((current) => addPlayer(current, teamId));
    },
    [applyDrillUpdate],
  );

  const handleAddFieldObject = useCallback(() => {
    if (drill == null) {
      return;
    }
    const safeIndex = clampKeyframeIndex(
      currentKeyframeIndex,
      drill.keyframes.length,
    );
    const next =
      elementType === "ball"
        ? addBallToFrame(drill, safeIndex)
        : addElementToFrame(drill, safeIndex, elementType);
    setDrill(next);
    setYamlInput(serializeDrillToYaml(next));
    setParseError(null);
  }, [currentKeyframeIndex, drill, elementType]);

  const handleDeleteKeyframe = useCallback(
    (index: number) => {
      if (drill == null || index <= 0) {
        return;
      }
      if (
        !window.confirm(
          `Remove keyframe ${index + 1} and all keyframes after it? This cannot be undone.`,
        )
      ) {
        return;
      }
      clearPlaybackInterval();
      setIsPlaying(false);
      applyDrillUpdate((d) => removeKeyframesFromIndex(d, index));
      const newLength = index;
      setCurrentKeyframeIndex((prev) =>
        clampKeyframeIndex(prev, newLength),
      );
    },
    [drill, applyDrillUpdate, clearPlaybackInterval],
  );

  const handleCreateInterpolation = useCallback(
    (fromIndex: number, toIndex: number, steps: number) => {
      applyDrillUpdate((current) => {
        const cleanSteps = Math.max(1, Math.floor(steps));
        const nextInterpolations = current.interpolations.filter((entry) => {
          const a = Math.min(entry.from, entry.to);
          const b = Math.max(entry.from, entry.to);
          return !(a === Math.min(fromIndex, toIndex) && b === Math.max(fromIndex, toIndex));
        });
        return {
          ...current,
          interpolations: [
            ...nextInterpolations,
            {
              from: fromIndex,
              to: toIndex,
              steps: cleanSteps,
            },
          ],
        };
      });
    },
    [applyDrillUpdate],
  );

  const togglePlay = useCallback(() => {
    setIsPlaying((p) => {
      const next = !p;
      if (next) {
        setPlaybackFrameIndex(0);
      }
      return next;
    });
  }, []);

  const handleSpeedChange = useCallback((raw: string) => {
    const n = Number(raw);
    setSpeedMultiplier(isSpeedMultiplier(n) ? n : 1);
  }, []);

  const handleExport = useCallback(async () => {
    if (drill == null || isExporting) {
      return;
    }
    setIsExporting(true);
    try {
      const base = sanitizeDrillFileBase(drill.meta.name);
      if (mode === "draw") {
        const k0 = drill.keyframes[0];
        if (k0 == null) {
          return;
        }
        const paths = buildDrawModeMovementPaths(drill);
        const model = toDrillRenderModel(drill, [k0]);
        const blob = await exportDrillToPngBlob(model, {
          showPlayerNames,
          movementPaths: paths.length > 0 ? paths : undefined,
        });
        downloadDrillExport(blob, `${base}.png`);
        setExportNotice("PNG downloaded");
      } else {
        const frames = buildFramesFromKeyframes(
          drill.keyframes,
          drill.interpolations,
        );
        const models = frames.map((f) => toDrillRenderModel(drill, [f]));
        const frameDurationMs = computePlaybackIntervalMs(
          drill.meta.fps,
          speedMultiplier,
        );
        const blob = await exportDrillToWebmBlob(models, {
          showPlayerNames,
          frameDurationMs,
        });
        downloadDrillExport(blob, `${base}.webm`);
        setExportNotice("Video ready");
      }
    } catch (e) {
      console.error(e);
      window.alert(e instanceof Error ? e.message : "Export failed");
    } finally {
      setIsExporting(false);
    }
  }, [drill, isExporting, mode, showPlayerNames, speedMultiplier]);

  useEffect(() => {
    if (exportNotice == null) {
      return;
    }
    const t = setTimeout(() => setExportNotice(null), 1800);
    return () => clearTimeout(t);
  }, [exportNotice]);

  const canAnimate =
    mode === "animation" && drill != null && generatedFrames.length > 1;
  const ELEMENT_LABELS: Record<FieldToolChoice, string> = {
    ball: "Pallone",
    cone: "Cinesino",
    big_cone: "Conetto",
    small_goal: "Porticina",
    goal: "Porta",
  };

  const safeKeyframeIndex =
    drill != null
      ? clampKeyframeIndex(currentKeyframeIndex, drill.keyframes.length)
      : 0;

  return (
    <div className="flex h-dvh max-h-dvh min-h-0 flex-1 flex-col overflow-hidden bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <header
        ref={headerRef}
        className="fixed inset-x-0 top-0 z-50 border-b border-zinc-200/80 bg-zinc-50/95 shadow-[0_8px_18px_-14px_rgba(0,0,0,0.55)] backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-950/95"
      >
        <div className="mx-auto flex w-full max-w-[1800px] flex-col gap-2 px-3 py-2 sm:px-4">
          <div className="flex w-full flex-wrap items-start gap-2">
          <section className="min-w-fit rounded-xl border border-zinc-200/90 bg-white/95 p-2.5 shadow-sm ring-1 ring-zinc-200/60 dark:border-zinc-700 dark:bg-zinc-900/90 dark:ring-zinc-800/50">
              <p className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                Drill
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCreateNew}
                  className={CONTROL_BUTTON_CLASS}
                >
                  Crea nuovo
                </button>
                <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={showPlayerNames}
                    onChange={(e) => setShowPlayerNames(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                  Nomi giocatori
                </label>
                <div
                  className="inline-flex overflow-hidden rounded-lg border border-zinc-300/90 bg-zinc-100/70 p-0.5 dark:border-zinc-600 dark:bg-zinc-800/60"
                  role="group"
                  aria-label="Modalità editor"
                >
                  <button
                    type="button"
                    onClick={() => setMode("animation")}
                    className={
                      mode === "animation"
                        ? "rounded-md bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm dark:bg-sky-500"
                        : "rounded-md px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/70 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    }
                  >
                    Animation
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("draw")}
                    className={
                      mode === "draw"
                        ? "rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm dark:bg-emerald-500"
                        : "rounded-md px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/70 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    }
                  >
                    Draw
                  </button>
                </div>
                <span className="rounded-md border border-zinc-300/80 bg-zinc-100/80 px-2 py-1 text-[11px] font-semibold tracking-wide text-zinc-600 dark:border-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-200">
                  {mode === "animation" ? "MODE: ANIMATION" : "MODE: DRAW"}
                </span>
                <button
                  type="button"
                  onClick={togglePlay}
                  disabled={!canAnimate}
                  className={PRIMARY_BUTTON_CLASS}
                >
                  {isPlaying ? "Stop" : "Play"}
                </button>
                <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                  Velocità
                  <select
                    className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    value={speedMultiplier}
                    onChange={(e) => handleSpeedChange(e.target.value)}
                  >
                    {SPEED_OPTIONS.map((opt) => (
                      <option key={opt.label} value={String(opt.value)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => void handleExport()}
                  disabled={drill == null || isExporting}
                  className={CONTROL_BUTTON_CLASS}
                >
                  {isExporting
                    ? mode === "draw"
                      ? "Exporting PNG…"
                      : "Recording video…"
                    : "Export"}
                </button>
                {isExporting ? (
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {mode === "draw" ? "PNG" : "WebM"}
                  </span>
                ) : null}
                {exportNotice != null ? (
                  <span className="rounded-md bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                    {exportNotice}
                  </span>
                ) : null}
              </div>
          </section>

          <section className="min-w-fit rounded-xl border border-zinc-200/90 bg-white/95 p-2.5 shadow-sm ring-1 ring-zinc-200/60 dark:border-zinc-700 dark:bg-zinc-900/90 dark:ring-zinc-800/50">
              <p className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                Keyframes
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddKeyframe}
                  disabled={drill == null || drill.keyframes.length === 0}
                  className={CONTROL_BUTTON_CLASS}
                >
                  + Keyframe
                </button>
              </div>
          </section>

          <section className="min-w-fit rounded-xl border border-zinc-200/90 bg-white/95 p-2.5 shadow-sm ring-1 ring-zinc-200/60 dark:border-zinc-700 dark:bg-zinc-900/90 dark:ring-zinc-800/50">
              <p className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                Players
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {(drill?.teams ?? []).map((team) => (
                  <button
                    key={team.id}
                    type="button"
                    onClick={() => handleAddPlayerToTeam(team.id)}
                    className={CONTROL_BUTTON_CLASS}
                  >
                    + {team.name}
                  </button>
                ))}
              </div>
          </section>

          <section className="min-w-fit rounded-xl border border-zinc-200/90 bg-white/95 p-2.5 shadow-sm ring-1 ring-zinc-200/60 dark:border-zinc-700 dark:bg-zinc-900/90 dark:ring-zinc-800/50">
              <p className="mb-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                Elements
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={elementType}
                  onChange={(e) => setElementType(e.target.value as FieldToolChoice)}
                  className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="ball">{ELEMENT_LABELS.ball}</option>
                  {ELEMENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {ELEMENT_LABELS[type]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddFieldObject}
                  disabled={drill == null || drill.keyframes.length === 0}
                  className={CONTROL_BUTTON_CLASS}
                >
                  Aggiungi
                </button>
              </div>
          </section>
          </div>
          {drill != null ? (
            <div className="w-full border-t border-zinc-200 pt-2 dark:border-zinc-800">
              <KeyframeTimeline
                keyframes={drill.keyframes}
                interpolations={drill.interpolations}
                selectedIndex={safeKeyframeIndex}
                onSelectIndex={setCurrentKeyframeIndex}
                onCreateInterpolation={handleCreateInterpolation}
                onDeleteKeyframe={handleDeleteKeyframe}
              />
            </div>
          ) : null}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row lg:min-h-0" style={{ paddingTop: headerHeight }}>
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:min-h-0">
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 md:px-4 md:py-4">
            {drill != null && renderPresentation != null ? (
              <section className="flex flex-col gap-4" aria-label="Editor drill">
                <DrillEditor
                  drill={drill}
                  keyframeIndex={safeKeyframeIndex}
                  presentation={renderPresentation}
                  presentationFrameIndex={
                    mode === "draw"
                      ? 0
                      : isPlaying
                        ? playbackFrameIndex
                        : 0
                  }
                  interactionEnabled={
                    mode === "animation" && !isPlaying
                  }
                  movementPaths={movementPaths}
                  drawMode={mode === "draw"}
                  showPlayerNames={showPlayerNames}
                  onDrillChange={handleDrillChange}
                />
                <p className="text-xs text-zinc-500 dark:text-zinc-500">
                  {drill.meta.name} · {drill.meta.duration}s ·{" "}
                  {drill.meta.fps} fps · {drill.keyframes.length} keyframe
                  {drill.keyframes.length === 1 ? "" : "s"} ·{" "}
                  {generatedFrames.length}{" "}
                  {generatedFrames.length === 1
                    ? "frame generato"
                    : "frame generati"}
                  {canAnimate
                    ? ` · ${computePlaybackIntervalMs(drill.meta.fps, speedMultiplier).toFixed(0)} ms`
                    : ""}
                </p>
                {drill.keyframes.length === 1 ? (
                  <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700 dark:border-sky-900/70 dark:bg-sky-950/30 dark:text-sky-300">
                    Add a keyframe to create movement.
                  </p>
                ) : null}
              </section>
            ) : (
              <div className="flex max-w-lg flex-col gap-3 text-sm text-zinc-600 dark:text-zinc-400">
                <p>Nessun drill in anteprima.</p>
                <p>
                  Usa <strong>Crea nuovo</strong> per partire da uno schema
                  vuoto, oppure <strong>Mostra</strong> nel pannello YAML per
                  caricare il file.
                </p>
              </div>
            )}
          </div>
        </main>

        <YamlSideDrawer
          open={yamlPanelOpen}
          onOpenChange={setYamlPanelOpen}
          widthPx={yamlPanelWidth}
          onWidthChange={setYamlPanelWidth}
        >
          <YamlEditor
            variant="sidebar"
            className="flex min-h-0 flex-1 flex-col px-3 pb-3 pt-2 lg:px-4 lg:pb-4"
            value={yamlInput}
            onChange={setYamlInput}
            onShow={handleShow}
            error={parseError}
          />
        </YamlSideDrawer>
      </div>
    </div>
  );
}
