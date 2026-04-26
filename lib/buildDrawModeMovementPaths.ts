import type { Ball, Drill, DrillTeam, DrillPlayer } from "./drillTypes";

export type MovementPathKind = "player" | "ball";

export interface MovementPathSegment {
  kind: MovementPathKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  /** Ball paths use dashed style */
  dashed?: boolean;
}

function teamPrimaryById(teams: readonly DrillTeam[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const t of teams) {
    m.set(t.id, t.primaryColor);
  }
  return m;
}

function playerTeamPrimary(
  player: DrillPlayer,
  teamColors: ReadonlyMap<string, string>,
): string {
  return teamColors.get(player.team) ?? "#2563eb";
}

function ballsById(balls: readonly Ball[]): Map<string, Ball> {
  const m = new Map<string, Ball>();
  for (const b of balls) {
    m.set(b.id, b);
  }
  return m;
}

/**
 * Linear movement segments between consecutive keyframes (for Draw Mode overlay).
 * Players use team primary color; balls use a neutral light stroke with dashed style.
 */
export function buildDrawModeMovementPaths(drill: Drill): MovementPathSegment[] {
  const { keyframes, players, teams } = drill;
  if (keyframes.length < 2) {
    return [];
  }
  const teamColors = teamPrimaryById(teams);
  const playerById = new Map(players.map((p) => [p.id, p]));
  const out: MovementPathSegment[] = [];

  for (let i = 0; i < keyframes.length - 1; i += 1) {
    const A = keyframes[i];
    const B = keyframes[i + 1];
    const playerIds = new Set([
      ...Object.keys(A.players),
      ...Object.keys(B.players),
    ]);
    for (const pid of playerIds) {
      const pa = A.players[pid];
      const pb = B.players[pid];
      if (!pa || !pb) {
        continue;
      }
      const player = playerById.get(pid);
      const stroke = player
        ? playerTeamPrimary(player, teamColors)
        : "#64748b";
      out.push({
        kind: "player",
        x1: pa.x,
        y1: pa.y,
        x2: pb.x,
        y2: pb.y,
        stroke,
      });
    }
    const ballsA = ballsById(A.balls);
    const ballsB = ballsById(B.balls);
    const ballIds = new Set([...ballsA.keys(), ...ballsB.keys()]);
    for (const bid of ballIds) {
      const ba = ballsA.get(bid);
      const bb = ballsB.get(bid);
      if (!ba || !bb) {
        continue;
      }
      out.push({
        kind: "ball",
        x1: ba.x,
        y1: ba.y,
        x2: bb.x,
        y2: bb.y,
        stroke: "rgba(248, 250, 252, 0.72)",
        dashed: true,
      });
    }
  }
  return out;
}
