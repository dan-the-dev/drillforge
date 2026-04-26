import type {
  Ball,
  Drill,
  DrillInterpolation,
  DrillKeyframe,
  DrillPlayer,
  DrillTeam,
  ElementType,
  FieldElement,
  FramePlayerPositions,
  Vec2,
} from "./drillTypes";

export function clampKeyframeIndex(index: number, keyframeCount: number): number {
  if (keyframeCount <= 0) {
    return 0;
  }
  return Math.min(Math.max(0, Math.floor(index)), keyframeCount - 1);
}

function clampUnit(n: number): number {
  return Math.min(100, Math.max(0, n));
}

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

/**
 * Inserts a new keyframe after `currentKeyframeIndex`, cloning the selected keyframe
 * and assigning a unique `t` (selected `t + 1`, bumped while colliding).
 */
export function addKeyframe(drill: Drill, currentKeyframeIndex: number): Drill {
  if (drill.keyframes.length === 0) {
    return drill;
  }
  const i = clampKeyframeIndex(currentKeyframeIndex, drill.keyframes.length);
  const base = drill.keyframes[i];
  const usedT = new Set(drill.keyframes.map((k) => k.t));
  let newT = base.t + 1;
  while (usedT.has(newT)) {
    newT += 1;
  }
  const newKeyframe: DrillKeyframe = {
    t: newT,
    players: clonePlayerPositions(base.players),
    balls: cloneBalls(base.balls),
    elements: cloneElements(base.elements),
  };
  const keyframes = [
    ...drill.keyframes.slice(0, i + 1),
    newKeyframe,
    ...drill.keyframes.slice(i + 1),
  ];
  return { ...drill, keyframes };
}

function resolveKeyframeRef(
  ref: number,
  keyframes: readonly DrillKeyframe[],
): number | null {
  if (Number.isInteger(ref) && ref >= 0 && ref < keyframes.length) {
    return ref;
  }
  const i = keyframes.findIndex((k) => k.t === ref);
  return i >= 0 ? i : null;
}

function filterInterpolationsForKeyframes(
  interpolations: readonly DrillInterpolation[],
  keyframes: readonly DrillKeyframe[],
): DrillInterpolation[] {
  const len = keyframes.length;
  return interpolations.filter((intr) => {
    const a = resolveKeyframeRef(intr.from, keyframes);
    const b = resolveKeyframeRef(intr.to, keyframes);
    if (a == null || b == null) {
      return false;
    }
    if (a >= len || b >= len) {
      return false;
    }
    return true;
  });
}

/**
 * Progressive delete: keeps keyframes `[0 .. index-1]` (removes keyframe at `index` and all after).
 * Index `0` cannot be deleted (returns drill unchanged). Invalid index returns drill unchanged.
 */
export function removeKeyframesFromIndex(drill: Drill, index: number): Drill {
  const n = drill.keyframes.length;
  if (n === 0 || index <= 0 || index >= n) {
    return drill;
  }
  const keyframes = drill.keyframes.slice(0, index);
  const interpolations = filterInterpolationsForKeyframes(
    drill.interpolations,
    keyframes,
  );
  return { ...drill, keyframes, interpolations };
}

const PLAYER_ID_RE = /^p(\d+)$/i;

function nextPlayerId(players: readonly DrillPlayer[]): string {
  let maxN = 0;
  for (const p of players) {
    const m = PLAYER_ID_RE.exec(p.id);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxN) {
        maxN = n;
      }
    }
  }
  return `p${maxN + 1}`;
}

const DEFAULT_NAME_RE = /^Player (\d+)$/i;

function nextDefaultPlayerName(players: readonly DrillPlayer[]): string {
  let maxN = 0;
  for (const p of players) {
    const m = DEFAULT_NAME_RE.exec(p.name);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxN) {
        maxN = n;
      }
    }
  }
  return `Player ${maxN + 1}`;
}

function nextPlayerNumberForTeam(
  players: readonly DrillPlayer[],
  teamId: string,
): number {
  let maxN = 0;
  for (const p of players) {
    if (p.team !== teamId) {
      continue;
    }
    if (Number.isFinite(p.number) && p.number > maxN) {
      maxN = p.number;
    }
  }
  return maxN + 1;
}

const DEFAULT_POS: Vec2 = { x: 50, y: 50 };

export function addPlayer(drill: Drill, teamId: string): Drill {
  const id = nextPlayerId(drill.players);
  const name = nextDefaultPlayerName(drill.players);
  const number = nextPlayerNumberForTeam(drill.players, teamId);
  const role = number === 1 || number === 12 ? "goalkeeper" : "player";
  const player: DrillPlayer = { id, name, number, team: teamId, role };
  const players = [...drill.players, player];
  const keyframes = drill.keyframes.map((f) => ({
    ...f,
    players: { ...f.players, [id]: { ...DEFAULT_POS } },
  }));
  return { ...drill, players, keyframes };
}

export function removePlayer(drill: Drill, playerId: string): Drill {
  const players = drill.players.filter((p) => p.id !== playerId);
  const keyframes = drill.keyframes.map((f) => {
    const nextPlayers = { ...f.players };
    delete nextPlayers[playerId];
    return { ...f, players: nextPlayers };
  });
  return { ...drill, players, keyframes };
}

export function resetPlayers(drill: Drill): Drill {
  const keyframes = drill.keyframes.map((f) => ({
    ...f,
    players: {},
  }));
  return { ...drill, players: [], keyframes };
}

