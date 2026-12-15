import { useState, useEffect, useRef } from 'react';
import { calculatePermittedSpeed } from '../utils/etcs';
import { telemetryUrl } from '../utils/bridge';

export interface SpeedRestriction {
  distance: number;
  speed: number;
}

export interface TrainData {
  currentSpeed: number;
  targetSpeed: number;
  targetDistance: number;
  speedLimit: number;
  mode: 'FS' | 'SR' | 'OS' | 'SH' | 'UN';
  level: string;
  brakingActive: boolean;
  emergencyBrakeActive: boolean;
  speedRestrictions: SpeedRestriction[];
  fsMode: boolean;
  warning34: boolean;
  warning35: boolean;
  /** floats[26]: 0 → TC_02, 1 → TC_04 */
  tc26: number;
  /** ID 403: 0 → TC_20, 1 → TC_19 */
  tc403: number;
  /** ID 59 o 60 = 1 → puertas abiertas (DOOR_02) */
  door59: number;
  door60: number;
  throttle: number;
  brake: number;
  endOfSupervisionWarning: boolean;
  gradient: number;
  heading: number;
  fuel: number;
  inTunnel: boolean;
  scenarioTime: string;
  latitude: number;
  longitude: number;
  loco: string;
}

const BRIDGE_URL       = telemetryUrl('/data');
const SIMULATION_TICK  = 50;
const FETCH_TIMEOUT_MS = 800;
const MAX_FAILS_BEFORE_SIM = 5;

const CHANNEL_NAMES = {
  speed:            ['SpeedometerKPH', 'SpeedoKPH', 'CabSpeedKPH', 'Speed', 'Speedometer'],
  targetSpeed:      ['RawSpeedTarget', 'TargetSpeed', 'PermittedSpeed', 'ATCSpeed'],
  distance:         ['RawTargetDistance', 'DistanceToTarget', 'DistanceToGo', 'TargetDistance'],
  speedLimit:       ['SpeedLimit', 'LineSpeed', 'MaxSpeed', 'PermittedSpeed'],
  atfSpeed:         ['VSoll', 'ATFSpeedLimit'],
  throttle:         ['VirtualThrottle', 'SimpleThrottle', 'Throttle', 'Regulator'],
  brake:            ['VirtualBrake', 'TrainBrakeControl', 'TrainBrake', 'BrakeForce'],
  warning34:        ['VigilLight', 'VigilAlarm', 'AWS', 'Vigilance', 'VigilanceAlarm'],
  warning35:        ['EmergencyBrake', 'TPWS', 'Emergency'],
  fsMode:           ['LZBActive', 'ETCSMode', 'ATCMode', 'ATCActive'],
  endOfSupervision: ['LZBEnding', 'EOA', 'EndOfAuthority', 'EndOfSupervision'],
  tc26:             ['PantographControl', 'TC26', 'TrainControl26', 'CabControl26'],
  tc403:            ['tunnel', 'TrainControl403', 'CabControl403'],
  door59:           ['DoorsOpenCloseLeft', 'DoorLeft', 'LeftDoor', 'DoorL'],
  door60:           ['DoorsOpenCloseRight', 'DoorRight', 'RightDoor', 'DoorR'],
};

function pick(channels: Record<string, number>, names: string[]): number {
  for (const name of names) {
    if (name in channels) return channels[name];
    const found = Object.keys(channels).find(k => k.toLowerCase() === name.toLowerCase());
    if (found !== undefined) return channels[found];
  }
  return 0;
}

function pickOrFloat(channels: Record<string, number>, names: string[], floats: Record<string, number>, idx: number): number {
  for (const name of names) {
    if (name in channels) return channels[name];
    const found = Object.keys(channels).find(k => k.toLowerCase() === name.toLowerCase());
    if (found !== undefined) return channels[found];
  }
  return Number(floats[idx] ?? floats[String(idx)] ?? 0);
}

