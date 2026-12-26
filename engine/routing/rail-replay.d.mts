export const edition: string;
export const limit: number;
export function replayRail(version: string, ids: number[]): null | {
  status: "running" | "ended";
  ownRevision: number;
  at: number;
  position: { mode: "station"; stationId: string; readyAt: number } |
    { mode: "on-train"; tripId: string; fromStationId: string; toStationId: string; arrivalAt: number };
  choices: { choiceId: number; kind: "wait" | "walk" | "board" | "advance"; stationId: string; readyAt: number }[];
};
