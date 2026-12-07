// Reference implementation of D020 event adjudication structure.
// Pure deterministic state transitions; excludes concrete parameters, network/auth, and DB persistence.

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const id = (x) => {
  if (typeof x !== 'string' || !x) throw new TypeError('identifier');
  return x;
};
const tick = (x) => {
  if (!Number.isSafeInteger(x) || x < 0) throw new RangeError('tick');
  return x;
};
const add = (...xs) => tick(xs.reduce((a, b) => a + b, 0));

const canonical = (x) => {
  if (x === null || typeof x === 'string' || typeof x === 'boolean') return JSON.stringify(x);
  if (typeof x === 'number' && Number.isSafeInteger(x)) return JSON.stringify(x);
  if (Array.isArray(x)) return '[' + x.map(canonical).join(',') + ']';
  if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    return (
      '{' +
      Object.keys(x)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical(x[k]))
        .join(',') +
      '}'
    );
  }
  throw new TypeError('noncanonical input');
};

const systemKinds = new Set(['offer', 'generation-failed', 'sub-interrupt']);
const runnerKinds = new Set(['main-achieve', 'request', 'accept', 'reject', 'abandon', 'sub-achieve']);
const knownKinds = new Set(['capture', ...systemKinds, ...runnerKinds]);
const parentEnds = new Set(['achieved', 'failed', 'expired', 'interrupted', 'invalid']);

