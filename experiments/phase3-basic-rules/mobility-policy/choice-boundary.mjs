import assert from 'node:assert/strict';

// Every policy receives the same actions and clock in each synthetic condition.
const conditions = [
  { id: 'A', burden: { stay: 10, local: 8, express: 5, mission: 10 } },
  { id: 'B', burden: { stay: 7, local: 9, express: 6, mission: 12 } },
  { id: 'C', burden: { stay: 11, local: 9, express: 3, mission: 10 } },
];
const actions = [
  { id: 'stay', route: ['A'], waiting: 12, mission: false, express: false },
  { id: 'local', route: ['A', 'B', 'D'], waiting: 1, mission: false, express: false },
  { id: 'express', route: ['A', 'D'], waiting: 0, mission: false, express: true },
  { id: 'mission', route: ['A', 'C', 'D'], waiting: 1, mission: true, express: false },
];
const settings = { duration: 12, missionBenefit: 6, exposureBurden: 6, expressUnits: 2, unitBurden: 2 };
const policies = ['baseline', 'mission', 'observation', 'price'];

function evaluate(condition, policy) {
  const scores = actions.map(action => {
    const resource = policy === 'price' && action.express ? settings.expressUnits : 0;
    const score = condition.burden[action.id]
      - (policy === 'mission' && action.mission ? settings.missionBenefit : 0)
      + (policy === 'observation' && action.express ? settings.exposureBurden : 0)
      + resource * settings.unitBurden;
    return { ...action, resource, score };
  });
  const best = Math.min(...scores.map(action => action.score));
  return { id: condition.id, scores, choices: scores.filter(action => action.score === best) };
}

function summarize(rows) {
  const metric = choices => ({
    movingRoutes: new Set(choices.filter(action => action.route.length > 1).map(action => action.route.join('/'))).size,
    stationaryConditions: choices.filter(action => action.route.length === 1).length,
    waiting: choices.reduce((total, action) => total + action.waiting, 0),
    missionParticipation: choices.filter(action => action.mission).length,
    resource: choices.reduce((total, action) => total + action.resource, 0),
  });
  const combinations = rows.reduce((sets, row) => sets.flatMap(set =>
    row.choices.map(action => [...set, action])), [[]]);
  const summaries = combinations.map(metric);
  return Object.fromEntries(Object.keys(summaries[0]).map(key => {
    const values = summaries.map(summary => summary[key]);
    return [key, [Math.min(...values), Math.max(...values)]];
  }));
}

const outcomes = Object.fromEntries(policies.map(policy => {
  const rows = conditions.map(condition => evaluate(condition, policy));
  return [policy, { rows, ranges: summarize(rows) }];
}));
const choices = policy => outcomes[policy].rows.map(row => row.choices.map(action => action.id));
const checks = [];
function equal(name, actual, expected) {
  assert.deepStrictEqual(actual, expected, name);
  checks.push(name);
}

equal('same candidate actions', Object.values(outcomes).every(outcome =>
  outcome.rows.every(row => row.scores.map(action => action.id).join() === actions.map(action => action.id).join())), true);
equal('baseline express', choices('baseline'), [['express'], ['express'], ['express']]);
equal('mission changes participation', choices('mission'), [['mission'], ['express', 'mission'], ['express']]);
equal('observation: movement, stagnation and tie', choices('observation'), [['local'], ['stay'], ['local', 'express']]);
equal('non-degenerate price: free route, stay and charged route', choices('price'), [['local'], ['stay'], ['express']]);
equal('moving route diversity excludes staying', outcomes.observation.ranges.movingRoutes, [1, 2]);
equal('stay and discretionary waiting measured independently', [
  outcomes.observation.ranges.stationaryConditions, outcomes.observation.ranges.waiting,
], [[1, 1], [13, 14]]);
equal('mission participation differs from resource use', [
  outcomes.mission.ranges.missionParticipation, outcomes.mission.ranges.resource,
  outcomes.price.ranges.missionParticipation, outcomes.price.ranges.resource,
], [[1, 2], [0, 0], [0, 0], [2, 2]]);
equal('baseline and alternatives retain a free local route', Object.values(outcomes).every(outcome =>
  outcome.rows.every(row => row.scores.find(action => action.id === 'local').resource === 0)), true);

console.log(JSON.stringify({ settings, conditions, checks, outcomes }, null, 2));