export function updatePlayerPosition(
  drill: Drill,
  keyframeIndex: number,
  playerId: string,
  x: number,
  y: number,
): Drill {
  const fi = clampKeyframeIndex(keyframeIndex, drill.keyframes.length);
  const keyframes = drill.keyframes.map((f, idx) => {
    if (idx !== fi) {
      return f;
    }
    if (!(playerId in f.players)) {
      return f;
    }
    return {
      ...f,
      players: {
        ...f.players,
        [playerId]: { x: clampUnit(x), y: clampUnit(y) },
      },
    };
  });
  return { ...drill, keyframes };
}

const BALL_ID_RE = /^b(\d+)$/i;

function nextBallIdInFrame(balls: readonly Ball[]): string {
  let maxN = 0;
  for (const b of balls) {
    const m = BALL_ID_RE.exec(b.id);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxN) {
        maxN = n;
      }
    }
  }
  return `b${maxN + 1}`;
}

export function addBallToFrame(drill: Drill, keyframeIndex: number): Drill {
  const fi = clampKeyframeIndex(keyframeIndex, drill.keyframes.length);
  const keyframes = drill.keyframes.map((f, idx) => {
    if (idx !== fi) {
      return f;
    }
    const id = nextBallIdInFrame(f.balls);
    return {
      ...f,
      balls: [...f.balls, { id, x: 50, y: 50 }],
    };
  });
  return { ...drill, keyframes };
}

export function removeBallFromFrame(
  drill: Drill,
  keyframeIndex: number,
  ballId: string,
): Drill {
  const fi = clampKeyframeIndex(keyframeIndex, drill.keyframes.length);
  const keyframes = drill.keyframes.map((f, idx) => {
    if (idx !== fi) {
      return f;
    }
    return { ...f, balls: f.balls.filter((b) => b.id !== ballId) };
  });
  return { ...drill, keyframes };
}

export function updateBallInFrame(
  drill: Drill,
  keyframeIndex: number,
  ballId: string,
  x: number,
  y: number,
): Drill {
  const fi = clampKeyframeIndex(keyframeIndex, drill.keyframes.length);
  const keyframes = drill.keyframes.map((f, idx) => {
    if (idx !== fi) {
      return f;
    }
    return {
      ...f,
      balls: f.balls.map((b) =>
        b.id === ballId
          ? { ...b, x: clampUnit(x), y: clampUnit(y) }
          : b,
      ),
    };
  });
  return { ...drill, keyframes };
}

const ELEMENT_ID_RE = /^e(\d+)$/i;

function nextElementIdInFrame(elements: readonly FieldElement[]): string {
  let maxN = 0;
  for (const el of elements) {
    const m = ELEMENT_ID_RE.exec(el.id);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxN) {
        maxN = n;
      }
    }
  }
  return `e${maxN + 1}`;
}

export function addElementToFrame(
  drill: Drill,
  keyframeIndex: number,
  type: ElementType,
): Drill {
  const fi = clampKeyframeIndex(keyframeIndex, drill.keyframes.length);
  const keyframes = drill.keyframes.map((f, idx) => {
    if (idx !== fi) {
      return f;
    }
    const id = nextElementIdInFrame(f.elements);
    const next: FieldElement = { id, type, x: 50, y: 50 };
    return { ...f, elements: [...f.elements, next] };
  });
  return { ...drill, keyframes };
}

export function removeElementFromFrame(
  drill: Drill,
  keyframeIndex: number,
  elementId: string,
): Drill {
  const fi = clampKeyframeIndex(keyframeIndex, drill.keyframes.length);
  const keyframes = drill.keyframes.map((f, idx) => {
    if (idx !== fi) {
      return f;
    }
    return {
      ...f,
      elements: f.elements.filter((el) => el.id !== elementId),
    };
  });
  return { ...drill, keyframes };
}

export function updateElementInFrame(
  drill: Drill,
  keyframeIndex: number,
  elementId: string,
  x: number,
  y: number,
): Drill {
  const fi = clampKeyframeIndex(keyframeIndex, drill.keyframes.length);
  const keyframes = drill.keyframes.map((f, idx) => {
    if (idx !== fi) {
      return f;
    }
    return {
      ...f,
      elements: f.elements.map((el) =>
        el.id === elementId
          ? { ...el, x: clampUnit(x), y: clampUnit(y) }
          : el,
      ),
    };
  });
  return { ...drill, keyframes };
}

export function rotateElementInFrame(
  drill: Drill,
  keyframeIndex: number,
  elementId: string,
  deltaDeg = 90,
): Drill {
  const fi = clampKeyframeIndex(keyframeIndex, drill.keyframes.length);
  const keyframes = drill.keyframes.map((f, idx) => {
    if (idx !== fi) {
      return f;
    }
    return {
      ...f,
      elements: f.elements.map((el) => {
        if (el.id !== elementId) {
          return el;
        }
        const base = el.rotation ?? 0;
        const next = ((base + deltaDeg) % 360 + 360) % 360;
        return { ...el, rotation: next };
      }),
    };
  });
  return { ...drill, keyframes };
}

export function updateTeam(
  drill: Drill,
  teamId: string,
  patch: { name?: string; primaryColor?: string; secondaryColor?: string },
): Drill {
  const teams: DrillTeam[] = drill.teams.map((t) => {
    if (t.id !== teamId) {
      return t;
    }
    return {
      ...t,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.primaryColor !== undefined
        ? { primaryColor: patch.primaryColor }
        : {}),
      ...(patch.secondaryColor !== undefined
        ? { secondaryColor: patch.secondaryColor }
        : {}),
    };
  });
  return { ...drill, teams };
}
