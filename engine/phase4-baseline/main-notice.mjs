import { publicFrame } from '../adjudication/adjudicate.mjs';

// Shared #308 notification projection. Only received, verified same-inning evidence is used.
export function projectMainNotice(settings, events, publicStops, slot) {
  const boundary = Math.min(settings.s + settings.T, settings.hard);
  if (slot < settings.main.deadline || slot >= boundary) return null;
  const prefix = events.filter(event => event.inning === settings.inning && event.receipt <= slot && event.verified === true);
  if (publicStops.some(stop => stop.tick <= slot && stop.receipt <= slot)) return null;
  if (!prefix.some(event => event.kind === 'continuity' && event.through === slot && event.through <= event.receipt)) {
    return null;
  }

  const known = prefix.filter(event => event.kind === 'result' && event.target === settings.main.id);
  const verdicts = new Set(known.map(({ status, responsibility }) => JSON.stringify([status, responsibility])));
  const statuses = new Set(known.map(event => event.status));
  const status = statuses.size === 1 ? [...statuses][0] : 'pending';
  const attributes = settings.approvedAttributes.filter(attribute =>
    verdicts.size === 1 && status === 'failed'
    && known.every(event => event.responsibility === 'player' && event.attributes.includes(attribute)));
  return {
    recipients: settings.hunters,
    ...publicFrame({ tick: slot, publicMain: settings.main, publicPhase: 'running' }),
    status,
    attributes,
  };
}

