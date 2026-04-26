import yaml from "js-yaml";
import type {
  Ball,
  Drill,
  DrillInterpolation,
  FieldElement,
} from "./drillTypes";

function serializeBall(b: Ball): Record<string, number | string> {
  return { id: b.id, x: b.x, y: b.y };
}

function serializeElement(el: FieldElement): Record<string, number | string> {
  const o: Record<string, number | string> = {
    id: el.id,
    type: el.type,
    x: el.x,
    y: el.y,
  };
  if (el.rotation !== undefined) {
    o.rotation = el.rotation;
  }
  if (el.color !== undefined) {
    o.color = el.color;
  }
  return o;
}

function serializeInterpolation(i: DrillInterpolation): Record<string, number> {
  return {
    from: i.from,
    to: i.to,
    steps: i.steps,
  };
}

/**
 * Serializes a validated drill object to YAML for the editor / file export.
 */
export function serializeDrillToYaml(drill: Drill): string {
  const document = {
    meta: drill.meta,
    field: drill.field,
    teams: drill.teams,
    players: drill.players,
    keyframes: drill.keyframes.map((f) => ({
      t: f.t,
      players: { ...f.players },
      balls: f.balls.map(serializeBall),
      elements: f.elements.map(serializeElement),
    })),
    interpolations: drill.interpolations.map(serializeInterpolation),
  };
  return yaml.dump(document, {
    indent: 2,
    lineWidth: 120,
    noRefs: true,
    sortKeys: false,
    flowLevel: -1,
  });
}
