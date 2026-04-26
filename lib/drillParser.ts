import yaml from "js-yaml";
import type {
  Ball,
  Drill,
  DrillField,
  DrillInterpolation,
  DrillKeyframe,
  DrillMeta,
  DrillPlayer,
  DrillTeam,
  ElementType,
  FieldElement,
  FieldOrientation,
  FieldType,
  FramePlayerPositions,
  ParseDrillResult,
  PlayerRole,
  Vec2,
} from "./drillTypes";
import { ELEMENT_TYPES } from "./drillTypes";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

const FIELD_TYPES: readonly FieldType[] = ["half", "full"];
const ORIENTATIONS: readonly FieldOrientation[] = ["horizontal", "vertical"];

function isFieldType(value: unknown): value is FieldType {
  return typeof value === "string" && FIELD_TYPES.includes(value as FieldType);
}

function isOrientation(value: unknown): value is FieldOrientation {
  return (
    typeof value === "string" &&
    ORIENTATIONS.includes(value as FieldOrientation)
  );
}

function inUnitRange(n: number): boolean {
  return n >= 0 && n <= 100;
}

function parseVec2(
  raw: unknown,
  path: string,
  errors: string[],
): Vec2 | null {
  if (!isRecord(raw)) {
    errors.push(`${path}: expected an object with x and y`);
    return null;
  }
  const { x, y } = raw;
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
    errors.push(`${path}: x and y must be finite numbers`);
    return null;
  }
  if (!inUnitRange(x) || !inUnitRange(y)) {
    errors.push(`${path}: coordinates must be between 0 and 100`);
    return null;
  }
  return { x, y };
}

function parseMeta(raw: unknown, errors: string[]): DrillMeta | null {
  if (!isRecord(raw)) {
    errors.push("meta: must be an object");
    return null;
  }
  const { name, duration, fps } = raw;
  if (!isNonEmptyString(name)) {
    errors.push("meta.name: must be a non-empty string");
  }
  if (!isFiniteNumber(duration)) {
    errors.push("meta.duration: must be a finite number");
  }
  if (!isFiniteNumber(fps)) {
    errors.push("meta.fps: must be a finite number");
  }
  if (errors.some((e) => e.startsWith("meta"))) {
    return null;
  }
  return {
    name: name as string,
    duration: duration as number,
    fps: fps as number,
  };
}

function parseField(raw: unknown, errors: string[]): DrillField | null {
  if (!isRecord(raw)) {
    errors.push("field: must be an object");
    return null;
  }
  const { type, orientation } = raw;
  if (!isFieldType(type)) {
    errors.push(`field.type: must be one of: ${FIELD_TYPES.join(", ")}`);
  }
  if (!isOrientation(orientation)) {
    errors.push(
      `field.orientation: must be one of: ${ORIENTATIONS.join(", ")}`,
    );
  }
  if (!isFieldType(type) || !isOrientation(orientation)) {
    return null;
  }
  return { type, orientation };
}

