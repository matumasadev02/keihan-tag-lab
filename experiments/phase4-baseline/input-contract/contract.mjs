// Phase 4 #53: research-only envelope validation, not adjudication.
export const CONTRACT_VERSION = 'phase4-input-v1';

const id = x => typeof x === 'string' && x.trim().length > 0;
const tick = x => Number.isSafeInteger(x) && x >= 0;
const plain = x => x !== null && typeof x === 'object' &&
  (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const own = (x, k) => Object.hasOwn(x, k);

function jsonValue(x) {
  if (x === null || typeof x === 'boolean' || typeof x === 'string') return true;
  if (typeof x === 'number') return Number.isFinite(x);
  if (Array.isArray(x)) return Array.from(x).every(jsonValue);
  return plain(x) && Object.values(x).every(jsonValue);
}

export function canonical(x) {
  if (!jsonValue(x)) throw new TypeError('expected JSON data');
  const normalize = v => Array.isArray(v) ? v.map(normalize) :
    plain(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, normalize(v[k])])) : v;
  return JSON.stringify(normalize(x));
}

export function validateScenario(s) {
  return plain(s) && s.contractVersion === CONTRACT_VERSION &&
    ['scenarioId', 'dataVersion', 'ruleVersion', 'experimentConfigId', 'timetableId'].every(k => id(s[k])) &&
    tick(s.seed) && s.timeUnit === 'second' && s.movementCost === 'none' &&
    s.mode === 'synthetic' && jsonValue(s);
}

// The caller supplies the authoritative scope. Never expose this scope or
// the internal validation reason directly to an agent.
function validateScope(scope) {
  if (!plain(scope) || !id(scope.matchId) || !id(scope.inningId) ||
      !Array.isArray(scope.teamIds) || !Array.from(scope.teamIds).every(id) ||
      !Array.isArray(scope.systemIds) || !Array.from(scope.systemIds).every(id) ||
      new Set([...scope.teamIds, ...scope.systemIds]).size !== scope.teamIds.length + scope.systemIds.length)
    throw new TypeError('invalid scope');
}

export function validateEnvelope(e, scope) {
  validateScope(scope);
  if (!plain(e) || !jsonValue(e) || e.contractVersion !== CONTRACT_VERSION ||
      !['action', 'event'].includes(e.type) ||
      !['id', 'matchId', 'inningId', 'ownerId', 'kind'].every(k => id(e[k])) ||
      !tick(e.occurredAt) || !tick(e.receivedAt) || !tick(e.receiptSequence) ||
      e.receivedAt < e.occurredAt || !own(e, 'payload') || !plain(e.payload))
    return 'malformed';
  if (e.matchId !== scope.matchId || e.inningId !== scope.inningId) return 'wrong-scope';
  const owners = e.type === 'action' ? scope.teamIds : [...scope.teamIds, ...scope.systemIds];
  if (!owners.includes(e.ownerId)) return 'unknown-owner';
  return 'well-formed';
}

// Receipt metadata is transport metadata, not event identity. This scan only
// classifies; it does not accept, settle, apply, or prioritize any event.
export function inspectReceipts(envelopes, scope) {
  validateScope(scope);
  const groups = new Map();
  const rows = envelopes.map((e, index) => {
    const status = validateEnvelope(e, scope);
    if (status !== 'well-formed') return { index, status };
    const key = canonical([e.matchId, e.inningId, e.type, e.id]);
    const { receivedAt, receiptSequence, ...identity } = e;
    const row = { index, status: 'candidate' };
    const group = groups.get(key) ?? [];
    group.push({ row, identity: canonical(identity), receivedAt, receiptSequence });
    groups.set(key, group);
    return row;
  });
  const bySequence = new Map();
  for (const group of groups.values()) {
    for (const entry of group) {
      const list = bySequence.get(entry.receiptSequence) ?? [];
      list.push(entry);
      bySequence.set(entry.receiptSequence, list);
    }
  }
  for (const group of groups.values()) {
    if (new Set(group.map(e => e.identity)).size > 1) {
      for (const e of group) e.row.status = 'identity-conflict';
      continue;
    }
    if (group.some(e => bySequence.get(e.receiptSequence).length > 1)) {
      for (const e of group) e.row.status = 'sequence-conflict';
      continue;
    }
  }
  // A sequence is assumed monotonic in receipt time in this research
  // contract; mark inconsistent batches, do not silently reorder them.
  const chronological = [...bySequence.entries()].sort((a,b) => a[0]-b[0]);
  let latest = -1;
  for (const [, entries] of chronological) {
    for (const e of entries) {
      if (e.receivedAt < latest && e.row.status === 'candidate') e.row.status = 'order-conflict';
    }
    for (const e of entries) latest = Math.max(latest, e.receivedAt);
  }
  // Only consistent entries may become repeats; every repeat has an earlier
  // candidate in the same identity group. Conflicts retain their classification.
  for (const group of groups.values()) {
    const consistent = group.filter(e => e.row.status === 'candidate')
      .sort((a,b) => a.receiptSequence-b.receiptSequence);
    for (const e of consistent.slice(1)) e.row.status = 'repeat';
  }
  return rows;
}