export function useTrainData() {
  const [data, setData] = useState<TrainData>({
    currentSpeed: 0, targetSpeed: 80, targetDistance: 2000, speedLimit: 140,
    mode: 'FS', level: '1', brakingActive: false, emergencyBrakeActive: false,
    speedRestrictions: [{ distance: 2000, speed: 80 }],
    fsMode: true, warning34: false, warning35: false, tc26: 0, tc403: 0, door59: 0, door60: 0,
    throttle: 0, brake: 0, endOfSupervisionWarning: false,
    gradient: 0, heading: 0, fuel: 0, inTunnel: false,
    scenarioTime: '00:00:00', latitude: 0, longitude: 0, loco: '',
  });

  const [isConnected, setIsConnected] = useState(false);
  const lastUpdateRef  = useRef(Date.now());
  const simState       = useRef({ speed: 0, distance: 2000 });
  const failCountRef   = useRef(0);
  const abortRef       = useRef<AbortController | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      if (abortRef.current) abortRef.current.abort();
      abortRef.current = new AbortController();
      const timeoutId  = setTimeout(() => abortRef.current?.abort(), FETCH_TIMEOUT_MS);

      try {
        const res = await fetch(BRIDGE_URL, { signal: abortRef.current.signal });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error('Bridge not ok');

        const json = await res.json();

        failCountRef.current = 0;
        setIsConnected(true);

        const ch: Record<string, number> = json.channels ?? {};
        const vt: Record<string, number> = json.virtual  ?? {};
        const floatsObj: Record<string, number> = json.floats ?? {};

        const currentSpeed            = pick(ch, CHANNEL_NAMES.speed);
        const targetSpeed             = pick(ch, CHANNEL_NAMES.targetSpeed);
        const targetDistance          = pick(ch, CHANNEL_NAMES.distance);
        const speedLimit              = pick(ch, CHANNEL_NAMES.speedLimit) || pick(ch, CHANNEL_NAMES.targetSpeed) || 200;
        const throttle                = pick(ch, CHANNEL_NAMES.throttle);
        const brake                   = pick(ch, CHANNEL_NAMES.brake);
        const warning34               = pick(ch, CHANNEL_NAMES.warning34)        === 1;
        const warning35               = pick(ch, CHANNEL_NAMES.warning35)        === 1;
        const fsMode                  = pick(ch, CHANNEL_NAMES.fsMode)           === 1;
        const endOfSupervisionWarning = pick(ch, CHANNEL_NAMES.endOfSupervision) === 1;
        const tc26   = pickOrFloat(ch, CHANNEL_NAMES.tc26,   floatsObj, 26);
        const tc403  = pickOrFloat(ch, CHANNEL_NAMES.tc403,  floatsObj, 403);
        const door59 = pickOrFloat(ch, CHANNEL_NAMES.door59, floatsObj, 59);
        const door60 = pickOrFloat(ch, CHANNEL_NAMES.door60, floatsObj, 60);

        const h = String(Math.floor(vt.time_h ?? 0)).padStart(2, '0');
        const m = String(Math.floor(vt.time_m ?? 0)).padStart(2, '0');
        const s = String(Math.floor(vt.time_s ?? 0)).padStart(2, '0');

        const restrictions: SpeedRestriction[] = [];
        if (targetDistance > 0) restrictions.push({ distance: targetDistance, speed: targetSpeed });

        setData(prev => ({
          ...prev,
          currentSpeed, targetSpeed, targetDistance, speedLimit,
          speedRestrictions: restrictions,
          mode: fsMode ? 'FS' : 'UN', fsMode,
          warning34, warning35, tc26, tc403, door59, door60,
          throttle, brake, endOfSupervisionWarning,
          gradient:     vt.gradient  ?? 0,
          heading:      vt.heading   ?? 0,
          fuel:         vt.fuel      ?? 0,
          inTunnel:    (vt.tunnel    ?? 0) === 1,
          latitude:     vt.latitude  ?? 0,
          longitude:    vt.longitude ?? 0,
          scenarioTime: `${h}:${m}:${s}`,
          loco:         json.loco ?? prev.loco,
        }));

      } catch (e: unknown) {
        clearTimeout(timeoutId);
        if (e instanceof Error && e.name === 'AbortError') return;
        failCountRef.current += 1;
        if (failCountRef.current >= MAX_FAILS_BEFORE_SIM) {
          setIsConnected(false);
          runSimulation();
        }
      }
    };

    const runSimulation = () => {
      const now = Date.now();
      const dt  = (now - lastUpdateRef.current) / 1000;
      lastUpdateRef.current = now;
      const s = simState.current;
      const curveLimit = calculatePermittedSpeed(s.distance, data.targetSpeed, 0.8);
      let throttle = 0, brake = 0;
      if (s.speed > curveLimit - 5 || s.speed > data.speedLimit) brake = 1.0;
      else if (s.speed < Math.min(data.speedLimit, curveLimit) - 10) throttle = 0.5;
      let newSpeedMs = (s.speed / 3.6) + (throttle - brake * 1.5 - (s.speed / 100) * 0.1) * dt;
      if (newSpeedMs < 0) newSpeedMs = 0;
      s.speed    = newSpeedMs * 3.6;
      s.distance -= newSpeedMs * dt;
      if (s.distance <= 0 && s.speed < 1) {
        s.distance = 4000; s.speed = 0;
        const newTarget = Math.random() > 0.5 ? 60 : 0;
        setData(prev => ({ ...prev, targetSpeed: newTarget, speedLimit: 160,
          speedRestrictions: [{ distance: 4000, speed: newTarget }] }));
        return;
      }
      setData(prev => ({ ...prev, currentSpeed: s.speed, targetDistance: s.distance,
        speedRestrictions: [{ distance: s.distance, speed: prev.targetSpeed }] }));
    };

    let active = true;
    const loop = async () => {
      while (active) {
        await fetchData();
        if (active) await new Promise(r => setTimeout(r, SIMULATION_TICK));
      }
    };
    loop();
    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, [data.targetSpeed, data.speedLimit]);

  return { data, isConnected };
}