function gcd(a, b) {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function baseScore(L, T) {
  const num = BigInt(L);
  const den = BigInt(T);
  const g = gcd(num, den);
  const sn = num / g;
  const sd = den / g;
  return {
    runner: `${sn}/${sd}`,
    hunter: `${sd - sn}/${sd}`,
  };
}

export function remaining(now, totalDeadline, fixedReserve, unusedBuffer) {
  for (const n of [now, totalDeadline, fixedReserve, unusedBuffer]) tick(n);
  return totalDeadline - fixedReserve - unusedBuffer - now;
}

export function canReservePair(now, totalDeadline, fixedReserve, unusedBuffer, T, h0, W, V) {
  for (const n of [T, h0, W, V]) tick(n);
  if (!T) throw new RangeError('T');
  return remaining(now, totalDeadline, fixedReserve, unusedBuffer) >= 2 * add(T, h0, W, V);
}

export function comparePairs(pairs, teams) {
  if (!Array.isArray(teams) || teams.length !== 2) throw new RangeError('teams');
  const [a, b] = teams.map(id);
  if (a === b) throw new RangeError('teams');
  if (!Array.isArray(pairs) || pairs.length < 2 || pairs.length % 2 !== 0) return null;
  const seenInnings = new Set();
  const pairRoles = new Map();
  let countARunner = 0;
  let countBRunner = 0;
  let diff = 0n;
  let scale = 1n;
  for (const p of pairs) {
    if (p?.kind !== 'normal' || p.runner === p.hunter) return null;
    if (![a, b].includes(p.runner) || ![a, b].includes(p.hunter)) return null;
    if (!Number.isSafeInteger(p.L) || p.L < 0 || !Number.isSafeInteger(p.T) || p.T <= 0 || p.L > p.T) {
      return null;
    }
    if (typeof p.inning !== 'string' || !p.inning || seenInnings.has(p.inning)) return null;
    seenInnings.add(p.inning);
    if (typeof p.pairId !== 'string' || !p.pairId) return null;
    let roles = pairRoles.get(p.pairId);
    if (!roles) {
      roles = { a: 0, b: 0 };
      pairRoles.set(p.pairId, roles);
    }
    if (p.runner === a) roles.a++;
    else roles.b++;
    if (p.runner === a) countARunner++;
    else countBRunner++;
    const L = BigInt(p.L);
    const T = BigInt(p.T);
    const term = 2n * L - T;
    const g = gcd(scale, T);
    diff = diff * (T / g) + (p.runner === a ? term : -term) * (scale / g);
    scale *= T / g;
  }
  if (countARunner === 0 || countARunner !== countBRunner) return null;
  for (const roles of pairRoles.values()) {
    if (roles.a !== 1 || roles.b !== 1) return null;
  }
  return diff === 0n ? 'tie' : diff > 0n ? a : b;
}

export function emptyLedger() {
  return { settlements: [], corrections: [], appliedEffects: [] };
}

function settleLedger(ledger, { match, inning, revision, result, effects }) {
  id(match);
  id(inning);
  id(revision);
  const key = canonical([match, inning]);
  const normalizedEffects = effects.slice().sort((a, b) => cmp(a.id, b.id));
  const payload = { revision, result, effects: normalizedEffects };
  const existing = ledger.settlements.find((x) => x.key === key);
  if (existing) {
    if (canonical(existing.payload) === canonical(payload)) {
      return { duplicate: true, ledger, emitted: [] };
    }
    throw new Error('settlement conflict: use correct()');
  }
  const applied = new Set(ledger.appliedEffects);
  const emitted = [];
  for (const e of normalizedEffects) {
    id(e.id);
    if (!applied.has(e.id)) {
      applied.add(e.id);
      emitted.push(e);
    }
  }
  return {
    duplicate: false,
    emitted,
    ledger: {
      settlements: [...ledger.settlements, { key, match, inning, payload }],
      corrections: ledger.corrections,
      appliedEffects: [...applied].sort(),
    },
  };
}

export function correct(ledger, { match, inning, revision, supersedes, reason, evidenceRef, proposedResult }) {
  id(match);
  id(inning);
  id(revision);
  id(supersedes);
  id(reason);
  id(evidenceRef);
  const key = canonical([match, inning]);
  const existing = ledger.settlements.find((x) => x.key === key);
  if (!existing) throw new Error('missing settlement');
  if (existing.payload.revision !== supersedes) throw new Error('revision mismatch');
  if (ledger.corrections.some((c) => c.key === key && c.revision === revision)) {
    throw new Error('duplicate correction revision');
  }
  return {
    settlements: ledger.settlements,
    corrections: [
      ...ledger.corrections,
      { key, match, inning, revision, supersedes, reason, evidenceRef, proposedResult, status: 'review-required' },
    ],
    appliedEffects: ledger.appliedEffects,
  };
}

export function publicFrame({ tick: at, publicMain, publicPhase, safetyNotice = null }) {
  tick(at);
  return {
    tick: at,
    publicPhase: id(publicPhase),
    main: publicMain ? { id: id(publicMain.id), kind: id(publicMain.kind), condition: publicMain.condition, deadline: tick(publicMain.deadline) } : null,
    safetyNotice,
  };
}

export function normalizeLog({ inning, s, T, W, V, now, hard, stop = null, runner, hunters, systemActors, mainPlan }, raw) {
  id(inning);
  id(runner);
  for (const n of [s, T, W, V, now, hard]) tick(n);
  if (!T || hard < s || !Array.isArray(hunters) || ![1, 2].includes(hunters.length) || !Array.isArray(systemActors) || !systemActors.length) {
    throw new RangeError('roles');
  }
  const actors = [runner, ...hunters, ...systemActors].map(id);
  if (new Set(actors).size !== actors.length) throw new RangeError('role overlap');
  if (!Array.isArray(mainPlan)) throw new TypeError('main plan');
  const mainMap = new Map();
  for (const m of mainPlan) {
    const mid = id(m.id);
    const start = tick(m.start);
    const deadline = tick(m.deadline);
    if (start < s || deadline <= start) throw new RangeError('main plan timing');
    if (mainMap.has(mid)) throw new RangeError('duplicate main id');
    mainMap.set(mid, { id: mid, start, deadline });
  }
  const sortedMain = [...mainMap.values()].sort((x, y) => cmp(x.start, y.start) || cmp(x.deadline, y.deadline));
  for (let i = 1; i < sortedMain.length; i++) {
    if (sortedMain[i - 1].deadline > sortedMain[i].start) throw new RangeError('main plan overlap');
  }
  if (stop !== null) {
    tick(stop.tick);
    if (stop.tick < s || stop.tick > now || !['capture', 'safety', 'external'].includes(stop.kind)) {
      throw new RangeError('stop');
    }
  }
  const bound = Math.min(add(s, T), hard, stop?.tick ?? add(s, T));
  const bySeq = new Map();
  const audit = [];
  const rows = [];
  const note = (e, why) =>
    audit.push({
      actor: typeof e.actor === 'string' ? e.actor : null,
      id: typeof e.id === 'string' ? e.id : null,
      seq: Number.isSafeInteger(e.seq) ? e.seq : null,
      why,
    });

  for (const x of raw) {
    if (x.gate !== true) {
      note(x, 'gate');
      continue;
    }
    const e = {
      actor: id(x.actor),
      id: id(x.id),
      inning: id(x.inning),
      kind: id(x.kind),
      target: x.target ?? null,
      tick: tick(x.tick),
      latest: tick(x.latest ?? x.tick),
      receipt: tick(x.receipt),
      seq: tick(x.seq),
      verdict: x.verdict,
      resolvedAt: x.verdict === 'pending' ? null : tick(x.resolvedAt),
      parent: x.parent ?? null,
      onParentEnd: x.onParentEnd ?? [],
      deadline: x.deadline ?? null,
      challengeLength: x.challengeLength ?? null,
      cause: x.cause ?? null,
      attribution: x.attribution ?? 'undetermined',
    };
    if (e.target !== null) id(e.target);
    if (e.parent !== null) id(e.parent);
    if (e.deadline !== null) tick(e.deadline);
    if (e.challengeLength !== null) tick(e.challengeLength);
    if (e.cause !== null) id(e.cause);
    if (
      !Array.isArray(e.onParentEnd) ||
      !['verified', 'invalid', 'pending'].includes(e.verdict) ||
      e.latest < e.tick ||
      e.receipt > now ||
      (e.resolvedAt !== null && (e.resolvedAt < e.receipt || e.resolvedAt > now)) ||
      !['player', 'non-player', 'undetermined'].includes(e.attribution)
    ) {
      throw new RangeError('trusted record');
    }
    e.onParentEnd = [...new Set(e.onParentEnd.map(id))].sort();
    const signature = canonical(e);
    if (bySeq.has(e.seq)) {
      if (bySeq.get(e.seq) !== signature) throw new RangeError('receipt seq collision');
      continue;
    }
    bySeq.set(e.seq, signature);
    rows.push(e);
  }

  rows.sort((a, b) => cmp(a.seq, b.seq));
  for (let i = 1; i < rows.length; i++) {
    if (rows[i - 1].receipt > rows[i].receipt) throw new RangeError('receipt/seq order');
  }

  const seen = new Map();
  const exact = [];
  const uncertain = [];
  const e2Candidates = [];

  for (const e of rows) {
    if (e.inning !== inning) {
      note(e, 'old-inning');
      continue;
    }
    const key = canonical([e.actor, e.id]);
    const { seq, receipt, resolvedAt, verdict, ...payload } = e;
    const signature = canonical(payload);
    if (seen.has(key)) {
      note(e, seen.get(key) === signature ? 'retry' : 'id-conflict');
      continue;
    }
    seen.set(key, signature);

    if (
      !knownKinds.has(e.kind) ||
      (e.kind === 'capture' ? !hunters.includes(e.actor) : systemKinds.has(e.kind) ? !systemActors.includes(e.actor) : e.actor !== runner) ||
      (e.kind !== 'capture' && e.target === null) ||
      (e.kind === 'main-achieve' && !mainMap.has(e.target))
    ) {
      note(e, 'scope');
      continue;
    }
    if (e.latest < s) {
      note(e, 'before-start');
      continue;
    }
    if (e.tick > e.receipt) {
      note(e, 'future');
      continue;
    }
    if (e.receipt > add(e.latest, W)) {
      note(e, 'late');
      continue;
    }
    const lo = Math.max(e.tick, s, e.receipt - W);
    const hi = Math.min(e.latest, e.receipt);
    if (lo > hi || lo > bound) {
      note(e, 'outside-window');
      continue;
    }
    const due = add(lo, W, V);
    if (e.verdict === 'invalid' && e.resolvedAt <= due) {
      note(e, 'invalid');
      continue;
    }

    const exactTime = e.tick === e.latest;
    const valid = exactTime && e.verdict === 'verified' && e.resolvedAt <= due;

    if (e.kind === 'capture' || e.kind === 'main-achieve') {
      const m = e.kind === 'main-achieve' ? mainMap.get(e.target) : null;
      // Unified D020/A03 start boundary: main-achieve on issue tick m.start is ineligible.
      const first = Math.max(lo, m ? m.start + 1 : s);
      const last = Math.min(hi, m ? m.deadline - 1 : bound, m ? bound - 1 : bound);
      if (first <= last) {
        e2Candidates.push({ ...e, key, lo, hi, first, last, valid });
      } else {
        note(e, 'outside-competition');
      }
    }

    if (!valid) {
      uncertain.push({ key, kind: e.kind, target: e.target, lo, hi });
      continue;
    }
    if (e.kind === 'capture') continue;
    exact.push({
      inning: e.inning,
      id: key,
      seq: e.seq,
      t: e.tick,
      kind: e.kind,
      target: e.target,
      parent: e.parent,
      onParentEnd: e.onParentEnd,
      deadline: e.deadline,
      challengeLength: e.challengeLength,
      cause: e.cause,
      attribution: e.attribution,
    });
  }

  audit.sort((a, b) => cmp(canonical(a), canonical(b)));
  return { exact, uncertain, e2Candidates, audit, bound, mainMap };
}

function terminalReason(phase, deadline, t, reason) {
  if (reason === 'exception') return 'interrupted';
  if (reason === 'capture') return 'expired';
  if (deadline === t) {
    return phase === 'active' ? 'failed' : phase === 'presented' ? 'offer-expired' : 'invalid';
  }
  return 'expired';
}

function replayLifecycle({ inning, start, terminal, reason, mainPlan }, events) {
  const main = new Map(mainPlan.map((m) => [m.id, { ...m, phase: 'scheduled', result: null }]));
  const sub = new Map();
  const effects = [];
  const audit = [];
  const valid = events.filter((e) => e.t >= start && e.t < terminal).sort((a, b) => cmp(a.t, b.t) || cmp(a.seq, b.seq));
  let held = null;

  const end = (entity, type, status, t, cause, attribution = 'undetermined') => {
    if (entity.phase === 'ended') throw new Error('double end');
    entity.phase = 'ended';
    entity.result = { status, t, cause, attribution };
    effects.push({
      id: canonical([inning, type, entity.id, 'end']),
      type,
      entity: entity.id,
      status,
      t,
      cause,
      attribution,
    });
    if (type === 'sub') {
      if (held !== entity.id) throw new Error('slot invariant');
      held = null;
    }
  };

  const activeSub = () => (held === null ? null : sub.get(held));
  const currentMain = () => [...main.values()].find((m) => m.phase === 'active');
  const tickSet = new Set([start, terminal, ...valid.map((e) => e.t)]);
  for (const m of main.values()) {
    if (m.start < terminal) tickSet.add(m.start);
    if (m.deadline < terminal) tickSet.add(m.deadline);
  }
  const schedule = (n) => {
    tick(n);
    if (n < terminal) tickSet.add(n);
  };
  const expiry = (x) => (x.phase === 'active' ? 'failed' : x.phase === 'presented' ? 'offer-expired' : 'invalid');

  while (tickSet.size) {
    const t = Math.min(...tickSet);
    tickSet.delete(t);
    const batch = valid.filter((e) => e.t === t);
    const used = new Set();

    if (t === terminal) {
      for (const m of main.values()) {
        if (m.phase === 'active') {
          end(m, 'main', terminalReason('active', m.deadline, t, reason), t, 'inning-terminal');
        }
      }
      const x = activeSub();
      if (x) {
        const status = terminalReason(x.phase, x.deadline, t, reason);
        const attribution = reason === 'cap' && x.phase === 'generating' && x.deadline === t ? 'non-player' : 'undetermined';
        end(x, 'sub', status, t, 'inning-terminal', attribution);
      }
      break;
    }

    // Priority 4: previous main natural deadline -> verified achievement (issue tick m.start ineligible).
    const old = currentMain();
    if (old) {
      if (old.deadline === t) {
        end(old, 'main', 'failed', t, 'natural-deadline');
      } else {
        const claim = batch.find((e) => e.kind === 'main-achieve' && e.target === old.id);
        if (claim) {
          used.add(claim.seq);
          end(old, 'main', 'achieved', t, 'verified-achievement');
        }
      }
    }

    // Priority 5: existing sub own natural deadline -> explicit parent-end dependency (precedes sub achievement).
    let x = activeSub();
    if (x) {
      if (x.deadline === t) {
        end(x, 'sub', expiry(x), t, 'natural-deadline', x.phase === 'generating' ? 'non-player' : 'undetermined');
      } else if (x.parent !== null) {
        const p = main.get(x.parent);
        if (p?.phase === 'ended' && x.onParentEnd.includes(p.result.status)) {
          end(x, 'sub', 'expired', t, 'parent-end');
        }
      }
    }

    // Priority 6: next main issuance (non-overlapping).
    const toIssue = [...main.values()].filter((m) => m.phase === 'scheduled' && m.start === t);
    if (toIssue.length > 1 || (toIssue.length === 1 && currentMain())) {
      throw new Error('main overlap invariant');
    }
    for (const m of toIssue) {
      m.phase = 'active';
    }

    // Priority 7: authenticated external/system sub-interrupt.
    // D020/A03: same-tick new request after interrupt-released slot requires seq > interrupt seq.
    let interruptedSeq = null;
    x = activeSub();
    for (const e of batch) {
      if (e.kind !== 'sub-interrupt') continue;
      used.add(e.seq);
      if (x && e.target === x.id && x.phaseTick < t) {
        end(x, 'sub', 'interrupted', t, e.cause ?? 'external', e.attribution);
        interruptedSeq = e.seq;
        x = null;
      } else {
        audit.push({ seq: e.seq, why: 'sub-not-eligible' });
      }
    }

    // Priority 8: same-tick sub-achieve + abandon conflict -> unresolved.
    x = activeSub();
    if (
      x?.phase === 'active' &&
      x.phaseTick < t &&
      batch.some((e) => e.target === x.id && e.kind === 'sub-achieve') &&
      batch.some((e) => e.target === x.id && e.kind === 'abandon')
    ) {
      for (const e of batch) {
        if (e.target === x.id && ['sub-achieve', 'abandon'].includes(e.kind)) used.add(e.seq);
      }
      end(x, 'sub', 'unresolved', t, 'same-tick-achieve-abandon');
    }

    // Remaining operations ordered by trusted receipt seq.
    for (const e of batch) {
      if (used.has(e.seq)) continue;
      if (e.kind === 'main-achieve') {
        audit.push({ seq: e.seq, why: 'main-not-eligible' });
        continue;
      }
      x = activeSub();
      if (e.kind === 'request') {
        if (
          x ||
          (interruptedSeq !== null && e.seq <= interruptedSeq) ||
          sub.has(e.target) ||
          main.has(e.target) ||
          e.deadline === null ||
          e.deadline <= t ||
          e.onParentEnd.some((k) => !parentEnds.has(k)) ||
          (e.parent === null && e.onParentEnd.length) ||
          (e.parent !== null && (main.get(e.parent)?.phase !== 'active' || main.get(e.parent).start >= t))
        ) {
          audit.push({ seq: e.seq, why: 'request-ineligible' });
          continue;
        }
        const sObj = {
          id: e.target,
          parent: e.parent,
          onParentEnd: e.onParentEnd,
          phase: 'generating',
          phaseTick: t,
          deadline: e.deadline,
        };
        sub.set(sObj.id, sObj);
        held = sObj.id;
        schedule(sObj.deadline);
        continue;
      }
      if (!x || x.id !== e.target || x.phaseTick >= t) {
        audit.push({ seq: e.seq, why: 'sub-not-eligible' });
        continue;
      }
      if (e.kind === 'generation-failed' && x.phase === 'generating') {
        end(x, 'sub', 'invalid', t, e.cause ?? 'generation-failed', 'non-player');
        continue;
      }
      if (e.kind === 'offer' && x.phase === 'generating' && e.deadline !== null && e.deadline > t && e.challengeLength > 0) {
        x.phase = 'presented';
        x.phaseTick = t;
        x.deadline = e.deadline;
        x.challengeLength = e.challengeLength;
        schedule(x.deadline);
        continue;
      }
      if (e.kind === 'reject' && x.phase === 'presented') {
        end(x, 'sub', 'rejected', t, 'explicit-reject');
        continue;
      }
      if (e.kind === 'accept' && x.phase === 'presented') {
        x.phase = 'active';
        x.phaseTick = t;
        x.deadline = add(t, x.challengeLength);
        schedule(x.deadline);
        continue;
      }
      if (e.kind === 'abandon' && x.phase === 'active') {
        end(x, 'sub', 'abandoned', t, 'explicit-abandon');
        continue;
      }
      if (e.kind === 'sub-achieve' && x.phase === 'active') {
        end(x, 'sub', 'achieved', t, 'verified-achievement');
        continue;
      }
      audit.push({ seq: e.seq, why: 'sub-not-eligible' });
    }
  }

  return {
    main: [...main.values()].sort((a, b) => cmp(a.id, b.id)),
    sub: [...sub.values()].sort((a, b) => cmp(a.id, b.id)),
    effects,
    audit,
  };
}

export function adjudicateInning(config, raw) {
  const { inning, s, T, W, V, now, closedThrough, hard, stop = null, hunters, mainPlan } = config;
  tick(closedThrough);
  const closedAt = config.closedAt === undefined ? now : tick(config.closedAt);
  if (closedAt > now || closedAt < closedThrough) throw new RangeError('closedAt');
  const log = normalizeLog(config, raw);
  const cap = add(s, T);
  const bound = log.bound;
  const closeAt = add(bound, W);
  const settleAt = add(bound, W, V);

  if (now < settleAt || closedThrough < closeAt) {
    return { kind: 'pending', closeAt, settleAt, audit: log.audit };
  }

  const captures = log.e2Candidates.filter((e) => e.kind === 'capture' && e.valid);
  const earliest = captures.length ? Math.min(...captures.map((e) => e.tick)) : Infinity;
  const observedCapture =
    earliest < Infinity
      ? {
          tick: earliest,
          teams: [...new Set(captures.filter((e) => e.tick === earliest).map((e) => e.actor))].sort(),
        }
      : null;
  const hardDeadlineMissed = hard <= bound || settleAt > hard || closedAt > hard;
  const explicitException = (stop && stop.tick === bound && stop.kind !== 'capture') || hardDeadlineMissed;
  let terminal = Math.min(bound, earliest);
  let reason = hardDeadlineMissed
    ? 'exception'
    : earliest < bound
      ? 'capture'
      : explicitException
        ? 'exception'
        : earliest === bound && bound < cap
          ? 'capture'
          : bound === cap
            ? 'cap'
            : 'exception';
  if (reason === 'capture' && terminal === bound && explicitException) reason = 'exception';

  const captureAtTerminalCanMatter =
    reason === 'capture' || (stop?.kind === 'capture' && stop.tick === terminal && terminal === bound && bound < cap && !explicitException);

  const achievedTargets = new Set(
    log.e2Candidates.filter((e) => e.kind === 'main-achieve' && e.valid && e.tick < terminal).map((e) => e.target),
  );
  const uncertainE2 = log.e2Candidates.filter(
    (e) =>
      !e.valid &&
      (e.kind === 'capture'
        ? e.first < terminal || (e.first === terminal && captureAtTerminalCanMatter)
        : e.first < terminal && !achievedTargets.has(e.target)),
  );
  if (uncertainE2.length) reason = 'exception';

  const cause = uncertainE2.length
    ? 'unresolved-evidence'
    : reason === 'exception'
      ? hardDeadlineMissed
        ? 'hard-deadline'
        : stop?.kind === 'capture'
          ? 'invalid-freeze'
          : stop?.kind ?? 'boundary'
      : reason;

  const unresolvedLifecycle = log.uncertain.filter((e) => e.kind !== 'capture' && e.lo < terminal);
  if (reason === 'exception') {
    const life = replayLifecycle({ inning, start: s, terminal, reason: 'exception', mainPlan }, log.exact);
    const unresolvedMap = new Map();
    for (const e of [...uncertainE2, ...unresolvedLifecycle]) {
      if (!unresolvedMap.has(e.key)) unresolvedMap.set(e.key, e);
    }
    const unresolved = [...unresolvedMap.values()];
    const provisional = unresolved.length > 0 || life.sub.some((x) => x.result?.status === 'unresolved');
    return {
      kind: 'exception',
      cause,
      terminal,
      observedCapture,
      score: null,
      captureTeams: [],
      main: life.main,
      sub: life.sub,
      effects: [],
      provisional,
      unresolved,
      audit: [...log.audit, ...life.audit],
      log,
    };
  }

  if (unresolvedLifecycle.length) {
    return {
      kind: 'review-required',
      why: 'uncertain-lifecycle',
      terminal,
      reason,
      unresolved: unresolvedLifecycle,
      audit: log.audit,
      log,
    };
  }

  const life = replayLifecycle({ inning, start: s, terminal, reason, mainPlan }, log.exact);
  if (life.sub.some((x) => x.result?.status === 'unresolved')) {
    return { kind: 'review-required', why: 'lifecycle-conflict', terminal, reason, life, audit: log.audit, log };
  }

  const L = terminal - s;
  return {
    kind: 'normal',
    reason,
    terminal,
    L,
    T,
    score: hunters.length === 1 ? baseScore(L, T) : null,
    captureTeams: reason === 'capture' ? [...new Set(captures.filter((e) => e.tick === terminal).map((e) => e.actor))].sort() : [],
    main: life.main,
    sub: life.sub,
    effects: life.effects,
    audit: [...log.audit, ...life.audit],
  };
}

function primaryIndex(config, raw, k) {
  const candidates = raw
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.gate === true && e.inning === config.inning && canonical([e.actor, e.id]) === k)
    .sort((a, b) => cmp(a.e.seq, b.e.seq));
  return candidates[0]?.i;
}

