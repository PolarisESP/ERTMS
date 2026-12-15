/**
 * useActiveTrainData
 * ──────────────────
 * Sustituye a useTrainData. Lee /data/all del bridge, aplica el perfil
 * del tren seleccionado (S103 | BR407) y devuelve un TrainData idéntico
 * al interface original, con todos sus campos.
 *
 * Coloca en:  src/hooks/useActiveTrainData.ts
 */

import { useState, useEffect, useRef } from 'react';
import { calculatePermittedSpeed } from '../utils/etcs';
import { telemetryUrl } from '../utils/bridge';
import { telemetryStream } from '../utils/telemetryStream';

// ── Tipos públicos (idénticos al useTrainData original) ───────────────────────
export interface SpeedRestriction {
  distance: number;
  speed:    number;
}

export interface OcrInfo {
  speed:       number;
  distance:    number;
  state:       string;
  connected:   boolean;
  userEnabled: boolean;
  rawText?:    string;
  hudDetected?: boolean;
}

export interface BalizaTelemetry {
  seq: number;
  code: number;
  state: 'none' | 'via_libre' | 'via_libre_condicional' | 'anuncio_parada' | 'anuncio_precaucion' | 'preanuncio' | 'parada' | 'spad' | 'aws_warning' | 'aws_clear' | 'l1' | 'previa_parada' | 'parada_desviada' | 'paso_nivel' | 'lvi' | 'unknown';
}

export interface AsfaTelemetry {
  source: '447_digital' | '447_analog' | 'civia' | 'baliza' | '453' | 'none';
  eventId?: string;
  event?: BalizaTelemetry['state'];
  eventSource?: string;
  eventCount?: number;
  link?: 'baliza' | 'aws' | 'none';
  keys?: string[];
  finalSpeed?: number | null;
  vCurve?: number | null;
  type?: number;
  mode?: string;
  active: boolean;
  intervencion?: boolean;
  velAmbar?: boolean;
  velRojo?: boolean;
  luzVelo?: boolean;
  rebaseActive?: boolean;
  aumentoActive?: boolean;
  pnActive?: boolean;
  recRemaining?: number;
  lights?: Record<string, boolean>;
  eficacia?: boolean;
  verde?: boolean;
  amarillo?: boolean;
  roja?: boolean;
  rojo?: boolean;
  frenar?: boolean;
  freno?: boolean;
  alarma?: boolean;
  rearme?: boolean;
  rec?: boolean;
  rebauto?: boolean;
  beep?: number;
  diaNoche?: boolean;
  sobrevelocidad1?: boolean;
  sobrevelocidad2?: boolean;
  pasoNivel?: boolean;
  desviada?: boolean;
  baliza?: BalizaTelemetry;
}

export interface RouteContextStation {
  name: string;
  distanceM: number;
  lat: number;
  lon: number;
  isStop: boolean;
}

export interface RouteContextStop {
  marker?: { id: string | null; name: string; ribbonId: string; startM: number; endM: number } | null;
  previousLegM?: number | null;
  distanceSource?: 'structural_shortest_path' | null;
  order: number;
  name: string;
  station: string;
  dueTime: string | null;
  durationSec: number;
  timetabled: boolean;
  distanceM: number | null;
}

export interface RouteContextInfo {
  routeChoices?: { id: string; name: string }[];
  status: 'live' | 'indexing' | 'ambiguous';
  routeId: string | null;
  routeName: string | null;
  isLavCordobaMalaga: boolean;
  trackDistM?: number;
  pk: number | null;
  scenarioId: string | null;
  scenarioName: string | null;
  passedStation: string | null;
  upcomingStations: RouteContextStation[];
  stops: RouteContextStop[];
}

export interface PlayerRoute {
  status: 'live' | 'stale';
  sequence: number;
  speedLimit: number | null;
  limits: SpeedRestriction[];
  signal: { state: 'unknown' | 'none' | 'end_of_track' | 'warning' | 'stop'; distance?: number; aspect?: number | null };
  baliza?: BalizaTelemetry;
}

