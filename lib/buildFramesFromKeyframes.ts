import type {
  Ball,
  Drill,
  DrillFrame,
  DrillInterpolation,
  DrillKeyframe,
  DrillRenderModel,
  FieldElement,
  FramePlayerPositions,
  Vec2,
} from "./drillTypes";

const DEFAULT_INTERPOLATION_STEPS = 12;

function clonePlayerPositions(pos: FramePlayerPositions): FramePlayerPositions {
  return Object.fromEntries(
    Object.entries(pos).map(([k, v]) => [k, { x: v.x, y: v.y }]),
  );
}

function cloneBalls(balls: readonly Ball[]): Ball[] {
  return balls.map((b) => ({ ...b }));
}

function cloneElements(els: readonly FieldElement[]): FieldElement[] {
  return els.map((e) => {
    const next: FieldElement = {
      id: e.id,
      type: e.type,
      x: e.x,
      y: e.y,
    };
    if (e.rotation !== undefined) {
      next.rotation = e.rotation;
    }
    if (e.color !== undefined) {
      next.color = e.color;
    }
    return next;
  });
}

function snapshotKeyframe(k: DrillKeyframe, t: number): DrillFrame {
  return {
    t,
    players: clonePlayerPositions(k.players),
    balls: cloneBalls(k.balls),
    elements: cloneElements(k.elements),
  };
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function lerpVec2(a: Vec2, b: Vec2, u: number): Vec2 {
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) };
}

function lerpPlayerMaps(
  a: FramePlayerPositions,
  b: FramePlayerPositions,
  u: number,
): FramePlayerPositions {
  const ids = new Set([...Object.keys(a), ...Object.keys(b)]);
  const out: FramePlayerPositions = {};
  for (const id of ids) {
    const pa = a[id];
    const pb = b[id];
    if (pa && pb) {
      out[id] = lerpVec2(pa, pb, u);
    } else if (pa) {
      out[id] = { ...pa };
    } else if (pb) {
      out[id] = { ...pb };
    }
  }
  return out;
}

function lerpBalls(a: readonly Ball[], b: readonly Ball[], u: number): Ball[] {
  const byId = new Map<string, { aa?: Ball; bb?: Ball }>();
  for (const ball of a) {
    byId.set(ball.id, { aa: ball });
  }
  for (const ball of b) {
    const cur = byId.get(ball.id) ?? {};
    cur.bb = ball;
    byId.set(ball.id, cur);
  }
  const out: Ball[] = [];
  for (const [, pair] of byId) {
    const { aa, bb } = pair;
    if (aa && bb) {
      out.push({
        id: aa.id,
        x: lerp(aa.x, bb.x, u),
        y: lerp(aa.y, bb.y, u),
      });
    } else if (aa) {
      out.push({ ...aa });
    } else if (bb) {
      out.push({ ...bb });
    }
  }
  out.sort((x, y) => x.id.localeCompare(y.id));
  return out;
}

function lerpElements(
  a: readonly FieldElement[],
  b: readonly FieldElement[],
  u: number,
): FieldElement[] {
  const byId = new Map<string, { aa?: FieldElement; bb?: FieldElement }>();
  for (const el of a) {
    byId.set(el.id, { aa: el });
  }
  for (const el of b) {
    const cur = byId.get(el.id) ?? {};
    cur.bb = el;
    byId.set(el.id, cur);
  }
  const out: FieldElement[] = [];
  for (const [, pair] of byId) {
    const { aa, bb } = pair;
    if (aa && bb) {
      const next: FieldElement = {
        id: aa.id,
        type: aa.type,
        x: lerp(aa.x, bb.x, u),
        y: lerp(aa.y, bb.y, u),
      };
      const ra = aa.rotation;
      const rb = bb.rotation;
      if (ra !== undefined && rb !== undefined) {
        next.rotation = lerp(ra, rb, u);
      } else if (ra !== undefined) {
        next.rotation = ra;
      } else if (rb !== undefined) {
        next.rotation = rb;
      }
      const ca = aa.color;
      const cb = bb.color;
      if (ca !== undefined || cb !== undefined) {
        next.color = u < 0.5 ? (ca ?? cb) : (cb ?? ca);
      }
      out.push(next);
    } else if (aa) {
      out.push(cloneElements([aa])[0]);
    } else if (bb) {
      out.push(cloneElements([bb])[0]);
    }
  }
  out.sort((x, y) => x.id.localeCompare(y.id));
  return out;
}

function interpolateBetween(
  a: DrillKeyframe,
  b: DrillKeyframe,
  u: number,
): DrillFrame {
  const clamped = Math.min(1, Math.max(0, u));
  return {
    t: lerp(a.t, b.t, clamped),
    players: lerpPlayerMaps(a.players, b.players, clamped),
    balls: lerpBalls(a.balls, b.balls, clamped),
    elements: lerpElements(a.elements, b.elements, clamped),
  };
}

function resolveKeyframeReference(
  keyframes: readonly DrillKeyframe[],
  ref: number,
): number | null {
  if (Number.isInteger(ref) && ref >= 0 && ref < keyframes.length) {
    return ref;
  }
  const tIndex = keyframes.findIndex((k) => k.t === ref);
  return tIndex >= 0 ? tIndex : null;
}

function stepsByAdjacentPair(
  keyframes: readonly DrillKeyframe[],
  interpolations: readonly DrillInterpolation[],
): Map<number, number> {
  const map = new Map<number, number>();
  for (const interpolation of interpolations) {
    const fromIndex = resolveKeyframeReference(keyframes, interpolation.from);
    const toIndex = resolveKeyframeReference(keyframes, interpolation.to);
    if (fromIndex == null || toIndex == null || fromIndex === toIndex) {
      continue;
    }
    const start = Math.min(fromIndex, toIndex);
    const end = Math.max(fromIndex, toIndex);
    if (end - start !== 1) {
      continue;
    }
    map.set(start, Math.max(1, Math.floor(interpolation.steps)));
  }
  return map;
}

/**
 * Builds discrete playback frames from keyframes using linear interpolation on `t`.
 * Renderer and playback should use this output, not raw keyframes.
 */
export function buildFramesFromKeyframes(
  keyframes: readonly DrillKeyframe[],
  interpolations: readonly DrillInterpolation[] = [],
): DrillFrame[] {
  if (keyframes.length === 0) {
    return [];
  }
  if (keyframes.length === 1) {
    return [snapshotKeyframe(keyframes[0], keyframes[0].t)];
  }
  const pairSteps = stepsByAdjacentPair(keyframes, interpolations);
  const out: DrillFrame[] = [];
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    const steps = pairSteps.get(i) ?? DEFAULT_INTERPOLATION_STEPS;
    const jStart = i === 0 ? 0 : 1;
    for (let j = jStart; j <= steps; j += 1) {
      const u = steps === 0 ? 1 : j / steps;
      out.push(interpolateBetween(a, b, u));
    }
  }
  if (out.length === 0) {
    return [snapshotKeyframe(keyframes[0], keyframes[0].t)];
  }
  return out;
}

/** Builds the render model consumed by `DrillRenderer` (never pass raw keyframes there). */
export function toDrillRenderModel(
  drill: Drill,
  frames: readonly DrillFrame[],
): DrillRenderModel {
  return {
    meta: drill.meta,
    field: drill.field,
    teams: drill.teams,
    players: drill.players,
    frames: [...frames],
  };
}