function replacePrimary(raw, i, row) {
  const old = raw[i];
  return raw.map((e, j) => (j === i || (e.gate === true && e.seq === old.seq) ? row : e));
}

function invalidateRow(row) {
  return { ...row, verdict: 'invalid', resolvedAt: row.receipt };
}

function verifyRowAt(row, t) {
  return { ...row, tick: t, latest: t, verdict: 'verified', resolvedAt: row.receipt };
}

function staticIneligible(config, raw, claim) {
  if (claim.kind === 'capture' || claim.kind === 'request') return false;
  const row = raw[primaryIndex(config, raw, claim.key)];
  if (claim.kind === 'main-achieve') {
    const m = config.mainPlan.find((item) => item.id === row.target);
    // D020/A03: issue tick m.start and deadline m.deadline are both outside [m.start + 1, m.deadline - 1].
    return !!m && (claim.hi <= m.start || claim.lo >= m.deadline);
  }
  return !raw.some((e) => e.gate === true && e.inning === config.inning && e.kind === 'request' && e.target === row.target);
}

function semanticOf(res, match, inning) {
  if (res.kind !== 'normal') return null;
  const result = {
    kind: 'normal',
    reason: res.reason,
    terminal: res.terminal,
    L: res.L,
    T: res.T,
    score: res.score,
    captureTeams: res.captureTeams,
    main: res.main,
    sub: res.sub,
  };
  const effects = res.effects.map(({ id: _ignored, ...payload }) => ({
    id: canonical([match, inning, payload.type, payload.entity, 'end']),
    payload: { kind: 'd020-end-record', ...payload },
  }));
  effects.sort((a, b) => cmp(a.id, b.id));
  return { result, effects, signature: canonical({ result, effects }) };
}

