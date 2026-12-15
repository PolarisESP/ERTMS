import { calculatePermittedSpeed } from '../src/utils/etcs.ts';

const target = Number(process.argv[2] ?? 80);
if (!Number.isFinite(target) || target < 0) throw new Error('Expected a non-negative target speed in km/h');

console.table([4000, 2000, 1000, 500, 0].map(distance => ({
  'Distance (m)': distance,
  'Permitted (km/h)': calculatePermittedSpeed(distance, target, 0, 150).toFixed(1),
})));
