"use client";

import { clientPointToViewBox } from "@/lib/svgViewBoxPoint";
import type { BrandLogoInfo } from "@/lib/brandLogo";
import { loadBrandLogoInfo } from "@/lib/brandLogo";
import type { MovementPathSegment } from "@/lib/buildDrawModeMovementPaths";
import type {
  DrillPlayer,
  DrillRenderModel,
  DrillTeam,
  FieldElement,
} from "@/lib/drillTypes";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export interface DrillRendererProps {
  drill: DrillRenderModel;
  frameIndex: number;
  showPlayerNames?: boolean;
  onPlayerMove?: (playerId: string, x: number, y: number) => void;
  onBallMove?: (ballId: string, x: number, y: number) => void;
  onElementMove?: (elementId: string, x: number, y: number) => void;
  /** Coaching-style movement lines (e.g. Draw Mode); does not affect drill data */
  movementPaths?: readonly MovementPathSegment[];
  className?: string;
  /**
   * Inline logo for SVG (export). `undefined` = load `/logo.png` in the browser.
   * `null` = hide. Passing preloaded data avoids export races.
   */
  brandLogoInfo?: BrandLogoInfo | null;
}

function clampFrameIndex(index: number, frameCount: number): number {
  if (frameCount <= 0) {
    return 0;
  }
  return Math.min(Math.max(0, Math.floor(index)), frameCount - 1);
}

/** Shorten segment so arrow head fits; returns stem end + arrow wing points at tip */
function movementArrowGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  headLen = 0.75,
  headSpread = 0.38,
):
  | {
      sx: number;
      sy: number;
      tx: number;
      ty: number;
      wx1: number;
      wy1: number;
      wx2: number;
      wy2: number;
    }
  | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.15) {
    return null;
  }
  const ux = dx / len;
  const uy = dy / len;
  const tx = x2;
  const ty = y2;
  const sx = x2 - ux * headLen;
  const sy = y2 - uy * headLen;
  const px = -uy * headSpread;
  const py = ux * headSpread;
  return {
    sx,
    sy,
    tx,
    ty,
    wx1: sx + px,
    wy1: sy + py,
    wx2: sx - px,
    wy2: sy - py,
  };
}

function getFieldAspectRatio(field: DrillRenderModel["field"]): number {
  const long = 2;
  const short = 1;
  if (field.type === "full") {
    return field.orientation === "horizontal" ? long / short : short / long;
  }
  const halfLong = long / 2;
  return field.orientation === "horizontal"
    ? halfLong / short
    : short / halfLong;
}

interface TeamStyle {
  primary: string;
  secondary: string;
}

function buildTeamStyleLookup(teams: readonly DrillTeam[]): Map<string, TeamStyle> {
  const map = new Map<string, TeamStyle>();
  for (const t of teams) {
    map.set(t.id, { primary: t.primaryColor, secondary: t.secondaryColor });
  }
  return map;
}

function resolvePlayerColors(
  player: DrillPlayer,
  teamStyles: ReadonlyMap<string, TeamStyle>,
): { fill: string; stroke: string } {
  const team = teamStyles.get(player.team) ?? {
    primary: "#2563eb",
    secondary: "#1e3a8a",
  };
  if ((player.role ?? "player") === "goalkeeper") {
    return { fill: team.secondary, stroke: team.primary };
  }
  return { fill: team.primary, stroke: team.secondary };
}

function parseHexRgb(hexColor: string): [number, number, number] | null {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hexColor.trim());
  if (m == null) {
    return null;
  }
  const raw = m[1];
  return [
    Number.parseInt(raw.slice(0, 2), 16),
    Number.parseInt(raw.slice(2, 4), 16),
    Number.parseInt(raw.slice(4, 6), 16),
  ];
}

function highContrastText(hexColor: string): string {
  const rgb = parseHexRgb(hexColor);
  if (rgb == null) {
    return "#ffffff";
  }
  const [r, g, b] = rgb;
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 150 ? "#111827" : "#ffffff";
}

