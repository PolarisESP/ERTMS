/**
 * useRouteDistance.ts
 *
 * Odometría Híbrida (GPS + Odometría por tiempo de simulación 408)
 * + Proyección a 32 km (Eventos y Cascada de Velocidades)
 * + Superposición Dinámica LZB ("Gana el más restrictivo")
 */

import { useEffect, useRef, useState } from 'react';
import {
  getRouteConfig,
  getStaticSpeedAtPk,
  getStaticSpeedRestrictionsAhead,
  getRouteLevelAtPk,
  MAX_ROUTE_KM,
  MIN_ROUTE_KM,
  projectGpsToPkWithDist,
  RouteEvent,
  STATION_KM,
} from '../utils/routeData';

export interface LevelTransitionInfo {
  fromLevel: 'N0' | 'N1' | 'STM';
  toLevel:   'N0' | 'N1' | 'STM';
  distanceM: number;
  announced: boolean;
  active:    boolean;
}

export interface UpcomingEvent extends RouteEvent {
  distanceM: number;
  isStop?:   boolean;
  isDynamic?: boolean;
}

export interface SpeedRestriction {
  distance: number;
  speed:    number;
}

export interface RutaInfo {
  lav:       string;
  sentido?:  string;
  estacion?: string;
}

export interface RouteTelemetry {
  lat?:            number;
  lon?:            number;
  simTime?:        number;
  speedKmh?:       number;
  gradient?:       number;
  lzbActive?:      boolean;
  lzbTargetSpeed?: number;
  lzbTargetDist?:  number;
  speedLimit?:     number;
  routeContext?:   import('./useActiveTrainData').RouteContextInfo;
  onPassedEvent?:  (event: RouteEvent) => void;
}

const LOOKAHEAD_M        = 32000; // 32 km
const INTERVAL_MS        = 16;    // 60 Hz para odometría 1:1 con el puente y velocímetro
const BIF_KM             = 0.000; // Bifurcación Málaga AV (PK 0.000 Línea 030)
const MALAGA_SIGNAL_KM   = 153.500;
const TRANSITION_DELAY   = 4000;
const OFF_ROUTE_THRESH_M = 180;   // >180 m del trazado exacto AVE Córdoba-Málaga => otra ruta (evita falsos positivos en Málaga-Bobadilla)

