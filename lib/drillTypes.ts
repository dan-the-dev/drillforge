export type FieldType = "half" | "full";

export type FieldOrientation = "horizontal" | "vertical";

export interface DrillMeta {
  name: string;
  duration: number;
  fps: number;
}

export interface DrillField {
  type: FieldType;
  orientation: FieldOrientation;
}

export interface DrillTeam {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
}

export type PlayerRole = "player" | "goalkeeper";

export interface DrillPlayer {
  id: string;
  name: string;
  number: number;
  team: string;
  role?: PlayerRole;
}

export interface Vec2 {
  x: number;
  y: number;
}

export type Position = Vec2;

/** Positions keyed by player id for a single keyframe / playback frame */
export type FramePlayerPositions = Record<string, Vec2>;

export interface Ball {
  id: string;
  x: number;
  y: number;
}

export const ELEMENT_TYPES = [
  "cone",
  "big_cone",
  "small_goal",
  "goal",
] as const;

export type ElementType = (typeof ELEMENT_TYPES)[number];

export interface FieldElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  /** Degrees; optional for forward compatibility */
  rotation?: number;
  /** Optional hex fill/stroke color (e.g. #ffaa00) */
  color?: string;
}

/** Authoring state at one time; stored in YAML under `keyframes` */
export interface DrillKeyframe {
  t: number;
  players: FramePlayerPositions;
  balls: Ball[];
  elements: FieldElement[];
}

export interface DrillInterpolation {
  /** Keyframe reference: zero-based index or exact keyframe `t` value */
  from: number;
  /** Keyframe reference: zero-based index or exact keyframe `t` value */
  to: number;
  /** Number of generated in-between frames (must be >= 1) */
  steps: number;
}

/** One discrete timestep for rendering / playback (built from keyframes); same shape as a keyframe. */
export type DrillFrame = DrillKeyframe;

export interface Drill {
  meta: DrillMeta;
  field: DrillField;
  teams: DrillTeam[];
  players: DrillPlayer[];
  keyframes: DrillKeyframe[];
  interpolations: DrillInterpolation[];
}

/** Data passed to `DrillRenderer`: interpolated `frames` only, never raw keyframes. */
export type DrillRenderModel = Pick<
  Drill,
  "meta" | "field" | "teams" | "players"
> & {
  frames: DrillFrame[];
};

export type ParseDrillResult =
  | { ok: true; drill: Drill }
  | { ok: false; errors: string[] };