type DragKind = "player" | "ball" | "element";
type DragTarget = {
  kind: DragKind;
  id: string;
  offsetX: number;
  offsetY: number;
};

interface SnapGuide {
  x?: number;
  y?: number;
}

const GRID_SNAP_UNITS = 2;
const SNAP_THRESHOLD_PX = 8;

function clampFieldUnit(n: number): number {
  return Math.max(0, Math.min(100, n));
}

function gridSnap(value: number): number {
  return Math.round(value / GRID_SNAP_UNITS) * GRID_SNAP_UNITS;
}

function elementGlyph(el: FieldElement): ReactNode {
  const rot = el.rotation ?? 0;
  return (
    <g transform={`translate(${el.x} ${el.y}) rotate(${rot})`}>
      {glyphInner(el)}
    </g>
  );
}

const DEFAULT_MARKER_COLOR = "#facc15";
const DEFAULT_CONE_COLOR = "#fb923c";
const DEFAULT_GOAL_FRAME_COLOR = "#f1f5f9";

function clipIdForGoal(elId: string): string {
  return `goal-net-${elId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

/** Top-down goal: thick goal line + posts on south edge; thin frame on other sides; subtle net grid */
function goalTopGlyph(el: FieldElement, w: number, d: number): ReactNode {
  const hw = w / 2;
  const hd = d / 2;
  const frame = el.color ?? DEFAULT_GOAL_FRAME_COLOR;
  const clipId = clipIdForGoal(el.id);
  const inset = Math.min(0.12, w * 0.028);
  const thick = Math.max(0.2, Math.min(0.34, d * 0.12));
  const thin = Math.max(0.09, Math.min(0.14, d * 0.055));
  const postLen = Math.min(0.55, d * 0.38);
  const inner = {
    x: -hw + inset,
    y: -hd + inset,
    width: w - 2 * inset,
    height: d - 2 * inset - thick * 0.85,
  };
  const stepX = Math.max(0.34, w / 14);
  const stepY = Math.max(0.3, d / 7);
  const vertLines: ReactNode[] = [];
  for (let vx = inner.x; vx <= inner.x + inner.width + 0.001; vx += stepX) {
    vertLines.push(
      <line
        key={`gv-${vx}`}
        x1={vx}
        y1={inner.y}
        x2={vx}
        y2={inner.y + inner.height}
        stroke={frame}
        strokeOpacity={0.22}
        strokeWidth={0.05}
      />,
    );
  }
  const horizLines: ReactNode[] = [];
  for (let vy = inner.y; vy <= inner.y + inner.height + 0.001; vy += stepY) {
    horizLines.push(
      <line
        key={`gh-${vy}`}
        x1={inner.x}
        y1={vy}
        x2={inner.x + inner.width}
        y2={vy}
        stroke={frame}
        strokeOpacity={0.22}
        strokeWidth={0.05}
      />,
    );
  }

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect
            x={inner.x}
            y={inner.y}
            width={inner.width}
            height={inner.height}
          />
        </clipPath>
      </defs>
      <rect
        x={-hw + inset * 0.6}
        y={-hd + inset * 0.6}
        width={w - inset * 1.2}
        height={d - inset * 1.2}
        rx={0.06}
        fill="rgba(255,255,255,0.06)"
        stroke="none"
      />
      <g clipPath={`url(#${clipId})`}>
        {vertLines}
        {horizLines}
      </g>
      <line
        x1={-hw}
        y1={-hd}
        x2={hw}
        y2={-hd}
        stroke={frame}
        strokeWidth={thin}
        strokeLinecap="square"
        opacity={0.95}
      />
      <line
        x1={-hw}
        y1={-hd}
        x2={-hw}
        y2={hd}
        stroke={frame}
        strokeWidth={thin}
        strokeLinecap="square"
        opacity={0.95}
      />
      <line
        x1={hw}
        y1={-hd}
        x2={hw}
        y2={hd}
        stroke={frame}
        strokeWidth={thin}
        strokeLinecap="square"
        opacity={0.95}
      />
      <line
        x1={-hw}
        y1={hd}
        x2={hw}
        y2={hd}
        stroke={frame}
        strokeWidth={thick}
        strokeLinecap="butt"
      />
      <line
        x1={-hw}
        y1={hd}
        x2={-hw}
        y2={hd - postLen}
        stroke={frame}
        strokeWidth={thin * 1.35}
        strokeLinecap="round"
        opacity={0.92}
      />
      <line
        x1={hw}
        y1={hd}
        x2={hw}
        y2={hd - postLen}
        stroke={frame}
        strokeWidth={thin * 1.35}
        strokeLinecap="round"
        opacity={0.92}
      />
    </g>
  );
}

