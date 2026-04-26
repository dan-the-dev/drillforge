import type { Drill } from "./drillTypes";

/**
 * Drill vuoto con meta, campo, due squadre (nomi e colori di default) e un solo keyframe iniziale (t=0).
 */
export function createNewDrill(): Drill {
  return {
    meta: {
      name: "Nuovo drill",
      duration: 60,
      fps: 2,
    },
    field: {
      type: "half",
      orientation: "horizontal",
    },
    teams: [
      {
        id: "team_a",
        name: "Inter",
        primaryColor: "#0f172a",
        secondaryColor: "#2563eb",
      },
      {
        id: "team_b",
        name: "Milan",
        primaryColor: "#dc2626",
        secondaryColor: "#111111",
      },
    ],
    players: [],
    keyframes: [
      {
        t: 0,
        players: {},
        balls: [],
        elements: [],
      },
    ],
    interpolations: [],
  };
}