function darkenHexColor(color: string, amount: number): string {
  const hex = color.trim();
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
  if (m == null) {
    return "#1f2937";
  }
  const raw = m[1];
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  const factor = Math.min(Math.max(0, 1 - amount), 1);
  const toHex = (n: number): string =>
    Math.round(n * factor)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function parseTeams(raw: unknown, errors: string[]): DrillTeam[] | null {
  if (!Array.isArray(raw)) {
    errors.push("teams: must be an array");
    return null;
  }
  const teams: DrillTeam[] = [];
  raw.forEach((item, i) => {
    if (!isRecord(item)) {
      errors.push(`teams[${i}]: must be an object`);
      return;
    }
    const { id, name, primaryColor, secondaryColor, color } = item;
    if (!isNonEmptyString(id)) {
      errors.push(`teams[${i}].id: must be a non-empty string`);
    }
    if (!isNonEmptyString(name)) {
      errors.push(`teams[${i}].name: must be a non-empty string`);
    }
    const resolvedPrimary = isNonEmptyString(primaryColor)
      ? primaryColor
      : isNonEmptyString(color)
        ? color
        : null;
    if (resolvedPrimary == null) {
      errors.push(
        `teams[${i}].primaryColor: must be a non-empty string (or legacy color)`,
      );
    }
    if (isNonEmptyString(id) && isNonEmptyString(name) && resolvedPrimary != null) {
      const resolvedSecondary = isNonEmptyString(secondaryColor)
        ? secondaryColor
        : darkenHexColor(resolvedPrimary, 0.25);
      teams.push({
        id,
        name,
        primaryColor: resolvedPrimary,
        secondaryColor: resolvedSecondary,
      });
    }
  });
  if (errors.some((e) => e.startsWith("teams"))) {
    return null;
  }
  return teams;
}

function isPlayerRole(value: unknown): value is PlayerRole {
  return value === "player" || value === "goalkeeper";
}

function parsePlayers(
  raw: unknown,
  teamIds: Set<string>,
  errors: string[],
): DrillPlayer[] | null {
  if (!Array.isArray(raw)) {
    errors.push("players: must be an array");
    return null;
  }
  const players: DrillPlayer[] = [];
  raw.forEach((item, i) => {
    if (!isRecord(item)) {
      errors.push(`players[${i}]: must be an object`);
      return;
    }
    const { id, name, team, number, role } = item;
    const resolvedNumber = number === undefined ? 0 : number;
    if (!isFiniteNumber(resolvedNumber)) {
      errors.push(`players[${i}].number: must be a finite number when present`);
    }
    if (role !== undefined && !isPlayerRole(role)) {
      errors.push(`players[${i}].role: must be "player" or "goalkeeper"`);
    }
    if (!isNonEmptyString(id)) {
      errors.push(`players[${i}].id: must be a non-empty string`);
    }
    if (!isNonEmptyString(name)) {
      errors.push(`players[${i}].name: must be a non-empty string`);
    }
    if (!isNonEmptyString(team)) {
      errors.push(`players[${i}].team: must be a non-empty string`);
    } else if (!teamIds.has(team)) {
      errors.push(
        `players[${i}].team: unknown team "${team}" (not listed in teams)`,
      );
    }
    if (
      isNonEmptyString(id) &&
      isNonEmptyString(name) &&
      isNonEmptyString(team) &&
      teamIds.has(team) &&
      isFiniteNumber(resolvedNumber) &&
      (role === undefined || isPlayerRole(role))
    ) {
      players.push({
        id,
        name,
        team,
        number: resolvedNumber,
        role: role ?? "player",
      });
    }
  });
  if (errors.some((e) => e.startsWith("players"))) {
    return null;
  }
  return players;
}

function isElementType(value: unknown): value is ElementType {
  return (
    typeof value === "string" &&
    (ELEMENT_TYPES as readonly string[]).includes(value)
  );
}

function parseBallsForFrame(
  item: Record<string, unknown>,
  prefix: string,
  errors: string[],
): Ball[] | null {
  if ("balls" in item) {
    const raw = item.balls;
    if (!Array.isArray(raw)) {
      errors.push(`${prefix}.balls: must be an array`);
      return null;
    }
    const balls: Ball[] = [];
    const seen = new Set<string>();
    raw.forEach((entry, bi) => {
      const p = `${prefix}.balls[${bi}]`;
      if (!isRecord(entry)) {
        errors.push(`${p}: must be an object`);
        return;
      }
      const { id, x, y } = entry;
      if (!isNonEmptyString(id)) {
        errors.push(`${p}.id: must be a non-empty string`);
        return;
      }
      if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
        errors.push(`${p}: x and y must be finite numbers`);
        return;
      }
      if (!inUnitRange(x) || !inUnitRange(y)) {
        errors.push(`${p}: coordinates must be between 0 and 100`);
        return;
      }
      if (seen.has(id)) {
        errors.push(`${prefix}.balls: duplicate ball id "${id}"`);
        return;
      }
      seen.add(id);
      balls.push({ id, x, y });
    });
    if (errors.some((e) => e.startsWith(prefix) && e.includes(".balls"))) {
      return null;
    }
    return balls;
  }
  if ("ball" in item) {
    const vec = parseVec2(item.ball, `${prefix}.ball`, errors);
    if (vec == null) {
      return null;
    }
    return [{ id: "b1", x: vec.x, y: vec.y }];
  }
  errors.push(
    `${prefix}: missing "balls" array or legacy "ball" object`,
  );
  return null;
}

