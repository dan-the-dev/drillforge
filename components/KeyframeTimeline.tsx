import type { DrillInterpolation, DrillKeyframe } from "@/lib/drillTypes";
import { useEffect, useMemo, useState } from "react";

export interface KeyframeTimelineProps {
  keyframes: readonly DrillKeyframe[];
  interpolations: readonly DrillInterpolation[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onCreateInterpolation: (fromIndex: number, toIndex: number, steps: number) => void;
  /** Progressive delete from this index (not shown for index 0). */
  onDeleteKeyframe: (index: number) => void;
}

const ZOOM_LEVELS = [0.8, 1, 1.25, 1.5, 2] as const;
const BASE_ITEM_WIDTH = 72;

export function KeyframeTimeline({
  keyframes,
  interpolations,
  selectedIndex,
  onSelectIndex,
  onCreateInterpolation,
  onDeleteKeyframe,
}: KeyframeTimelineProps) {
  const [zoomIndex, setZoomIndex] = useState(1);
  const [editingSegment, setEditingSegment] = useState<number | null>(null);
  const [stepsDraft, setStepsDraft] = useState("20");

  useEffect(() => {
    setEditingSegment(null);
  }, [keyframes.length]);

  if (keyframes.length === 0) {
    return null;
  }

  const zoom = ZOOM_LEVELS[zoomIndex];
  const itemWidth = Math.max(60, Math.round(BASE_ITEM_WIDTH * zoom));
  const segmentWidth = Math.max(52, Math.round(itemWidth * 0.92));
  const lineInset = Math.round(itemWidth / 2);
  const timelineWidth = Math.max(
    keyframes.length * itemWidth + (keyframes.length - 1) * segmentWidth,
    itemWidth,
  );
  const canZoomOut = zoomIndex > 0;
  const canZoomIn = zoomIndex < ZOOM_LEVELS.length - 1;

  const segmentStepsByLeftIndex = useMemo(() => {
    const resolveRef = (ref: number): number | null => {
      if (Number.isInteger(ref) && ref >= 0 && ref < keyframes.length) {
        return ref;
      }
      const byT = keyframes.findIndex((k) => k.t === ref);
      return byT >= 0 ? byT : null;
    };
    const map = new Map<number, number>();
    for (const interpolation of interpolations) {
      const from = resolveRef(interpolation.from);
      const to = resolveRef(interpolation.to);
      if (from == null || to == null || from === to) {
        continue;
      }
      const left = Math.min(from, to);
      const right = Math.max(from, to);
      if (right - left === 1) {
        map.set(left, interpolation.steps);
      }
    }
    return map;
  }, [interpolations, keyframes]);

  const gridTemplateColumns = useMemo(() => {
    if (keyframes.length === 1) {
      return `${itemWidth}px`;
    }
    const cols: string[] = [];
    for (let i = 0; i < keyframes.length; i += 1) {
      cols.push(`${itemWidth}px`);
      if (i < keyframes.length - 1) {
        cols.push(`${segmentWidth}px`);
      }
    }
    return cols.join(" ");
  }, [itemWidth, keyframes.length, segmentWidth]);

  const handleStartCreate = (leftIndex: number) => {
    const existing = segmentStepsByLeftIndex.get(leftIndex);
    setStepsDraft(String(existing ?? 20));
    setEditingSegment(leftIndex);
  };

  const handleConfirmCreate = (leftIndex: number) => {
    const parsed = Number.parseInt(stepsDraft, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      return;
    }
    onCreateInterpolation(leftIndex, leftIndex + 1, parsed);
    setEditingSegment(null);
  };

  return (
    <div
      className="w-full rounded-xl border border-zinc-200/90 bg-white/95 px-4 py-3 shadow-sm ring-1 ring-zinc-200/50 backdrop-blur-sm dark:border-zinc-700 dark:bg-zinc-900/90 dark:ring-zinc-800/60"
      role="tablist"
      aria-label="Keyframe timeline"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Keyframes
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoomIndex((z) => Math.max(0, z - 1))}
            disabled={!canZoomOut}
            className="h-7 w-7 rounded-md border border-zinc-300 bg-white text-sm font-semibold text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            aria-label="Zoom out timeline"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setZoomIndex((z) => Math.min(ZOOM_LEVELS.length - 1, z + 1))}
            disabled={!canZoomIn}
            className="h-7 w-7 rounded-md border border-zinc-300 bg-white text-sm font-semibold text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            aria-label="Zoom in timeline"
          >
            +
          </button>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="relative" style={{ width: `${timelineWidth}px`, minWidth: `${timelineWidth}px` }}>
          <div
            className="pointer-events-none absolute h-px bg-zinc-300 dark:bg-zinc-600"
            style={{
              top: "8px",
              left: `${lineInset}px`,
              right: `${lineInset}px`,
            }}
            aria-hidden
          />
          <div
            className="relative grid items-start"
            style={{ gridTemplateColumns }}
          >
            {keyframes.map((k, i) => {
              const selected = i === selectedIndex;
              return (
                <div key={`node-${i}-${k.t}`} className="contents">
                  <div className="flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => onSelectIndex(i)}
                      title={`Keyframe ${i + 1} (t=${k.t})`}
                      className={[
                        "relative z-10 h-4.5 w-4.5 rounded-full border-2 transition-all duration-150",
                        selected
                          ? "scale-110 border-sky-600 bg-sky-500 shadow-[0_0_0_4px_rgba(14,165,233,0.28)] dark:border-sky-400 dark:bg-sky-400"
                          : "border-zinc-400 bg-white hover:scale-105 hover:border-zinc-600 hover:bg-zinc-100 dark:border-zinc-500 dark:bg-zinc-800 dark:hover:border-zinc-300 dark:hover:bg-zinc-700",
                      ].join(" ")}
                    />
                    <span
                      className={[
                        "text-xs font-semibold",
                        selected
                          ? "text-sky-700 dark:text-sky-300"
                          : "text-zinc-700 dark:text-zinc-200",
                      ].join(" ")}
                    >
                      {i + 1}
                    </span>
                    <span className="text-[10px] leading-none text-zinc-500 dark:text-zinc-400">
                      t={k.t}
                    </span>
                    {i > 0 ? (
                      <button
                        type="button"
                        className="mt-0.5 rounded p-0.5 text-[10px] font-medium leading-none text-zinc-400 hover:bg-red-50 hover:text-red-700 dark:text-zinc-500 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                        title={`Remove keyframe ${i + 1} and all after`}
                        aria-label={`Remove keyframe ${i + 1} and all following`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onDeleteKeyframe(i);
                        }}
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                  {i < keyframes.length - 1 ? (
                    <div className="relative flex flex-col items-center gap-1.5">
                      <div className="h-4" aria-hidden />
                      {editingSegment === i ? (
                        <div className="flex items-center gap-1 rounded-md border border-zinc-300 bg-white p-1 dark:border-zinc-600 dark:bg-zinc-900">
                          <input
                            type="number"
                            min={1}
                            value={stepsDraft}
                            onChange={(e) => setStepsDraft(e.target.value)}
                            className="w-14 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-xs dark:border-zinc-600 dark:bg-zinc-900"
                          />
                          <button
                            type="button"
                            onClick={() => handleConfirmCreate(i)}
                            className="rounded bg-sky-600 px-1.5 py-0.5 text-xs font-medium text-white hover:bg-sky-500"
                          >
                            OK
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSegment(null)}
                            className="rounded border border-zinc-300 px-1.5 py-0.5 text-xs hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStartCreate(i)}
                            className="relative z-10 rounded-full border border-zinc-300 bg-white px-2 py-0.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                            title={`Add interpolation between ${i + 1} and ${i + 2}`}
                          >
                            +
                          </button>
                          {segmentStepsByLeftIndex.get(i) != null ? (
                            <span className="text-[10px] leading-none text-zinc-500 dark:text-zinc-400">
                              ({segmentStepsByLeftIndex.get(i)})
                            </span>
                          ) : (
                            <span className="text-[10px] leading-none text-zinc-400 dark:text-zinc-500">
                              (auto)
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
