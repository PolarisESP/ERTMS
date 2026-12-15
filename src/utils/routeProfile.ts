import type { PlayerRoute, SpeedRestriction } from '../hooks/useActiveTrainData';

export function routeProfile(route: PlayerRoute | null): SpeedRestriction[] {
  if (!route || route.status !== 'live') return [];
  const end = route.signal;
  const stopDistance = (end.state === 'stop' || end.state === 'end_of_track')
    && typeof end.distance === 'number' && Number.isFinite(end.distance) && end.distance >= 0
    ? end.distance : undefined;
  const changes = route.limits.filter(change =>
    Number.isFinite(change.speed) && change.speed >= 0 &&
    Number.isFinite(change.distance) && change.distance > 0 &&
    (stopDistance === undefined || change.distance < stopDistance)
  );
  if (stopDistance !== undefined) changes.push({ speed: 0, distance: stopDistance });
  return changes.sort((a, b) => a.distance - b.distance);
}