function parseElementsForFrame(
  item: Record<string, unknown>,
  prefix: string,
  errors: string[],
  usedIds: Set<string>,
): FieldElement[] | null {
  if (!("elements" in item)) {
    return [];
  }
  const raw = item.elements;
  if (!Array.isArray(raw)) {
    errors.push(`${prefix}.elements: must be an array`);
    return null;
  }
  const elements: FieldElement[] = [];
  raw.forEach((entry, ei) => {
    const p = `${prefix}.elements[${ei}]`;
    if (!isRecord(entry)) {
      errors.push(`${p}: must be an object`);
      return;
    }
    const { id, type, x, y, rotation, color } = entry;
    if (!isNonEmptyString(id)) {
      errors.push(`${p}.id: must be a non-empty string`);
      return;
    }
    if (usedIds.has(id)) {
      errors.push(
        `${p}.id: duplicate id "${id}" (must be unique among balls and elements in this frame)`,
      );
      return;
    }
    if (!isElementType(type)) {
      errors.push(
        `${p}.type: must be one of: ${ELEMENT_TYPES.join(", ")}`,
      );
      return;
    }
    if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
      errors.push(`${p}: x and y must be finite numbers`);
      return;
    }
    if (!inUnitRange(x) || !inUnitRange(y)) {
      errors.push(`${p}: coordinates must be between 0 and 100`);
      return;
    }
    let rot: number | undefined;
    if (rotation !== undefined) {
      if (!isFiniteNumber(rotation)) {
        errors.push(`${p}.rotation: must be a finite number when present`);
        return;
      }
      rot = rotation;
    }
    let colorHex: string | undefined;
    if (color !== undefined) {
      if (!isNonEmptyString(color)) {
        errors.push(`${p}.color: must be a non-empty string when present`);
        return;
      }
      const c = color.trim();
      if (!/^#[0-9a-fA-F]{6}$/.test(c)) {
        errors.push(
          `${p}.color: must be a #RRGGBB hex color (e.g. "#facc15")`,
        );
        return;
      }
      colorHex = c;
    }

    usedIds.add(id);
    const el: FieldElement = { id, type, x, y };
    if (rot !== undefined) {
      el.rotation = rot;
    }
    if (colorHex !== undefined) {
      el.color = colorHex;
    }
    elements.push(el);
  });
  if (errors.some((e) => e.startsWith(prefix) && e.includes(".elements"))) {
    return null;
  }
  return elements;
}

function parseKeyframeArray(
  raw: unknown,
  rootKey: "keyframes" | "frames",
  playerIds: Set<string>,
  errors: string[],
): DrillKeyframe[] | null {
  if (!Array.isArray(raw)) {
    errors.push(`${rootKey}: must be an array`);
    return null;
  }
  const keyframes: DrillKeyframe[] = [];
  raw.forEach((item, fi) => {
    const prefix = `${rootKey}[${fi}]`;
    if (!isRecord(item)) {
      errors.push(`${prefix}: must be an object`);
      return;
    }
    const { t, players: playersRaw } = item;
    if (!isFiniteNumber(t)) {
      errors.push(`${prefix}.t: must be a finite number`);
    }
    if (!isRecord(playersRaw)) {
      errors.push(`${prefix}.players: must be an object`);
    }
    const balls = parseBallsForFrame(item, prefix, errors);
    const positions: FramePlayerPositions = {};
    if (isRecord(playersRaw)) {
      for (const [pid, pos] of Object.entries(playersRaw)) {
        const vec = parseVec2(pos, `${prefix}.players.${pid}`, errors);
        if (vec) {
          if (!playerIds.has(pid)) {
            errors.push(
              `${prefix}.players: unknown player id "${pid}" (not listed in players)`,
            );
          } else {
            positions[pid] = vec;
          }
        }
      }
    }
    const usedIds = new Set<string>(
      balls != null ? balls.map((b) => b.id) : [],
    );
    const elements =
      balls != null
        ? parseElementsForFrame(item, prefix, errors, usedIds)
        : null;
    if (
      isFiniteNumber(t) &&
      isRecord(playersRaw) &&
      balls != null &&
      elements != null &&
      !errors.some((e) => e.startsWith(prefix))
    ) {
      keyframes.push({ t, players: positions, balls, elements });
    }
  });
  if (errors.some((e) => e.startsWith(rootKey))) {
    return null;
  }
  if (keyframes.length !== raw.length) {
    errors.push(`${rootKey}: one or more entries failed validation`);
    return null;
  }
  return keyframes;
}