export interface TrainData {
  playerRoute?: PlayerRoute;
  routeContext?: RouteContextInfo;
  asfa?: AsfaTelemetry;
  baliza?: BalizaTelemetry;
  currentSpeed:            number;
  targetSpeed:             number;
  targetDistance:          number;
  speedLimit:              number;
  mode:                    'FS' | 'SR' | 'OS' | 'SH' | 'UN';
  level:                   string;
  brakingActive:           boolean;
  emergencyBrakeActive:    boolean;
  /** Disparo calculado por la fuente de señalización del puente. */
  signalTrip:              boolean;
  speedRestrictions:       SpeedRestriction[];
  fsMode:                  boolean;
  warning34:               boolean;
  warning35:               boolean;
  /** floats[26] equivalent: 0 = TC_02, 1 = TC_04 */
  tc26:                    number;
  /** canal 403 / tunnel: 0 = TC_20, 1 = TC_19 */
  tc403:                   number;
  /** door_left: 1 = puertas abiertas */
  door59:                  number;
  /** door_right: 1 = puertas abiertas */
  door60:                  number;
  throttle:                number;
  brake:                   number;
  endOfSupervisionWarning: boolean;
  gradient:                number;
  heading:                 number;
  fuel:                    number;
  inTunnel:                boolean;
  scenarioTime:            string;
  latitude:                number;
  longitude:               number;
  loco:                    string;
  /** canal 408 — segundos de simulación; se detiene cuando el juego está pausado */
  simSeconds:              number;
  lzbState:                number;
  lzbU:                    number;
  lzbB:                    number;
  lzbEnde:                 number;
  lzbActive:               boolean;
  lzbTargetSpeed:          number;
  lzbTargetDistance:       number;
  lzbVSoll:                number;
  atfSpeed?:               number;
  transitionAnnounced:     boolean;
  transitionType:          string;
  brakePercentage?:        number;
  maDistance?:             number;
  sspAhead?:               SpeedRestriction[];
}

export type TrainKey = 'S103' | 'BR407' | 'S100' | 'S102' | 'S112' | 'S130' | 'TGV' | '453' | 'CIVIA' | '447';

export function detectTrainKey(locoName: string): TrainKey | undefined {
  if (/s-?103|(?:^|[^0-9])103(?:[^0-9]|$)|ice3/i.test(locoName)) return 'S103';
  if (/(?:^|[^0-9])407(?:[^0-9]|$)|velaro/i.test(locoName)) return 'BR407';
  if (/s[-_\s]?100|(?:^|[^0-9])100(?:[^0-9]|$)/i.test(locoName)) return 'S100';
  if (/s[-_\s]?102|(?:^|[^0-9])102(?:[^0-9]|$)/i.test(locoName)) return 'S102';
  if (/s[-_\s]?112|(?:^|[^0-9])112(?:[^0-9]|$)/i.test(locoName)) return 'S112';
  if (/s[-_\s]?(?:130|730)|(?:^|[^0-9])(?:130|730)(?:[^0-9]|$)|alvia/i.test(locoName)) return 'S130';
  if (/tgv|duplex/i.test(locoName)) return 'TGV';
  if (/(?:^|[^0-9])453(?:[^0-9]|$)|traverso|flirt/i.test(locoName)) return '453';
  if (/civia|(?:^|[^0-9])46[345](?:[^0-9]|$)/i.test(locoName)) return 'CIVIA';
  if (/(?:^|[^0-9])447(?:[^0-9]|$)/i.test(locoName)) return '447';
}


// ── Constantes ────────────────────────────────────────────────────────────────
const BRIDGE_URL           = telemetryUrl('/data/all');
const SIMULATION_TICK      = 16;
const FETCH_TIMEOUT_MS     = 1400;
const STALE_RESET_MS       = 2500;
const MAX_FAILS_BEFORE_SIM = 6;

// Nombres de canal — mismos que el hook original, sirven como fallback
// cuando el perfil del bridge resuelve 0 para un campo.
const CH = {
  speed:            ['SpeedometerKPH', 'vSpeedometerKPH', 'SpeedoKPH', 'CabSpeedKPH'],
  targetSpeed:      ['RawSpeedTarget', 'TargetSpeed', 'PermittedSpeed', 'ATCSpeed'],
  distance:         ['RawTargetDistance', 'DistanceToTarget', 'DistanceToGo', 'TargetDistance'],
  speedLimit:       ['TVM_BlockSpeed', 'SpeedLimit', 'LineSpeed', 'MaxSpeed', 'PermittedSpeed'],
  atfSpeed:         ['VSoll', 'AFB_Speed', 'SpeedSet', 'ATFSpeedLimit'],
  throttle:         ['VirtualThrottle', 'SimpleThrottle', 'Throttle', 'Regulator'],
  brake:            ['VirtualBrake', 'TrainBrakeControl', 'TrainBrake', 'BrakeForce'],
  warning34:        ['VigilLight', 'VigilAlarm', 'AWS', 'Vigilance', 'VigilanceAlarm'],
  warning35:        ['EmergencyBrake', 'TPWS', 'Emergency'],
  fsMode:           ['LZB_LM_U', 'ETCSMode', 'ATCMode', 'ATCActive'],
  endOfSupervision: ['LZBEnding', 'EOA', 'EndOfAuthority', 'EndOfSupervision'],
  tc26:             ['PantographControl', 'TC26', 'TrainControl26', 'CabControl26'],
  tc403:            ['tunnel', 'TrainControl403', 'CabControl403'],
  door59:           ['DoorsOpenCloseLeft', 'DoorLeft', 'LeftDoor', 'DoorL'],
  door60:           ['DoorsOpenCloseRight', 'DoorOpenCloseRight', 'DoorRight', 'RightDoor', 'DoorR'],
};

