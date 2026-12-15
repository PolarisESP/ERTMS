import { useEffect, useState } from 'react';
import type { RouteContextInfo, RouteContextStop } from './useActiveTrainData';

export function useServiceStop(context?: RouteContextInfo) {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision(v => v + 1);
    window.addEventListener('polaris-service-changed', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('polaris-service-changed', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  let stop: RouteContextStop | undefined;
  try {
    if (context?.status === 'live' && context.routeId) {
      const key = 'polaris-service:' + context.routeId + ':' + (context.scenarioId ?? '');
      const plan = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (plan?.active && plan.routeId === context.routeId && plan.scenarioId === context.scenarioId) {
        const selected = plan.stops?.[plan.currentStop ?? 0];
        const matches = context.stops.filter(s => s.name === selected?.name);
        if (matches.length === 1) stop = matches[0];
      }
    }
  } catch { /* An unreadable plan supplies no target. */ }
  void revision;
  return stop && Number.isFinite(stop.distanceM) && stop.distanceM! >= 0 ? stop : undefined;
}