function parseInterpolations(
  raw: unknown,
  errors: string[],
): DrillInterpolation[] | null {
  if (raw == null) {
    return [];
  }
  if (!Array.isArray(raw)) {
    errors.push("interpolations: must be an array when present");
    return null;
  }
  const out: DrillInterpolation[] = [];
  raw.forEach((entry, i) => {
    const prefix = `interpolations[${i}]`;
    if (!isRecord(entry)) {
      errors.push(`${prefix}: must be an object`);
      return;
    }
    const { from, to, steps } = entry;
    if (!isFiniteNumber(from)) {
      errors.push(`${prefix}.from: must be a finite number`);
    }
    if (!isFiniteNumber(to)) {
      errors.push(`${prefix}.to: must be a finite number`);
    }
    if (!isFiniteNumber(steps) || steps < 1 || !Number.isInteger(steps)) {
      errors.push(`${prefix}.steps: must be an integer >= 1`);
    }
    if (
      isFiniteNumber(from) &&
      isFiniteNumber(to) &&
      isFiniteNumber(steps) &&
      Number.isInteger(steps) &&
      steps >= 1
    ) {
      out.push({ from, to, steps });
    }
  });
  if (errors.some((e) => e.startsWith("interpolations"))) {
    return null;
  }
  return out;
}

function validateRootShape(data: unknown, errors: string[]): void {
  if (!isRecord(data)) {
    errors.push("Root must be a YAML object");
    return;
  }
  const keys = ["meta", "field", "teams", "players"] as const;
  for (const k of keys) {
    if (!(k in data)) {
      errors.push(`Missing required key: ${k}`);
    }
  }
  const hasKeyframes = "keyframes" in data;
  const hasFrames = "frames" in data;
  if (!hasKeyframes && !hasFrames) {
    errors.push("Missing required key: keyframes (or legacy: frames)");
  }
}

export function formatParseErrors(errors: readonly string[]): string {
  return errors.join("\n");
}

/**
 * Parses drill YAML and returns a typed {@link Drill} or a list of validation errors.
 */
export function parseDrillYaml(yamlText: string): ParseDrillResult {
  const errors: string[] = [];
  let data: unknown;
  try {
    data = yaml.load(yamlText);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { ok: false, errors: [`YAML syntax error: ${message}`] };
  }
  if (data == null) {
    return { ok: false, errors: ["YAML document is empty"] };
  }
  validateRootShape(data, errors);
  if (!isRecord(data) || errors.length > 0) {
    return { ok: false, errors: errors.length ? errors : ["Invalid document"] };
  }

  const meta = parseMeta(data.meta, errors);
  const field = parseField(data.field, errors);
  const teams = parseTeams(data.teams, errors);
  const teamIds =
    teams && teams.length > 0 ? new Set(teams.map((t) => t.id)) : new Set<string>();
  if (teams && teams.length === 0) {
    errors.push("teams: at least one team is required");
  }
  const players =
    teams && teamIds.size > 0
      ? parsePlayers(data.players, teamIds, errors)
      : null;
  const playerIds = new Set(
    players && players.length > 0 ? players.map((p) => p.id) : [],
  );
  const useKeyframesFirst = isRecord(data) && "keyframes" in data;
  const timelineRaw = useKeyframesFirst ? data.keyframes : data.frames;
  const timelineKey = useKeyframesFirst ? "keyframes" : "frames";
  const keyframes =
    meta && field && teams && players != null
      ? parseKeyframeArray(timelineRaw, timelineKey, playerIds, errors)
      : null;
  const interpolations =
    meta && field && teams && players != null
      ? parseInterpolations(data.interpolations, errors)
      : null;

  const blocking =
    !meta ||
    !field ||
    !teams ||
    players == null ||
    !keyframes ||
    interpolations == null ||
    teams.length === 0;

  if (blocking || errors.length > 0) {
    return {
      ok: false,
      errors: errors.length ? errors : ["Validation failed"],
    };
  }

  const drill: Drill = {
    meta,
    field,
    teams,
    players,
    keyframes,
    interpolations,
  };
  return { ok: true, drill };
}