export function useRouteDistance(rutaInfo: RutaInfo | null, telemetry?: RouteTelemetry) {
  const [upcomingEvents, setUpcoming]          = useState<UpcomingEvent[]>([]);
  const [speedRestrictions, setRestrictions]  = useState<SpeedRestriction[]>([]);
  const [currentSpeedLimit, setCurrentLimit]   = useState<number>(30);
  const [currentPk, setCurrentPk]              = useState<number>(0);
  const [passedEvent, setPassed]               = useState<RouteEvent | null>(null);
  const [activeEvents, setActiveEvents]        = useState<RouteEvent[]>([]);
  const [bifCrossed, setBifCrossed]            = useState(false);
  const [levelTransition, setTransition]       = useState<LevelTransitionInfo | null>(null);
  const [routeLevel, setRouteLevel]            = useState<'N0' | 'N1' | 'STM'>('N0');
  const [offRoute, setOffRoute]                = useState<boolean>(false);
  const [tripDistanceM, setTripDistanceM]      = useState<number>(0);

  const passedKmRef      = useRef<Set<string>>(new Set());
  const passedDynRef     = useRef<Set<string>>(new Set());
  const dynRouteIdRef    = useRef<string | null>(null);
  const currentKmRef     = useRef<number>(0);
  const configRef        = useRef<ReturnType<typeof getRouteConfig> | null>(null);
  const speedRef         = useRef<number>(0);
  const bifCrossedRef    = useRef<boolean>(false);
  const hasGpsLockRef    = useRef<boolean>(false);
  const lastSimTimeRef   = useRef<number | null>(null);
  const lastSimWallRef   = useRef<number>(0);
  const lastLoopWallRef  = useRef<number>(0);
  const lastRcSigRef     = useRef<string>('');
  const lastRcAtRef      = useRef<number>(0);
  const lastGpsRef       = useRef<{ lat: number; lon: number } | null>(null);
  const offRouteRef      = useRef<boolean>(false);
  const tripDistanceMRef = useRef<number>(0);

  const eventKey = (e: RouteEvent) => `${e.type}:${e.km.toFixed(3)}:${e.label}`;
  const seedPassedBehind = (pk: number, dir: 1 | -1, events: RouteEvent[]) => {
    const passed = new Set<string>();
    for (const e of events) {
      // Seed events already behind or right at the spawn platform (±30m) without triggering chimes
      const isBehind = dir === 1 ? e.km <= pk + 0.03 : e.km >= pk - 0.03;
      if (isBehind) passed.add(eventKey(e));
    }
    passedKmRef.current = passed;
  };

  const teleRef = useRef<RouteTelemetry>({});
  teleRef.current = telemetry ?? {};

  const setSpeed = (kmh: number) => { speedRef.current = kmh; };

  // ── Inicialización o cambio de ruta ──────────────────────────────────────────
  useEffect(() => {
    const lat = teleRef.current.lat ?? 0;
    const lon = teleRef.current.lon ?? 0;

    // Sentido y estación por defecto si no han sido seleccionados manualmente
    const sentidoDefault = (lat > 10 && lat < 37.2) ? 'S Córdoba' : 'S Málaga';
    const estacionDefault = sentidoDefault === 'S Córdoba' ? 'Málaga' : 'Córdoba';

    const lav = rutaInfo?.lav ?? 'LAV Málaga-Córdoba';
    const sentido = rutaInfo?.sentido ?? sentidoDefault;
    const estacion = rutaInfo?.estacion ?? estacionDefault;

    const cfg = getRouteConfig(sentido, estacion);
    let startKm = STATION_KM[estacion] ?? cfg.startKm;

    // Nunca activar LAV hardcoded hasta que routeContext confirme positivamente isLavCordobaMalaga
    const validGps = Math.abs(lat) > 10 && Math.abs(lon) > 0.1;
    let isOffRoute = true;
    const initRc = teleRef.current.routeContext;
    if (validGps && initRc?.isLavCordobaMalaga) {
      const proj = projectGpsToPkWithDist(lat, lon);
      isOffRoute = proj.distanceM > OFF_ROUTE_THRESH_M;
      if (!isOffRoute) {
        startKm = proj.pk;
      }
    }

    const alreadyCrossed = !isOffRoute && (
      cfg.direction === 1
        ? startKm >= BIF_KM
        : startKm <= BIF_KM
    );

    configRef.current       = cfg;
    hasGpsLockRef.current   = validGps;
    offRouteRef.current     = isOffRoute;
    tripDistanceMRef.current = 0;
    seedPassedBehind(startKm, cfg.direction, cfg.events);
    currentKmRef.current    = startKm;
    bifCrossedRef.current   = alreadyCrossed;
    lastSimTimeRef.current  = teleRef.current.simTime ?? null;

    const initialLvl = isOffRoute ? 'N0' : getRouteLevelAtPk(startKm, cfg.direction);
    setOffRoute(isOffRoute);
    setTripDistanceM(0);
    setRouteLevel(initialLvl);
    setCurrentPk(startKm);
    setUpcoming([]);
    setRestrictions([]);
    setActiveEvents([]);
    setBifCrossed(alreadyCrossed);
    setTransition(null);
  }, [rutaInfo?.lav, rutaInfo?.sentido, rutaInfo?.estacion]);

  // ── Bucle de odometría métrica (canal 408) + GPS + LZB ───────────────────────
  useEffect(() => {
    const id = setInterval(() => {
      let cfg = configRef.current;
      if (!cfg) return;

      const t = teleRef.current;
      const speedKmh = t.speedKmh !== undefined ? t.speedKmh : speedRef.current;
      speedRef.current = speedKmh;

      // 1. Integración continua a 60 Hz mediante reloj de alta precisión (performance.now)
      //    Usamos simTime (canal 408) como detector de pausa: si lleva >1.2 s congelado, detenemos el avance.
      const nowWall = performance.now();
      const dtWall = lastLoopWallRef.current > 0 ? Math.min(0.15, (nowWall - lastLoopWallRef.current) / 1000) : 0.016;
      lastLoopWallRef.current = nowWall;

      const simTime = t.simTime;
      let isPausedBySimTime = false;
      if (simTime !== undefined && simTime !== null && simTime > 0) {
        if (lastSimTimeRef.current === null || Math.abs(simTime - lastSimTimeRef.current) > 1e-4) {
          lastSimTimeRef.current = simTime;
          lastSimWallRef.current = nowWall;
        } else if ((nowWall - lastSimWallRef.current) > 1200) {
          isPausedBySimTime = true;
        }
      }

      let frameDeltaM = 0;
      if (!isPausedBySimTime && dtWall > 0 && Math.abs(speedKmh) > 0.5) {
        frameDeltaM = (speedKmh / 3.6) * dtWall;
        tripDistanceMRef.current = Math.max(0, tripDistanceMRef.current + Math.abs(frameDeltaM));
        if (!offRouteRef.current) {
          currentKmRef.current += (frameDeltaM / 1000) * cfg.direction;
        }
      }
      setTripDistanceM(Math.round(tripDistanceMRef.current));

      // 2. Corrección / anclaje por GPS real (canales 400 y 401)
      const lat = t.lat ?? 0;
      const lon = t.lon ?? 0;
      let jumpedPosition = false;
      if (Math.abs(lat) > 10 && Math.abs(lon) > 0.1) {
        const proj = projectGpsToPkWithDist(lat, lon);
        const rc = t.routeContext;
        // Solo entrar en modo LAV hardcoded si RouteSync confirma positivamente LAV Malaga-Cordoba
        const nowOffRoute = !(rc?.isLavCordobaMalaga && proj.distanceM <= OFF_ROUTE_THRESH_M);
        if (nowOffRoute !== offRouteRef.current) {
          offRouteRef.current = nowOffRoute;
          setOffRoute(nowOffRoute);
          if (nowOffRoute) {
            setTransition(null);
            setUpcoming([]);
            setActiveEvents([]);
          }
        }

        if (nowOffRoute) {
          lastGpsRef.current = { lat, lon };
          hasGpsLockRef.current = true;
          const liveLimit = t.speedLimit && t.speedLimit > 0 ? Math.round(t.speedLimit) : 300;
          setCurrentLimit(liveLimit);
          const lzbActive = Boolean(t.lzbActive);
          const lzbTargetDist = t.lzbTargetDist ?? 0;
          const lzbTargetSpeed = t.lzbTargetSpeed ?? 0;
          if (lzbActive && lzbTargetDist > 0 && lzbTargetDist <= LOOKAHEAD_M) {
            setRestrictions([{ distance: Math.round(lzbTargetDist), speed: lzbTargetSpeed }]);
          } else {
            setRestrictions([]);
          }

          if (rc?.routeId) {
            if (dynRouteIdRef.current !== rc.routeId) {
              dynRouteIdRef.current = rc.routeId;
              passedDynRef.current.clear();
              if (rc.passedStation) passedDynRef.current.add(rc.passedStation.toLowerCase());
            } else if (rc.passedStation && Math.abs(speedKmh) > 1.5) {
              const pKey = rc.passedStation.toLowerCase();
              if (!passedDynRef.current.has(pKey)) {
                passedDynRef.current.add(pKey);
                const passedEvt: RouteEvent = {
                  km: rc.pk ?? 0,
                  label: rc.passedStation,
                  type: 'estacion',
                  icon: 'PL_21',
                };
                setPassed(passedEvt);
                teleRef.current.onPassedEvent?.(passedEvt);
                setTimeout(() => setPassed(null), 100);
              }
            }
            if (rc.pk != null) setCurrentPk(rc.pk);
            const rcSig = (rc.upcomingStations ?? []).map(s => `${s.name}:${Math.round(s.distanceM)}`).join('|');
            if (rcSig !== lastRcSigRef.current) {
              lastRcSigRef.current = rcSig;
              lastRcAtRef.current = nowWall;
            }
            const elapsedSinceRcS = Math.min(1.5, Math.max(0, (nowWall - lastRcAtRef.current) / 1000));
            const interpOffsetM = (!isPausedBySimTime && Math.abs(speedKmh) > 0.5)
              ? (Math.abs(speedKmh) / 3.6) * elapsedSinceRcS
              : 0;
            const dynEvents: UpcomingEvent[] = (rc.upcomingStations ?? []).map((st) => ({
              km: rc.pk ?? 0,
              label: st.name,
              type: 'estacion',
              icon: 'PL_21',
              distanceM: Math.max(0, Math.round(st.distanceM - interpOffsetM)),
              isStop: st.isStop,
              isDynamic: true,
            }));
            setUpcoming(dynEvents);
          } else {
            setUpcoming([]);
          }
          return;
        }

        // Auto-alinear sentido si no fue fijado manualmente (Málaga -> S Córdoba, Córdoba -> S Málaga)
        let dirChanged = false;
        if (!rutaInfo?.sentido) {
          const autoSentido = (lat < 37.2 || currentKmRef.current > 100) ? 'S Córdoba' : 'S Málaga';
          const neededDir: 1 | -1 = autoSentido === 'S Córdoba' ? -1 : 1;
          if (configRef.current && configRef.current.direction !== neededDir) {
            const autoEstacion = autoSentido === 'S Córdoba' ? 'Málaga' : 'Córdoba';
            configRef.current = getRouteConfig(autoSentido, autoEstacion);
            cfg = configRef.current;
            dirChanged = true;
          }
        }

        const lastGps = lastGpsRef.current;
        if (!lastGps || dirChanged || !hasGpsLockRef.current || Math.abs(lastGps.lat - lat) > 1e-6 || Math.abs(lastGps.lon - lon) > 1e-6) {
          const gpsPk = proj.pk;
          lastGpsRef.current = { lat, lon };

          const diff = Math.abs(gpsPk - currentKmRef.current);
          if (!hasGpsLockRef.current || dirChanged || diff > 0.5) {
            // Primer enganche GPS, cambio de sentido o salto de escenario: anclaje silencioso sin disparar eventos pasados
            hasGpsLockRef.current = true;
            jumpedPosition = true;
            currentKmRef.current = gpsPk;
            seedPassedBehind(gpsPk, cfg.direction, cfg.events);
            const crossed = cfg.direction === 1 ? gpsPk >= BIF_KM : gpsPk <= BIF_KM;
            bifCrossedRef.current = crossed;
            setBifCrossed(crossed);
          } else if (diff > 0.01) {
            // Suavizado suave entre GPS y odometría
            currentKmRef.current = currentKmRef.current * 0.85 + gpsPk * 0.15;
          }
        }
      }

      // Asegurar límites del trazado (-14.85 Córdoba → 0.0 BIF Málaga → 154.5 Málaga M.Z.)
      currentKmRef.current = Math.max(MIN_ROUTE_KM, Math.min(MAX_ROUTE_KM, currentKmRef.current));
      const posKm = currentKmRef.current;
      setCurrentPk(posKm);

      // 3. Supervisión de transiciones de nivel oficiales
      // A) Salida de Málaga María Zambrano (Sentido Córdoba, descendente):
      //    Vías de andén a 30 km/h en Nivel 0 hasta la señal de salida en PK 153.5.
      if (cfg.direction === -1) {
        if (posKm > MALAGA_SIGNAL_KM && posKm <= MALAGA_SIGNAL_KM + 0.400) {
          // Dentro de los 400m previos a la señal: anuncio de Nivel 1 (LE_10 / LE_11)
          const distToSignal = Math.round((posKm - MALAGA_SIGNAL_KM) * 1000);
          setTransition({
            fromLevel: 'N0',
            toLevel: 'N1',
            distanceM: distToSignal,
            announced: true,
            active: false,
          });
        } else if (posKm <= MALAGA_SIGNAL_KM && posKm >= MALAGA_SIGNAL_KM - 0.200) {
          // Cruce de la señal de salida: transición ejecutada a Nivel 1
          setTransition({
            fromLevel: 'N0',
            toLevel: 'N1',
            distanceM: 0,
            announced: false,
            active: true,
          });
        } else if (!bifCrossedRef.current && posKm <= BIF_KM) {
          bifCrossedRef.current = true;
          setBifCrossed(true);
          setTransition({
            fromLevel: 'N1',
            toLevel: 'STM',
            distanceM: 0,
            announced: false,
            active: true,
          });
          setTimeout(() => setTransition(null), TRANSITION_DELAY);
        } else {
          setTransition(null);
        }
      } else {
        // Sentido Málaga (ascendente):
        // B) Entrada a Málaga María Zambrano: anuncio previo a 1.000m (PK 152.5 a 153.5)
        if (posKm >= MALAGA_SIGNAL_KM - 1.0 && posKm < MALAGA_SIGNAL_KM) {
          const distToSignal = Math.round((MALAGA_SIGNAL_KM - posKm) * 1000);
          setTransition({
            fromLevel: 'N1',
            toLevel: 'N0',
            distanceM: distToSignal,
            announced: true,
            active: false,
          });
        } else if (posKm >= MALAGA_SIGNAL_KM && posKm <= MALAGA_SIGNAL_KM + 0.200) {
          setTransition({
            fromLevel: 'N1',
            toLevel: 'N0',
            distanceM: 0,
            announced: false,
            active: true,
          });
        } else if (!bifCrossedRef.current && posKm >= BIF_KM) {
          bifCrossedRef.current = true;
          setBifCrossed(true);
          setTransition({
            fromLevel: 'STM',
            toLevel: 'N1',
            distanceM: 0,
            announced: false,
            active: true,
          });
          setTimeout(() => setTransition(null), TRANSITION_DELAY);
        } else {
          setTransition(null);
        }
      }

      // 4. Detectar eventos que acabamos de pasar en marcha
      if (!jumpedPosition && Math.abs(speedKmh) > 1.0) {
        cfg.events.forEach(e => {
          const key = eventKey(e);
          if (passedKmRef.current.has(key)) return;
          const passed = cfg.direction === 1 ? posKm >= e.km : posKm <= e.km;
          if (passed) {
            passedKmRef.current.add(key);
            setPassed(e);
            teleRef.current.onPassedEvent?.(e);
            setTimeout(() => setPassed(null), 100);
          }
        });
      }

      // 5. Proyección de eventos a 32 km
      const upcoming: UpcomingEvent[] = cfg.events
        .map(e => ({ ...e, distanceM: Math.round(Math.abs(e.km - posKm) * 1000) }))
        .filter(e => {
          const ahead = cfg.direction === 1 ? e.km > posKm : e.km < posKm;
          return ahead && e.distanceM <= LOOKAHEAD_M;
        })
        .sort((a, b) => a.distanceM - b.distanceM);

      setUpcoming(upcoming);

      // 6. Cascada de velocidades estáticas a 32 km desde routeData.ts
      const staticSpeedLimit = getStaticSpeedAtPk(posKm, cfg.direction);
      setCurrentLimit(staticSpeedLimit);

      const staticRestrictions = getStaticSpeedRestrictionsAhead(posKm, cfg.direction, LOOKAHEAD_M);
      const mergedRestrictions: SpeedRestriction[] = [...staticRestrictions];

      // 7. Superposición dinámica de LZB ("Gana el más restrictivo")
      const lzbActive = Boolean(t.lzbActive);
      const lzbTargetDist = t.lzbTargetDist ?? 0;
      const lzbTargetSpeed = t.lzbTargetSpeed ?? 0;

      if (lzbActive && lzbTargetDist > 0 && lzbTargetDist <= LOOKAHEAD_M) {
        const lzbTargetPk = posKm + (lzbTargetDist / 1000) * cfg.direction;
        const staticSpeedAtTarget = getStaticSpeedAtPk(lzbTargetPk, cfg.direction);

        // Si LZB es más restrictivo (ej. 0 km/h por señal roja, o 60 km/h por aguja)
        if (lzbTargetSpeed < staticSpeedAtTarget) {
          const existingIdx = mergedRestrictions.findIndex(r => Math.abs(r.distance - lzbTargetDist) < 150);
          if (existingIdx >= 0) {
            mergedRestrictions[existingIdx] = {
              distance: Math.round(lzbTargetDist),
              speed: Math.min(mergedRestrictions[existingIdx].speed, lzbTargetSpeed),
            };
          } else {
            mergedRestrictions.push({
              distance: Math.round(lzbTargetDist),
              speed: lzbTargetSpeed,
            });
          }
        }
      }

      mergedRestrictions.sort((a, b) => a.distance - b.distance);
      setRestrictions(mergedRestrictions);

      // Eventos activos (túneles o viaductos en los que nos encontramos actualmente)
      const active = cfg.events.filter(e => {
        if (!e.kmCordoba) return false;
        const lo = Math.min(e.km, e.kmCordoba);
        const hi = Math.max(e.km, e.kmCordoba);
        return posKm >= lo && posKm <= hi;
      });
      setActiveEvents(active);

      const currentLvl = getRouteLevelAtPk(posKm, cfg.direction);
      setRouteLevel(currentLvl);

    }, INTERVAL_MS);

    return () => clearInterval(id);
  }, []);

  return {
    setSpeed,
    upcomingEvents,
    speedRestrictions,
    currentSpeedLimit,
    currentPk,
    bifCrossed,
    levelTransition,
    routeLevel,
    bifDirection: configRef.current?.direction ?? -1,
    passedEvent,
    activeEvents,
    offRoute,
    tripDistanceM,
  };
}