function flatMarkerGlyph(el: FieldElement): ReactNode {
  const fill = el.color ?? DEFAULT_MARKER_COLOR;
  return (
    <g>
      <circle
        r="1.22"
        fill={fill}
        stroke="rgba(15,23,42,0.38)"
        strokeWidth="0.14"
      />
      <circle r="0.44" fill="rgba(22,101,52,0.9)" stroke="rgba(0,0,0,0.22)" strokeWidth="0.06" />
    </g>
  );
}

function coneGlyph(el: FieldElement): ReactNode {
  const fill = el.color ?? DEFAULT_CONE_COLOR;
  return (
    <g>
      <rect
        x="-1.86"
        y="-1.86"
        width="3.72"
        height="3.72"
        rx="0.5"
        fill={fill}
        fillOpacity={0.34}
        stroke="rgba(15,23,42,0.3)"
        strokeWidth="0.1"
      />
      <circle r="1.32" fill={fill} stroke="rgba(15,23,42,0.4)" strokeWidth="0.14" />
      <circle r="0.48" fill="rgba(22,101,52,0.92)" stroke="rgba(0,0,0,0.24)" strokeWidth="0.06" />
    </g>
  );
}

function glyphInner(el: FieldElement): ReactNode {
  switch (el.type) {
    case "cone":
      return flatMarkerGlyph(el);
    case "big_cone":
      return coneGlyph(el);
    case "small_goal":
      return goalTopGlyph(el, 4.4, 1.8);
    case "goal":
      return goalTopGlyph(el, 10, 2.8);
    default:
      return null;
  }
}