const DEFAULT: TrainData = {
  currentSpeed: 0, targetSpeed: 0, targetDistance: 0, speedLimit: 0,
  mode: 'UN', level: '0', brakingActive: false, emergencyBrakeActive: false,
  signalTrip: false,
  speedRestrictions: [],
  fsMode: false, warning34: false, warning35: false,
  tc26: 0, tc403: 0, door59: 0, door60: 0,
  throttle: 0, brake: 0, endOfSupervisionWarning: false,
  gradient: 0, heading: 0, fuel: 0, inTunnel: false,
  scenarioTime: '00:00:00', latitude: 0, longitude: 0, loco: '',
  simSeconds: 0,
  lzbState: 0, lzbU: 0, lzbB: 0, lzbEnde: 0,
  lzbActive: false, lzbTargetSpeed: 0, lzbTargetDistance: 0, lzbVSoll: 0,
  atfSpeed: 0,
  transitionAnnounced: false, transitionType: 'NONE',
  maDistance: 3000, sspAhead: [],
};

// ── Helpers (idénticos al original) ──────────────────────────────────────────
function pick(ch: Record<string, number>, names: string[]): number {
  for (const name of names) {
    if (name in ch) return ch[name];
    const found = Object.keys(ch).find(k => k.toLowerCase() === name.toLowerCase());
    if (found !== undefined) return ch[found];
  }
  return 0;
}

function pickOrFloat(
  ch:     Record<string, number>,
  names:  string[],
  floats: Record<string, number>,
  idx:    number,
): number {
  const v = pick(ch, names);
  if (v !== 0) return v;
  return Number(floats[idx] ?? floats[String(idx)] ?? 0);
}

function padTime(n: number) { return String(Math.floor(n)).padStart(2, '0'); }

// ── Tipo de la respuesta /data/all ────────────────────────────────────────────
interface BridgeTrainEntry {
  speed:              number;
  target_speed:       number;
  target_dist:        number;
  speed_limit:        number;
  atf_speed?:         number;
  throttle:           number;
  brake:              number;
  warning34:          number;
  warning35:          number;
  etcs_active:        number;
  eoa:                number;
  tc26:               number;
  door_left:          number;
  door_right:         number;
  fs_mode:            boolean;
  end_of_supervision: boolean;
  uses_ocr_permitted: boolean;
  lzb_state?:         number;
  lzb_u?:             number;
  lzb_b?:             number;
  lzb_ende?:          number;
  transition_announced?: boolean;
  transition_type?:   string;
  ma_distance?:       number;
  ssp_ahead?:         Array<{ distance: number; speed: number }>;
}

interface BridgeAll {
  playerRoute?: PlayerRoute | null;
  connected: boolean;
  loco:      string;
  virtual:   Record<string, number>;
  channels:  Record<string, number>;
  floats:    Record<string, number>;
  signal?: {
    active: boolean;
    state: string;
    target_speed: number;
    distance: number;
    ma_distance?: number;
    trip: boolean;
    source: string;
    ssp_ahead?: Array<{ distance: number; speed: number }>;
  };
  ocr?: {
    permitted_speed: number;
    connected: boolean;
    user_enabled: boolean;
    signal_distance: number;
    signal_state: string;
    hud_detected: boolean;
    raw_text?: string;
  };
  trains:    Record<string, BridgeTrainEntry>;
}