export function settleWithBC({ match, revision, config, raw, ledger, maxWorlds = 256 }) {
  id(match);
  id(revision);
  if (!Number.isSafeInteger(maxWorlds) || maxWorlds < 1) throw new RangeError('maxWorlds');

  let working = raw.slice();
  const original = adjudicateInning(config, working);
  if (original.kind === 'pending') {
    return { kind: 'pending', why: 'watermark', proof: 'baseline', ledger, emitted: [], worlds: 0, removed: [], adjudication: original };
  }
  if (original.kind === 'exception') {
    return { kind: 'review-required', why: 'e2-exception', proof: 'baseline', ledger, emitted: [], worlds: 0, removed: [], adjudication: original };
  }

  const removed = [];
  if (original.kind === 'review-required' && original.why === 'uncertain-lifecycle') {
    for (const claim of original.log.uncertain) {
      if (!staticIneligible(config, raw, claim)) continue;
      const i = primaryIndex(config, working, claim.key);
      working = replacePrimary(working, i, invalidateRow(working[i]));
      removed.push({ key: claim.key, reason: 'static-ineligible' });
    }
  }

  const base = removed.length ? adjudicateInning(config, working) : original;
  let candidate = null;
  let proof = 'direct';
  let worlds = 0;

  if (base.kind === 'normal') {
    candidate = base;
  } else if (base.kind === 'review-required' && base.why === 'uncertain-lifecycle') {
    const claims = base.log.uncertain.filter((e) => e.kind !== 'capture' && e.lo < base.terminal);
    let size = 1n;
    const dimensions = claims.map((c) => {
      const hi = Math.min(c.hi, base.terminal - 1);
      size *= BigInt(hi - c.lo + 2);
      return { i: primaryIndex(config, working, c.key), lo: c.lo, hi };
    });

    if (size > BigInt(maxWorlds)) {
      return { kind: 'review-required', why: 'budget-exceeded', proof: 'budget-exceeded', ledger, emitted: [], worlds: 0, removed, adjudication: base };
    }

    let first = null;
    let allEqual = true;

    const visit = (depth, rows) => {
      if (!allEqual) return;
      if (depth === dimensions.length) {
        const r = adjudicateInning(config, rows);
        worlds++;
        const sem = semanticOf(r, match, config.inning);
        if (!sem || (first !== null && sem.signature !== first.signature)) {
          allEqual = false;
          return;
        }
        if (first === null) first = { signature: sem.signature, res: r };
        return;
      }
      const { i, lo, hi } = dimensions[depth];
      const row = rows[i];
      visit(depth + 1, replacePrimary(rows, i, invalidateRow(row)));
      for (let t = lo; t <= hi && allEqual; t++) {
        visit(depth + 1, replacePrimary(rows, i, verifyRowAt(row, t)));
      }
    };

    visit(0, working);
    if (allEqual && first && worlds === Number(size)) {
      candidate = first.res;
      proof = 'all-worlds-equal';
    } else {
      return { kind: 'review-required', why: 'possible-result-change', proof: 'possible-result-change', ledger, emitted: [], worlds, removed, adjudication: base };
    }
  } else {
    return { kind: 'review-required', why: base.why ?? 'blocked', proof: 'direct', ledger, emitted: [], worlds: 0, removed, adjudication: base };
  }

  const sem = semanticOf(candidate, match, config.inning);
  const key = canonical([match, config.inning]);
  const existing = ledger.settlements.find((x) => x.key === key);
  if (existing && canonical(existing.payload) !== canonical({ revision, result: sem.result, effects: sem.effects })) {
    return { kind: 'review-required', why: 'settlement-conflict', proof, ledger, emitted: [], worlds, removed, adjudication: candidate };
  }

  const saved = settleLedger(ledger, {
    match,
    inning: config.inning,
    revision,
    result: sem.result,
    effects: sem.effects,
  });

  return {
    kind: 'settled',
    proof,
    worlds,
    removed,
    ...saved,
    result: sem.result,
    adjudication: candidate,
  };
}