export function DrillRenderer({
  drill,
  frameIndex,
  showPlayerNames = true,
  onPlayerMove,
  onBallMove,
  onElementMove,
  movementPaths,
  className,
  brandLogoInfo,
}: DrillRendererProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragTarget | null>(null);
  const rafRef = useRef<number | null>(null);
  const queuedPointRef = useRef<{ x: number; y: number } | null>(null);
  const [snapGuide, setSnapGuide] = useState<SnapGuide | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localBrandLogo, setLocalBrandLogo] = useState<BrandLogoInfo | null>(null);
  const [logoLayout, setLogoLayout] = useState({
    x: 82,
    y: 1.2,
    w: 16,
    h: 10,
  });
  const onPlayerMoveRef = useRef(onPlayerMove);
  const onBallMoveRef = useRef(onBallMove);
  const onElementMoveRef = useRef(onElementMove);

  useLayoutEffect(() => {
    onPlayerMoveRef.current = onPlayerMove;
    onBallMoveRef.current = onBallMove;
    onElementMoveRef.current = onElementMove;
  }, [onPlayerMove, onBallMove, onElementMove]);

  const effectiveBrandLogo =
    brandLogoInfo !== undefined ? brandLogoInfo : localBrandLogo;

  useEffect(() => {
    if (brandLogoInfo !== undefined) {
      return;
    }
    let cancelled = false;
    void loadBrandLogoInfo().then((info) => {
      if (!cancelled) {
        setLocalBrandLogo(info);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [brandLogoInfo]);

  useLayoutEffect(() => {
    if (effectiveBrandLogo == null) {
      return;
    }
    const svg = svgRef.current;
    if (svg == null) {
      return;
    }
    const update = () => {
      const cw = svg.clientWidth;
      if (cw <= 0) {
        return;
      }
      const marginPx = 12;
      const targetWpx = Math.min(100, Math.max(60, cw * 0.11));
      const mU = (marginPx / cw) * 100;
      const wU = (targetWpx / cw) * 100;
      const hU = wU / Math.max(0.25, effectiveBrandLogo.aspect);
      setLogoLayout({
        x: 100 - mU - wU,
        y: mU,
        w: wU,
        h: hU,
      });
    };
    update();
    const ro = new ResizeObserver(() => update());
    ro.observe(svg);
    return () => ro.disconnect();
  }, [effectiveBrandLogo]);

  const interactive =
    onPlayerMove != null ||
    onBallMove != null ||
    onElementMove != null;
  const aspect = getFieldAspectRatio(drill.field);
  const safeIndex = clampFrameIndex(frameIndex, drill.frames.length);
  const frame = drill.frames[safeIndex];
  if (frame == null) {
    return null;
  }
  const teamStyles = buildTeamStyleLookup(drill.teams);

  const dragHandleData = (() => {
    const players = drill.players
      .map((player) => {
        const pos = frame?.players[player.id];
        if (pos == null) {
          return null;
        }
        return { kind: "player" as const, id: player.id, x: pos.x, y: pos.y };
      })
      .filter((v): v is { kind: "player"; id: string; x: number; y: number } => v != null);
    const balls = (frame?.balls ?? []).map((b) => ({
      kind: "ball" as const,
      id: b.id,
      x: b.x,
      y: b.y,
    }));
    const elements = (frame?.elements ?? []).map((el) => ({
      kind: "element" as const,
      id: el.id,
      x: el.x,
      y: el.y,
    }));
    return [...players, ...balls, ...elements];
  })();

  const handleByKey = new Map(
    dragHandleData.map((h) => [`${h.kind}:${h.id}`, h] as const),
  );

  useEffect(() => {
    if (!interactive) {
      return;
    }
    const applyDragPoint = (ptX: number, ptY: number) => {
      const d = dragRef.current;
      const svg = svgRef.current;
      if (d == null || svg == null) {
        return;
      }
      const thresholdUnits = (SNAP_THRESHOLD_PX / Math.max(1, svg.clientWidth)) * 100;
      const rawX = clampFieldUnit(ptX - d.offsetX);
      const rawY = clampFieldUnit(ptY - d.offsetY);
      let nextX = rawX;
      let nextY = rawY;
      const guide: SnapGuide = {};

      const gx = gridSnap(rawX);
      if (Math.abs(gx - rawX) <= thresholdUnits) {
        nextX = gx;
        guide.x = gx;
      }
      const gy = gridSnap(rawY);
      if (Math.abs(gy - rawY) <= thresholdUnits) {
        nextY = gy;
        guide.y = gy;
      }

      for (const h of dragHandleData) {
        if (h.kind === d.kind && h.id === d.id) {
          continue;
        }
        if (Math.abs(h.x - rawX) <= thresholdUnits) {
          nextX = h.x;
          guide.x = h.x;
        }
        if (Math.abs(h.y - rawY) <= thresholdUnits) {
          nextY = h.y;
          guide.y = h.y;
        }
      }

      if (guide.x !== undefined || guide.y !== undefined) {
        setSnapGuide(guide);
      } else {
        setSnapGuide(null);
      }

      if (d.kind === "player") {
        onPlayerMoveRef.current?.(d.id, nextX, nextY);
      } else if (d.kind === "ball") {
        onBallMoveRef.current?.(d.id, nextX, nextY);
      } else {
        onElementMoveRef.current?.(d.id, nextX, nextY);
      }
    };
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      const svg = svgRef.current;
      if (d == null || svg == null) {
        return;
      }
      const { x, y } = clientPointToViewBox(svg, e.clientX, e.clientY);
      queuedPointRef.current = { x, y };
      if (rafRef.current == null) {
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          const q = queuedPointRef.current;
          if (q != null) {
            applyDragPoint(q.x, q.y);
          }
        });
      }
    };
    const onUp = () => {
      dragRef.current = null;
      queuedPointRef.current = null;
      setIsDragging(false);
      setSnapGuide(null);
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [dragHandleData, interactive]);

  const wrapClass = [
    "w-full max-w-3xl overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 shadow-sm dark:border-zinc-800 dark:bg-zinc-900",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const beginPlayerDrag = (id: string) => (e: React.PointerEvent) => {
    if (onPlayerMove == null) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const svg = svgRef.current;
    const handle = handleByKey.get(`player:${id}`);
    if (svg == null || handle == null) {
      return;
    }
    const pt = clientPointToViewBox(svg, e.clientX, e.clientY);
    dragRef.current = {
      kind: "player",
      id,
      offsetX: pt.x - handle.x,
      offsetY: pt.y - handle.y,
    };
    setIsDragging(true);
    (e.currentTarget as SVGElement).setPointerCapture(e.pointerId);
  };

  const beginBallDrag = (id: string) => (e: React.PointerEvent) => {
    if (onBallMove == null) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const svg = svgRef.current;
    const handle = handleByKey.get(`ball:${id}`);
    if (svg == null || handle == null) {
      return;
    }
    const pt = clientPointToViewBox(svg, e.clientX, e.clientY);
    dragRef.current = {
      kind: "ball",
      id,
      offsetX: pt.x - handle.x,
      offsetY: pt.y - handle.y,
    };
    setIsDragging(true);
    (e.currentTarget as SVGElement).setPointerCapture(e.pointerId);
  };

  const beginElementDrag = (id: string) => (e: React.PointerEvent) => {
    if (onElementMove == null) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const svg = svgRef.current;
    const handle = handleByKey.get(`element:${id}`);
    if (svg == null || handle == null) {
      return;
    }
    const pt = clientPointToViewBox(svg, e.clientX, e.clientY);
    dragRef.current = {
      kind: "element",
      id,
      offsetX: pt.x - handle.x,
      offsetY: pt.y - handle.y,
    };
    setIsDragging(true);
    (e.currentTarget as SVGElement).setPointerCapture(e.pointerId);
  };

  return (
    <div className={wrapClass} style={{ aspectRatio: aspect }}>
      <svg
        ref={svgRef}
        className={[
          "h-full w-full touch-none text-zinc-900 dark:text-zinc-100",
          isDragging ? "cursor-grabbing" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        style={interactive ? { touchAction: "none" } : undefined}
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Drill field: ${drill.meta.name}, t=${frame.t}`}
      >
        <title>{drill.meta.name}</title>
        <defs>
          <linearGradient id="pitchBase" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1f9f54" />
            <stop offset="100%" stopColor="#146c3d" />
          </linearGradient>
          <pattern
            id="pitchStripes"
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(90)"
          >
            <rect width="10" height="10" fill="rgba(255,255,255,0.035)" />
            <rect width="5" height="10" fill="rgba(0,0,0,0.06)" />
          </pattern>
          <filter id="playerShadow" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow
              dx="0"
              dy="0.35"
              stdDeviation="0.42"
              floodColor="rgba(0,0,0,0.45)"
            />
          </filter>
          <filter id="ballShadow" x="-120%" y="-120%" width="320%" height="320%">
            <feDropShadow
              dx="0"
              dy="0.28"
              stdDeviation="0.22"
              floodColor="rgba(0,0,0,0.52)"
            />
          </filter>
          <filter id="drillforgeLogoShadow" x="-35%" y="-35%" width="170%" height="170%">
            <feDropShadow
              dx="0"
              dy="0.12"
              stdDeviation="0.25"
              floodColor="rgba(0,0,0,0.45)"
            />
          </filter>
        </defs>
        <rect
          x="0.5"
          y="0.5"
          width="99"
          height="99"
          rx="1"
          fill="url(#pitchBase)"
          stroke="rgba(255,255,255,0.78)"
          strokeWidth="0.6"
        />
        <rect
          x="0.5"
          y="0.5"
          width="99"
          height="99"
          rx="1"
          fill="url(#pitchStripes)"
          opacity="0.9"
        />
        <line x1="50" y1="1.8" x2="50" y2="98.2" stroke="rgba(255,255,255,0.9)" strokeWidth="0.34" />
        <circle
          cx="50"
          cy="50"
          r="9.15"
          fill="none"
          stroke="rgba(255,255,255,0.88)"
          strokeWidth="0.34"
        />
        <circle cx="50" cy="50" r="0.42" fill="rgba(255,255,255,0.92)" />
        <rect x="0.5" y="21" width="16.5" height="58" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="0.34" />
        <rect x="0.5" y="36" width="6.2" height="28" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="0.34" />
        <circle cx="11.2" cy="50" r="0.38" fill="rgba(255,255,255,0.9)" />
        <rect x="83" y="21" width="16.5" height="58" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="0.34" />
        <rect x="93.3" y="36" width="6.2" height="28" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="0.34" />
        <circle cx="88.8" cy="50" r="0.38" fill="rgba(255,255,255,0.9)" />
        {snapGuide?.x !== undefined ? (
          <line
            x1={snapGuide.x}
            y1="0.8"
            x2={snapGuide.x}
            y2="99.2"
            stroke="rgba(56,189,248,0.58)"
            strokeWidth="0.2"
            strokeDasharray="1.2 0.9"
            className="pointer-events-none"
          />
        ) : null}
        {snapGuide?.y !== undefined ? (
          <line
            x1="0.8"
            y1={snapGuide.y}
            x2="99.2"
            y2={snapGuide.y}
            stroke="rgba(56,189,248,0.58)"
            strokeWidth="0.2"
            strokeDasharray="1.2 0.9"
            className="pointer-events-none"
          />
        ) : null}
        {drill.field.type === "half" ? (
          drill.field.orientation === "horizontal" ? (
            <line
              x1="50"
              y1="0"
              x2="50"
              y2="100"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="0.35"
              strokeDasharray="2 1.5"
            />
          ) : (
            <line
              x1="0"
              y1="50"
              x2="100"
              y2="50"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="0.35"
              strokeDasharray="2 1.5"
            />
          )
        ) : null}
        <circle
          cx="50"
          cy="50"
          r="9"
          fill="none"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="0.35"
        />
        {movementPaths != null && movementPaths.length > 0 ? (
          <g className="pointer-events-none" aria-hidden>
            {movementPaths.map((seg, idx) => {
              const geom = movementArrowGeometry(
                seg.x1,
                seg.y1,
                seg.x2,
                seg.y2,
                seg.kind === "ball" ? 0.65 : 0.75,
                seg.kind === "ball" ? 0.32 : 0.38,
              );
              const dash = seg.dashed === true ? "1.7 1.15" : undefined;
              const opacity = seg.kind === "ball" ? 0.86 : 0.66;
              return (
                <g key={`mv-${idx}-${seg.kind}-${seg.x1}-${seg.y1}`} opacity={opacity}>
                  {geom != null ? (
                    <>
                      <line
                        x1={seg.x1}
                        y1={seg.y1}
                        x2={geom.sx}
                        y2={geom.sy}
                        stroke={seg.stroke}
                        strokeWidth={seg.kind === "ball" ? 0.36 : 0.4}
                        strokeLinecap="round"
                        strokeDasharray={dash}
                      />
                      <line
                        x1={geom.wx1}
                        y1={geom.wy1}
                        x2={geom.tx}
                        y2={geom.ty}
                        stroke={seg.stroke}
                        strokeWidth={0.33}
                        strokeLinecap="round"
                      />
                      <line
                        x1={geom.wx2}
                        y1={geom.wy2}
                        x2={geom.tx}
                        y2={geom.ty}
                        stroke={seg.stroke}
                        strokeWidth={0.33}
                        strokeLinecap="round"
                      />
                    </>
                  ) : (
                    <line
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      stroke={seg.stroke}
                      strokeWidth={seg.kind === "ball" ? 0.36 : 0.4}
                      strokeLinecap="round"
                      strokeDasharray={dash}
                    />
                  )}
                </g>
              );
            })}
          </g>
        ) : null}
        {frame.elements.map((el) => (
          <g key={el.id}>
            {elementGlyph(el)}
            {onElementMove != null ? (
              <circle
                cx={el.x}
                cy={el.y}
                r="2.2"
                fill="transparent"
                style={{ cursor: isDragging ? "grabbing" : "grab" }}
                onPointerDown={beginElementDrag(el.id)}
              />
            ) : null}
          </g>
        ))}
        {drill.players.map((player) => {
          const pos = frame.players[player.id];
          if (pos == null) {
            return null;
          }
          const playerColors = resolvePlayerColors(player, teamStyles);
          const numberText = String(Number.isFinite(player.number) ? player.number : 0);
          const textColor = highContrastText(playerColors.fill);
          const canDrag = onPlayerMove != null;
          return (
            <g key={player.id} className="group">
              <circle
                cx={pos.x}
                cy={pos.y + 0.42}
                r="1.85"
                fill="rgba(0,0,0,0.26)"
                className="transition-opacity duration-150 group-hover:opacity-95"
              />
              <circle
                cx={pos.x}
                cy={pos.y}
                r="2.03"
                fill={playerColors.fill}
                stroke={playerColors.stroke}
                strokeWidth="0.39"
                filter="url(#playerShadow)"
                className="transition-opacity duration-150 group-hover:opacity-95"
                style={{ cursor: canDrag ? (isDragging ? "grabbing" : "grab") : undefined }}
                onPointerDown={canDrag ? beginPlayerDrag(player.id) : undefined}
              />
              <text
                x={pos.x}
                y={pos.y + 0.2}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="1.72"
                fontWeight="700"
                fill={textColor}
                stroke={textColor === "#ffffff" ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.4)"}
                strokeWidth="0.1"
                paintOrder="stroke"
                className="pointer-events-none select-none font-sans"
              >
                {numberText}
              </text>
              {showPlayerNames ? (
                <text
                  x={pos.x}
                  y={pos.y + 3.9}
                  textAnchor="middle"
                  dominantBaseline="hanging"
                  fontSize="0.94"
                  fill="rgba(241,245,249,0.78)"
                  stroke="rgba(0,0,0,0.34)"
                  strokeWidth="0.06"
                  paintOrder="stroke"
                  className="pointer-events-none select-none font-sans"
                >
                  {player.name}
                </text>
              ) : null}
            </g>
          );
        })}
        {frame.balls.map((ball) => (
          <g
            key={ball.id}
            style={{
              cursor: onBallMove != null ? (isDragging ? "grabbing" : "grab") : undefined,
            }}
            onPointerDown={
              onBallMove != null ? beginBallDrag(ball.id) : undefined
            }
          >
            <circle
              cx={ball.x}
              cy={ball.y + 0.26}
              r="0.92"
              fill="rgba(0,0,0,0.25)"
            />
            <circle
              cx={ball.x}
              cy={ball.y}
              r="1.05"
              fill="#f8fafc"
              stroke="#111827"
              strokeWidth="0.12"
              filter="url(#ballShadow)"
            />
            <polygon
              points={`${ball.x},${ball.y - 0.45} ${ball.x - 0.28},${ball.y - 0.12} ${ball.x + 0.28},${ball.y - 0.12}`}
              fill="#111827"
            />
            <polygon
              points={`${ball.x - 0.46},${ball.y + 0.2} ${ball.x - 0.12},${ball.y + 0.05} ${ball.x - 0.17},${ball.y + 0.42}`}
              fill="#111827"
            />
            <polygon
              points={`${ball.x + 0.46},${ball.y + 0.2} ${ball.x + 0.12},${ball.y + 0.05} ${ball.x + 0.17},${ball.y + 0.42}`}
              fill="#111827"
            />
          </g>
        ))}
        {effectiveBrandLogo != null ? (
          <g
            className="pointer-events-none select-none"
            opacity={0.9}
            filter="url(#drillforgeLogoShadow)"
            aria-hidden
          >
            <image
              href={effectiveBrandLogo.dataUrl}
              x={logoLayout.x}
              y={logoLayout.y}
              width={logoLayout.w}
              height={logoLayout.h}
              preserveAspectRatio="xMidYMid meet"
            />
          </g>
        ) : null}
      </svg>
    </div>
  );
}
