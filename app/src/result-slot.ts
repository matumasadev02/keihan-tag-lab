// D029/D032/D035: one scheduled opportunity, not a replayable room state.
// All times are integer ticks of the same simulated clock. No network input.
type Result = "success" | "failure";
type Decision = {
  now: number;
  stopped: boolean;
  endedAt: number | null;
  continuity: { through: number; receivedAt: number } | null;
  result: { value: Result; confirmedAt: number } | null;
};

function tick(value: number) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function resultSlot(deadline: number, scheduled: number) {
  if (!tick(deadline) || !tick(scheduled) || scheduled < deadline) {
    throw new RangeError("invalid result slot");
  }
  let consumed = false;
  return ({ now, stopped, endedAt, continuity, result }: Decision) => {
    if (consumed || !tick(now)) return null;
    if (stopped || (endedAt !== null && (!tick(endedAt) || endedAt <= now))) {
      consumed = true;
      return null;
    }
    if (now < scheduled) return null;
    // Missing the slot consumes it too. Never make up a skipped notification.
    consumed = true;
    if (now !== scheduled) return null;
    if (!continuity || !tick(continuity.receivedAt) || !tick(continuity.through)
        || continuity.through > continuity.receivedAt || continuity.receivedAt > scheduled || continuity.through < scheduled) return null;
    if (!result || !tick(result.confirmedAt) || result.confirmedAt > scheduled ||
        (result.value !== "success" && result.value !== "failure")) return { status: "pending" } as const;
    return { status: result.value };
  };
}
