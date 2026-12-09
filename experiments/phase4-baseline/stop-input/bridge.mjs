import { inspectReceipts } from '../input-contract/contract.mjs';
import { adjudicateInning } from '../../../engine/adjudication/adjudicate.mjs';

// Research-only bridge for already classified synthetic capture evidence.
// No authentication, physical proof, late-claim decision, or automatic settlement.
export function prepareStopInput(scope, config, records, localSafetyTick = null) {
  if (scope.inningId !== config.inning || !scope.teamIds.includes(config.runner) ||
      config.hunters.some(h => !scope.teamIds.includes(h))) throw new TypeError('scope mismatch');
  const validTick = n => Number.isSafeInteger(n) && n >= 0;
  const cap = config.s + config.T;
  if (![config.s, config.T, config.W, config.now, config.hard, cap].every(validTick) ||
      config.T === 0 || config.hard < config.s || config.now < config.s) throw new RangeError('clock');
  const bound = Math.min(cap, config.hard);
  if (localSafetyTick !== null && (!validTick(localSafetyTick) ||
      localSafetyTick < config.s || localSafetyTick > config.now || localSafetyTick > bound))
    throw new RangeError('local safety tick');
  // Local safety is an independent local fact, not an inference from receipts.
  const safety = localSafetyTick === null ? null : { kind: 'safety', tick: localSafetyTick };
  const rows = inspectReceipts(records, scope);
  // A full batch is only an offline diagnostic; do not replay historical notices.
  if (rows.some(r => !['candidate','repeat'].includes(r.status)) ||
      records.some(e => e.receivedAt > config.now))
    return { kind: 'review-required', reason: 'receipt-conflict-or-future', localSafety: safety };
  const raw = [];
  const stops = safety ? [safety] : [];
  for (const row of rows) {
    if (row.status !== 'candidate') continue;
    const e = records[row.index];
    // Do not silently discard unsupported event classes or ambiguous evidence.
    if (e.type !== 'event' || e.kind !== 'capture-report' ||
        !config.hunters.includes(e.ownerId) ||
        !['eligible','hold','invalid'].includes(e.payload.classification))
      return { kind: 'review-required', reason: 'unsupported-record', localSafety: safety };
    if (e.occurredAt < config.s || e.occurredAt >= bound || e.receivedAt >= bound ||
        e.receivedAt - e.occurredAt > config.W)
      return { kind: 'review-required', reason: 'timing-outside-bridge', localSafety: safety };
    if (e.payload.classification === 'hold')
      return { kind: 'review-required', reason: 'unresolved-evidence', localSafety: safety };
    if (e.payload.classification === 'invalid') continue;
    if (safety && safety.tick <= e.receivedAt) continue;
    stops.push({ kind: 'capture', tick: e.receivedAt });
    raw.push({ gate: true, inning: e.inningId, id: e.id, seq: e.receiptSequence,
      actor: e.ownerId, tick: e.occurredAt, receipt: e.receivedAt,
      resolvedAt: e.receivedAt, verdict: 'verified', kind: 'capture', target: null });
  }
  const priority = { safety: 0, capture: 1 };
  stops.sort((a,b) => a.tick-b.tick || priority[a.kind]-priority[b.kind]);
  raw.sort((a,b) => a.seq-b.seq);
  return { kind: 'prepared', stop: stops[0] ?? null, raw, localSafety: safety };
}

export function replayPrepared(scope, config, records, localSafetyTick = null) {
  if (config.stop != null) throw new TypeError('stop supplied separately');
  const prepared = prepareStopInput(scope, config, records, localSafetyTick);
  if (prepared.kind !== 'prepared') return prepared;
  return { ...prepared, adjudication: adjudicateInning({ ...config, stop: prepared.stop }, prepared.raw) };
}