// ── Hook principal ────────────────────────────────────────────────────────────
export function useActiveTrainData(selectedTrain: TrainKey | null) {
  const [data, setData]             = useState<TrainData>(DEFAULT);
  const [isConnected, setConnected] = useState(false);
  const [bridgeReachable, setBridgeReachable] = useState<boolean | null>(null);
  const [availableTrains, setAvail] = useState<string[]>([]);
  const [ocrInfo, setOcrInfo]       = useState<OcrInfo>({
    speed: 0,
    distance: 0,
    state: 'NONE',
    connected: false,
    userEnabled: true,
    rawText: '',
    hudDetected: false,
  });

  const lastGoodAtRef     = useRef(0);
  const lastGameConnAtRef = useRef(0);
  const failCountRef      = useRef(0);
  const abortRef          = useRef<AbortController | null>(null);

  useEffect(() => {
    const resetDisconnected = () => {
      setConnected(false);
      setData(prev => ({
        ...prev,
        playerRoute: undefined,
        routeContext: undefined,
        asfa: undefined,
        baliza: undefined,
        signalTrip: false,
        currentSpeed: 0,
        targetSpeed: 0,
        targetDistance: 0,
        speedLimit: 0,
        speedRestrictions: [],
        brakingActive: false,
        emergencyBrakeActive: false,
        latitude: 0,
        longitude: 0,
      }));
    };

    const applyBridgePayload = (json: BridgeAll & { bridgeError?: boolean }) => {
      if (json.bridgeError) {
        failCountRef.current += 1;
        setBridgeReachable(false);
        if (Date.now() - lastGoodAtRef.current >= STALE_RESET_MS) {
          resetDisconnected();
        }
        return;
      }

      const nowMs = Date.now();
      setBridgeReachable(true);
      lastGoodAtRef.current = nowMs;

      const rawGameConn = Boolean(json.connected && (Object.keys(json.channels ?? {}).length > 0 ||
        (json.loco && Number.isFinite(json.virtual?.speedKmh))));
      if (rawGameConn) {
        lastGameConnAtRef.current = nowMs;
      } else if ((nowMs - lastGameConnAtRef.current) < 1500 && lastGameConnAtRef.current > 0) {
        // Hold last live frame across momentary RailDriver blips without wiping routeContext
        return;
      }
      const isGameConn = rawGameConn;
      failCountRef.current = 0;
      setConnected(isGameConn);

      const trainKeys = Object.keys(json.trains ?? {});
      setAvail(trainKeys);

      const detected = detectTrainKey(json.loco || '');
      const inferredKey = detected && trainKeys.includes(detected) ? detected : trainKeys[0] as TrainKey | undefined;

      const trainKey   = (selectedTrain && json.trains?.[selectedTrain])
        ? selectedTrain
        : inferredKey;
      const t          = trainKey ? json.trains[trainKey] : null;

      if (json.ocr) {
        setOcrInfo({
          speed: Number(json.ocr.permitted_speed || 0),
          distance: Number(json.ocr.signal_distance || 0),
          state: String(json.ocr.signal_state || 'NONE'),
          connected: Boolean(json.ocr.connected),
          userEnabled: Boolean(json.ocr.user_enabled),
          rawText: String(json.ocr.raw_text || ''),
          hudDetected: Boolean(json.ocr.hud_detected),
        });
      }

      const ch     : Record<string, number> = json.channels ?? {};
      const vt     : Record<string, number> = json.virtual  ?? {};
      const floats : Record<string, number> = json.floats   ?? {};

      const speedFromDigits = (typeof ch.SpeedH === 'number' && typeof ch.SpeedU === 'number')
        ? (ch.SpeedH * 100 + ch.SpeedU)
        : null;
      const continuousChannelSpeed = (() => {
        for (const k of CH.speed) {
          if (typeof ch[k] === 'number' && Number.isFinite(ch[k])) return Math.abs(ch[k]);
        }
        return null;
      })();
      const bridgeSpeed = Number.isFinite(vt.speedKmh) ? Math.abs(vt.speedKmh) : null;
      const profileSpeed = t && Number.isFinite(t.speed) ? Math.abs(t.speed) : 0;
      // Older bridges may only provide the BR407 cab digits or a train-specific speed.
      const cabSpeed = speedFromDigits !== null && speedFromDigits > 1.5 && (continuousChannelSpeed ?? 0) < 0.1
        ? speedFromDigits : continuousChannelSpeed;
      const physicalSpeed = bridgeSpeed || (cabSpeed ?? speedFromDigits ?? profileSpeed);
      const rawSpeed = isGameConn ? physicalSpeed : 0;
      const currentSpeed = Math.abs(rawSpeed) < 0.8 ? 0 : Math.abs(rawSpeed);

        const targetSpeed = isGameConn
          ? ((t && typeof t.target_speed === 'number') ? t.target_speed : pick(ch, CH.targetSpeed))
          : 0;

        const targetDistance = isGameConn
          ? ((t && typeof t.target_dist === 'number') ? t.target_dist : pick(ch, CH.distance))
          : 0;

        const speedLimit = isGameConn
          ? ((t && typeof t.speed_limit === 'number' && t.speed_limit > 0) ? t.speed_limit : (pick(ch, CH.speedLimit) || pick(ch, CH.targetSpeed) || 0))
          : 0;

        const throttle = (t?.throttle || 0)
          || pick(ch, CH.throttle);

        const brake = (t?.brake || 0)
          || pick(ch, CH.brake);

        const warning34 = t
          ? t.warning34 > 0.5
          : pick(ch, CH.warning34) === 1;

        const warning35 = t
          ? t.warning35 > 0.5
          : pick(ch, CH.warning35) === 1;

        const fsMode = t
          ? t.fs_mode
          : pick(ch, CH.fsMode) === 1;

        const endOfSupervisionWarning = t
          ? t.end_of_supervision
          : pick(ch, CH.endOfSupervision) === 1;

        const tc26 = (t?.tc26 || 0) !== 0
          ? t!.tc26
          : pickOrFloat(ch, CH.tc26, floats, 26);

        const tc403 = pickOrFloat(ch, CH.tc403, floats, 403);

        const door59 = (t?.door_left || 0) !== 0
          ? t!.door_left
          : pickOrFloat(ch, CH.door59, floats, 59);

        const door60 = (t?.door_right || 0) !== 0
          ? t!.door_right
          : pickOrFloat(ch, CH.door60, floats, 60);

        const scenarioTime = `${padTime(vt.time_h ?? 0)}:${padTime(vt.time_m ?? 0)}:${padTime(vt.time_s ?? 0)}`;

        // Canal 408: segundos de simulación — se detiene al pausar el juego
        const simSeconds = Number(vt.time_s ?? 0);

        const lzbState = t?.lzb_state ?? pick(ch, ['SG_Lzb_State']);
        const lzbU     = t?.lzb_u     ?? pick(ch, ['LZB_LM_U']);
        const lzbB     = t?.lzb_b     ?? pick(ch, ['LZB_LM_B']);
        const lzbEnde  = t?.lzb_ende  ?? pick(ch, ['LZB_LM_Ende']);
        const lzbActive = Boolean(
          vt.lzbActive ||
          (json as any).lzbActive ||
          (t as any)?.lzb_active ||
          (ch.LZBLED ?? 0) > 0 ||
          lzbU > 0.5 ||
          lzbState >= 2
        );
        const lzbTargetSpeed = Number(vt.LZB_VZiel ?? (t as any)?.lzb_vziel ?? ch.LZB_VZiel ?? 0);
        const rawLzbLed = Number(vt.LZBLED ?? (t as any)?.lzb_led ?? ch.LZBLED ?? 0);
        const lzbTargetDistance = typeof (t as any)?.lzb_led === 'number' && (t as any).lzb_led > 0
          ? (t as any).lzb_led
          : (rawLzbLed > 0 && rawLzbLed <= 40 && 'LZBOnOff' in ch ? rawLzbLed * 100 : rawLzbLed);
        const lzbVSoll = Number(vt.VSoll ?? (t as any)?.vsoll ?? ch.VSoll ?? 0);
        const atfSpeed = Number(t?.atf_speed ?? vt.atfSpeed ?? vt.VSoll ?? (t as any)?.vsoll ?? pick(ch, CH.atfSpeed) ?? 0);

        const transitionAnnounced = Boolean(lzbActive && (t?.transition_announced || lzbState === 1 || lzbEnde === 1));
        const transitionType = lzbActive ? (t?.transition_type || (lzbEnde === 1 ? 'EOA' : lzbState === 1 ? 'STM_ENTRY' : 'NONE')) : 'NONE';

        const isFs = Boolean(fsMode || lzbU === 1 || lzbState >= 2 || lzbActive);
        const detectedLevel = isFs ? 'STM' : 'N0';

        const maDistance = Number(t?.ma_distance ?? json.signal?.ma_distance ?? vt.maDistance ?? 3000);
        const sspList = t?.ssp_ahead ?? json.signal?.ssp_ahead ?? [];

        const restrictions: SpeedRestriction[] = [];

        // 1. Añadir escalones de velocidad aprendidos (SSP)
        if (Array.isArray(sspList)) {
          for (const s of sspList) {
            if (s.distance > 0 && s.speed > 0) {
              restrictions.push({ distance: s.distance, speed: s.speed });
            }
          }
        }

        // 2. Si hay una reducción de velocidad por señal o LZB (parada / precaución)
        if (targetDistance > 0 && targetSpeed >= 0 && targetSpeed < speedLimit) {
          const exists = restrictions.some(r => Math.abs(r.distance - targetDistance) < 50 && r.speed === targetSpeed);
          if (!exists) {
            restrictions.push({ distance: targetDistance, speed: targetSpeed });
          }
        }

        // Ordenar por distancia ascendente
        restrictions.sort((a, b) => a.distance - b.distance);

        setData(prev => ({
          ...prev,
          currentSpeed, targetSpeed, targetDistance, speedLimit,
          speedRestrictions: restrictions,
          playerRoute: isGameConn ? json.playerRoute ?? undefined : undefined,
          routeContext: isGameConn ? (((vt as any).routeContext as RouteContextInfo | undefined) ?? undefined) : undefined,
          asfa: isGameConn ? vt.asfa ?? undefined : undefined,
          baliza: isGameConn ? (json.playerRoute?.baliza ?? vt.baliza ?? undefined) : undefined,
          maDistance: json.playerRoute ? undefined : maDistance,
          sspAhead: sspList,
          mode: isFs ? 'FS' : 'UN',
          fsMode: isFs,
          warning34, warning35, tc26, tc403, door59, door60,
          throttle, brake,
          endOfSupervisionWarning: Boolean(lzbActive && (endOfSupervisionWarning || lzbEnde === 1)),
          brakingActive:        brake > 0.1,
          emergencyBrakeActive: warning35,
          signalTrip: isGameConn && !json.playerRoute && Boolean(json.signal?.trip),
          level:                detectedLevel,
          lzbState, lzbU, lzbB, lzbEnde,
          lzbActive, lzbTargetSpeed, lzbTargetDistance, lzbVSoll,
          atfSpeed,
          transitionAnnounced, transitionType,
          gradient:    vt.gradient  ?? 0,
          heading:     vt.heading   ?? 0,
          fuel:        vt.fuel      ?? 0,
          inTunnel:   (vt.tunnel    ?? 0) === 1,
          latitude:    vt.lat ?? vt.latitude ?? 0,
          longitude:   vt.lon ?? vt.longitude ?? 0,
          scenarioTime,
          loco:        json.loco ?? prev.loco,
          simSeconds,
        }));
    };

    const fetchData = async () => {
      if (abortRef.current) return;
      const controller = new AbortController();
      abortRef.current = controller;
      const timeoutId  = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      try {
        const res = await fetch(BRIDGE_URL, { signal: controller.signal, cache: 'no-store' });
        clearTimeout(timeoutId);
        abortRef.current = null;
        if (!res.ok) throw new Error('Bridge not ok');
        const json: BridgeAll = await res.json();
        applyBridgePayload(json);
      } catch (_e: unknown) {
        clearTimeout(timeoutId);
        abortRef.current = null;
        failCountRef.current += 1;
        if (failCountRef.current >= MAX_FAILS_BEFORE_SIM && (Date.now() - lastGoodAtRef.current) >= STALE_RESET_MS) {
          setBridgeReachable(false);
          resetDisconnected();
        }
      }
    };

    const unsubscribe = telemetryStream.canUseSse()
      ? telemetryStream.subscribeTelemetry((payload) => {
          applyBridgePayload(payload as BridgeAll & { bridgeError?: boolean });
        })
      : null;

    let active = true;
    const loop = async () => {
      while (active) {
        if (!telemetryStream.canUseSse() || !telemetryStream.hasRecentTelemetry(1800)) {
          await fetchData();
        }
        if (active) await new Promise(r => setTimeout(r, telemetryStream.canUseSse() ? 250 : SIMULATION_TICK));
      }
    };
    loop();

    return () => {
      active = false;
      unsubscribe?.();
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [selectedTrain]);

  return { data, isConnected, bridgeReachable, loco: data.loco, availableTrains, ocrInfo };
}
