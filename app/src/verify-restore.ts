import { verifiedRail } from "./rail.js";
// Read JSON lines from the isolated restore only. No network or database writes.
import { createInterface } from "node:readline";
import { verifiedJournal, type Room } from "./lobby.js";

let rooms = 0;
let simulations = 0;
let stopped = 0;
try {
  for await (const line of createInterface({ input: process.stdin })) {
    const room: Room = JSON.parse(line);
    if ((room.simulation?.version !== 2 && room.simulation?.version !== 3 &&
         room.simulation?.version !== 4 && room.rail_log?.length) || room.journal_ok !== true ||
        (room.safety_stopped && (room.host_ready || room.guest_ready)) ||
        (room.simulation !== null && (!room.guest_key || !(room.simulation.version === 1 ? verifiedJournal(room) : verifiedRail(room)) ||
          (!room.safety_stopped && (!room.host_ready || !room.guest_ready))))) {
      throw new Error("invalid restored room");
    }
    rooms++;
    if (room.simulation !== null) simulations++;
    if (room.safety_stopped) stopped++;
  }
  console.log(JSON.stringify({ rooms, simulations, stopped }));
} catch {
  console.error("Restore validation failed");
  process.exitCode = 1;
}
