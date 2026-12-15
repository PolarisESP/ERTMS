import React, { useState, useEffect, useRef } from 'react';
import { Speedometer } from './Speedometer';
import { AsfaPanel } from '../asfa/AsfaPanel';
import { ServicePlanner } from './ServicePlanner';
import { useServiceStop } from '../../hooks/useServiceStop';
import { routeProfile } from '../../utils/routeProfile';
import { PlanningArea } from './PlanningArea';
import { ButtonMenu } from './ButtonMenu';
import { detectTrainKey, useActiveTrainData, TrainData, TrainKey, SpeedRestriction } from '../../hooks/useActiveTrainData';
import { MODE_ICONS } from '../../utils/ModeIcons';
import { useRouteDistance, UpcomingEvent } from '../../hooks/useRouteDistance';
import { ETCS_COLORS, calculatePermittedSpeed, calculateEBISpeed, calculateSBISpeed, getSpeedoScaleForTrain, SpeedoScale } from '../../utils/etcs';
import renfeAveLogo from '../../assets/renfe-ave.jpg';
import { div } from 'motion/react-m';
import { OverlayHeader } from './OverlayHeader';
import { useCabFullscreen } from '../../hooks/useCabFullscreen';
import { MobileQrModal } from './MobileQrModal';
import { soundManager } from '../../utils/soundManager';
import { selectSimulatorRoute, requestRadioPass, setSimulatorEmergencyBrake, setSimulatorServiceBrake } from '../../utils/bridge';
import { telemetryStream, MirrorEnvelope } from '../../utils/telemetryStream';
import { EraAreaDContent, EraDmiScreen, MissionData, PRESET_TRAINS } from './som/EraAreaDContent';

const ICON_ROW_H        = 45;
const BOX_H             = 46;

const TRAIN_OPTIONS = [
  { key: 'S103',  label: 'S103'  },
  { key: 'S100',  label: 'S100'  },
  { key: 'S102',  label: 'S102'  },
  { key: 'S112',  label: 'S112'  },
  { key: 'S130',  label: 'S130'  },
  { key: 'BR407', label: 'BR407' },
  { key: '453',   label: 'S-453' },
  { key: 'CIVIA', label: 'Civia' },
  { key: '447',   label: '447'   },
  { key: 'TGV',   label: 'TGV (NO USAR)' },
];
const GRID_CELLS = TRAIN_OPTIONS.length;

// ── Overlay selección de tren ─────────────────────────────────────────────────
const TrenMenuOverlay = ({
  selectedTrain, onConfirm, onCancel,
}: {
  selectedTrain: string | null;
  onConfirm: (key: string | null) => void;
  onCancel: () => void;
}) => {
  const [tempSelection, setTempSelection] = useState<string | null>(null);
  const selectedLabel = TRAIN_OPTIONS.find(t => t.key === tempSelection)?.label ?? '';

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 200, background: '#06101e', display: 'flex', flexDirection: 'column', fontFamily: 'monospace', paddingTop: '20px' }}>
      <div style={{ maxWidth: '400px', background: '#000', padding: '10px 100px', textAlign: 'center', color: '#c8d8e8', fontSize: 13, fontWeight: 'bold', letterSpacing: '0.06em' }}>
        Datos de tren
      </div>
      <div style={{ flex: 1, display: 'flex' }}>
        <div style={{ flex: 3 }} />
        <div style={{ flex: 3, display: 'flex', flexDirection: 'column', padding: '12px 10px 20px 20px', justifyContent: 'flex-end' }}>
          <div style={{ display: 'flex', gap: 3, marginBottom: 75 }}>
            <div style={{ flex: 2, background: '#fff', height: 35, display: 'flex', alignItems: 'center', paddingLeft: 8, fontSize: 16, fontWeight: 'bold', color: '#000' }}>{selectedLabel}</div>
            <div style={{ flex: 1, background: '#fff', height: 35, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 'bold', color: '#000' }}>{selectedTrain ?? ''}</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gridAutoRows: '65px', gap: '4px', background: '#5ab2e6', border: '3px solid #5ab2e6', minWidth: 0, width: '100%', overflow: 'hidden' }}>
            {Array.from({ length: GRID_CELLS }).map((_, i) => {
              const opt = TRAIN_OPTIONS[i];
              const active = opt && tempSelection === opt.key;
              return opt ? (
                <button key={opt.key} onClick={() => { soundManager.playClick(); setTempSelection(opt.key); }} style={{ background: active ? '#73c5fa' : '#278ad6', border: 'none', color: '#fff', fontSize: 11, fontWeight: 'bold', cursor: 'pointer', width: '100%', minWidth: 0, height: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{opt.label}</button>
              ) : (
                <div key={i} style={{ background: '#278ad6', width: '100%', height: '100%' }} />
              );
            })}
            <div style={{ gridColumn: 'span 3', background: '#278ad6', width: '100%', height: '100%' }} />
            <button onClick={() => { soundManager.playClick(); onConfirm(tempSelection); }} style={{ gridColumn: 'span 6', background: '#278ad6', border: 'none', color: '#fff', fontSize: 14, fontWeight: 'bold', cursor: 'pointer', width: '100%', height: '100%' }}>sí</button>
            <button onClick={() => { soundManager.playClick(); onCancel(); }} style={{ gridColumn: 'span 3', background: '#278ad6', border: 'none', color: '#fff', fontSize: 14, fontWeight: 'bold', cursor: 'pointer', width: '100%', height: '100%' }}>x</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ── Overlay ruta ──────────────────────────────────────────────────────────────
type RutaStep = 'lav' | 'sentido' | 'estacion';
interface RutaInfo { lav: string; sentido?: string; estacion?: string }

const RutaOverlay = ({ onDone, onCancel }: { onDone: (info: RutaInfo) => void; onCancel: () => void }) => {
  const [step, setStep]       = useState<RutaStep>('lav');
  const [lav, setLav]         = useState('');
  const [sentido, setSentido] = useState('');

  const estaciones = sentido === 'S Córdoba'
    ? ['Málaga', 'Antequera', 'Puente Genil', 'Córdoba']
    : ['Córdoba', 'Puente Genil', 'Antequera', 'Málaga'];

  const title = step === 'lav' ? 'Ruta' : step === 'sentido' ? 'Sentido' : 'Estación de inicio';

  const handleBack = () => {
    if (step === 'lav')     { onCancel(); return; }
    if (step === 'sentido') { setStep('lav'); return; }
    setStep('sentido');
  };

  const options =
    step === 'lav' ? [
      { label: 'LAV Iberia',         onClick: () => onDone({ lav: 'LAV Iberia' }) },
      { label: 'LAV Málaga-Córdoba', onClick: () => { setLav('LAV Málaga-Córdoba'); setStep('sentido'); } },
    ] : step === 'sentido' ? [
      { label: 'S Córdoba', onClick: () => { setSentido('S Córdoba'); setStep('estacion'); } },
      { label: 'S Málaga',  onClick: () => { setSentido('S Málaga');  setStep('estacion'); } },
    ] : estaciones.map(e => ({ label: e, onClick: () => onDone({ lav, sentido, estacion: e }) }));

  const cells = [...options, ...Array.from({ length: Math.max(0, 8 - options.length) }, () => ({ label: '', onClick: undefined as any }))];

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 100, background: '#06101e', display: 'flex', flexDirection: 'column', fontFamily: 'monospace' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #1c3050', padding: '5px 6px' }}>
        <span style={{ color: '#c8d8e8', fontSize: 11, fontWeight: 'bold' }}>{title}</span>
        <button onClick={handleBack} style={{ background: '#031122', border: '1px solid #3b404e', color: '#fff', width: 22, height: 22, fontSize: 11, fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>✕</button>
      </div>
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gridAutoRows: '1fr', gap: 0 }}>
        {cells.map((btn, i) =>
          btn.label ? (
            <button key={i} onClick={btn.onClick} style={{ background: '#031122', border: '0.5px solid #3b404e', color: '#969696', fontSize: 11, fontWeight: 'bold', cursor: 'pointer', textAlign: 'center', padding: '0 8px' }}>{btn.label}</button>
          ) : (
            <div key={i} style={{ background: '#0a1828', border: '1px solid #0d1f38' }} />
          )
        )}
      </div>
    </div>
  );
};

// ── Lista de mensajes oficial ERA Area C (3 líneas visibles con hora + scroll) ─
const MsgList = ({ messages, offset = 0 }: { messages: { text: string; color: string; time: string }[]; offset?: number }) => {
  const total = messages.length;
  const endIdx = Math.max(0, total - Math.min(offset, Math.max(0, total - 1)));
  const startIdx = Math.max(0, endIdx - 3);
  const visible = messages.slice(startIdx, endIdx).reverse();

  return (
    <div
      aria-live="polite"
      style={{
        height: '100%',
        padding: '4px 8px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-start',
        gap: 2,
        overflow: 'hidden',
      }}
    >
      {visible.map((msg, i) => (
        <div
          key={`${msg.time}-${startIdx + i}`}
          title={`${msg.time} · ${msg.text}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            font: 'bold 11px monospace, Arial, sans-serif',
            lineHeight: '16px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
        >
          <span style={{ color: '#9cb0c4', fontWeight: 'normal', flexShrink: 0 }}>
            {msg.time.slice(0, 5)}
          </span>
          <span
            style={{
              color: msg.color || '#ffffff',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {msg.text}
          </span>
        </div>
      ))}
    </div>
  );
};

// ── Reloj Digital de Cabina aislado a 1 Hz (evita re-renders a 20 Hz por Date) ─
const CabinClock = React.memo(() => {
  const [timeStr, setTimeStr] = useState(() =>
    new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  useEffect(() => {
    const id = setInterval(() => {
      setTimeStr(
        new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return <>{timeStr}</>;
});

// ── Bootloader ────────────────────────────────────────────────────────────────
const BootScreen = ({ onBoot }: { onBoot: () => void }) => {
  const [phase, setPhase]       = useState<'off' | 'booting' | 'done'>('off');
  const [progress, setProgress] = useState(0);

  const handlePower = () => {
    if (phase !== 'off') return;
    soundManager.playClick();
    setPhase('booting');
    const start = Date.now();
    const duration = 1200;
    const id = setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / duration) * 100);
      setProgress(pct);
      if (pct >= 100) { 
        clearInterval(id); 
        setTimeout(() => { 
          soundManager.playInfo();
          setPhase('done'); 
          onBoot(); 
        }, 300); 
      }
    }, 50);
  };

  if (phase === 'done') return null;

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 9999, background: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 32 }}>
      {phase === 'off' && (
        <button onClick={handlePower} style={{ width: 64, height: 64, borderRadius: '50%', background: '#1a1a1a', border: '2px solid #333', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'border-color 0.2s' }}
          onMouseEnter={e => (e.currentTarget.style.borderColor = '#666')}
          onMouseLeave={e => (e.currentTarget.style.borderColor = '#333')}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#555" strokeWidth="2" strokeLinecap="round">
            <path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/>
          </svg>
        </button>
      )}
      {phase === 'booting' && (
        <div style={{ background: '#fff', position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24 }}>
          <img src={renfeAveLogo} alt="Renfe AVE" style={{ width: 280, objectFit: 'contain' }} />
          <div style={{ width: 280, height: 4, background: '#e0e0e0', borderRadius: 2, overflow: 'hidden' }}>
            <div style={{ height: '100%', background: '#7a2d8c', width: `${progress}%`, transition: 'width 0.05s linear', borderRadius: 2 }} />
          </div>
          <div style={{ color: '#888', fontSize: 10, fontFamily: 'monospace', letterSpacing: '0.15em' }}>INICIANDO SISTEMA</div>
          <div style={{ color: '#aaa', fontSize: 9, fontFamily: 'monospace', letterSpacing: '0.10em' }}>Creado por josemah.</div>
        </div>
      )}
    </div>
  );
};

// ── DMIContainer ──────────────────────────────────────────────────────────────
export default function DMIContainer() {
  const [selectedTrain, setSelectedTrain]         = useState<TrainKey | null>(null);
  const userPickedTrainRef                        = useRef(false);
  const { data, isConnected, bridgeReachable, loco, availableTrains, ocrInfo } = useActiveTrainData(selectedTrain);
  const serviceStop = useServiceStop(isConnected ? data.routeContext : undefined);

  const { expanded, toggle } = useCabFullscreen();
  const [showAsfa, setShowAsfa] = useState(false);
  const [showServicePlanner, setShowServicePlanner] = useState(false);
  const [showMobileQr, setShowMobileQr]           = useState(false);
  const [mobileConnected, setMobileConnected]     = useState(false);
  const [mobileCount, setMobileCount]             = useState(0);
  const [mutePcOnMobile, setMutePcOnMobile]       = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('ertms_mute_pc_on_mobile');
      return saved === null ? true : saved !== 'false';
    } catch (_) {
      return true;
    }
  });
  const handleToggleMutePcOnMobile = (next: boolean) => {
    setMutePcOnMobile(next);
    try { localStorage.setItem('ertms_mute_pc_on_mobile', next ? 'true' : 'false'); } catch (_) {}
  };
  const dmiStageRef                               = useRef<HTMLDivElement>(null);
  const [dmiScale, setDmiScale]                   = useState(1);

  useEffect(() => {
    const el = dmiStageRef.current;
    if (!el) return;
    const updateScale = () => {
      const { clientWidth, clientHeight } = el;
      if (clientWidth > 0 && clientHeight > 0) {
        setDmiScale(Math.min(clientWidth / 800, clientHeight / 600));
      }
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [hasBooted, setHasBooted]                 = useState(true);
  const [missionCompleted, setMissionCompleted]   = useState(false);
  const [dmiScreen, setDmiScreen]                 = useState<EraDmiScreen>('driver_id');
  const [intendedLevel, setIntendedLevel]         = useState<'N0' | 'N1' | 'STM'>('N0');
  const [activeLevel, setActiveLevel]             = useState<'N0' | 'N1' | 'STM'>('N0');
  const [missionData, setMissionData]             = useState<MissionData>({
    driverId: '',
    trainNumber: '',
    trainKey: 'S103',
    trainName: 'Renfe S-103 Simple',
    length: 200,
    brakePercentage: 150,
    maxSpeed: 300,
    startLevel: 'N0',
  });
  const [overrideActive, setOverrideActive]       = useState(false);
  const overrideOriginTripRef                     = useRef<number>(0);
  const overrideTimerRef                          = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dayMode, setDayMode]                     = useState(false);
  const [showInfAdic, setShowInfAdic]             = useState(false);
  const [sbiIntervention, setSbiIntervention]     = useState(false);
  const smoothGradientRef                         = useRef<number>(0);
  const [smoothedGradient, setSmoothedGradient]   = useState<number>(0);
  const [manualFs, setManualFs]                   = useState(false);
  const manualSrRef                               = useRef(false);
  const [isStaffResponsible, setIsStaffResponsible] = useState(true);
  const [showTractionView, setShowTractionView]   = useState(false);
  const [showSettings, setShowSettings]           = useState(false);
  const [speedoScalePref, setSpeedoScalePref]     = useState<'auto' | SpeedoScale>(() => {
    try {
      const saved = localStorage.getItem('ertms_speedo_scale');
      if (saved === '140' || saved === '180' || saved === '200' || saved === '250' || saved === '400') {
        return Number(saved) as SpeedoScale;
      }
    } catch (_) {}
    return 'auto';
  });
  const activeSpeedoScale: SpeedoScale = speedoScalePref === 'auto'
    ? getSpeedoScaleForTrain(selectedTrain)
    : speedoScalePref;
  const [zoomIndex, setZoomIndex]                 = useState(2);
  const [otherAckPending, setAckPending]               = useState(false);
  const [pendingLevels, setPendingLevels] = useState<string[]>([]);
  const pendingLevel = pendingLevels[0];
  const somAckPendingRef                          = useRef(false);
  const [msgOffset, setMsgOffset]                 = useState(0);
  const [confirmedEndOfSup, setConfirmedEndOfSup] = useState(false);
  const [showN0Confirm, setShowN0Confirm]         = useState(false);
  const [ebiIntervention, setEbiIntervention]     = useState(false);
  const [ebiAckRequired, setEbiAckRequired]       = useState(false);
  const [overspeedAckRequired, setOverspeedAckRequired] = useState(false);
  const ebiAckPendingRef                          = useRef(false);
  const overspeedAckPendingRef                    = useRef(false);
  const ackPending = otherAckPending || !!pendingLevel || ebiAckRequired || overspeedAckRequired;
  const v2OverspeedStartRef                       = useRef<number | null>(null);
  const [loggedMessages, setLoggedMessages]       = useState<{ text: string; color: string; time: string }[]>([]);
  const [gKeyPressed, setGKeyPressed]             = useState(false);
  const [overlayStep, setOverlayStep]             = useState<null | 'main' | 'tren' | 'ruta'>(null);
  const [rutaInfo, setRutaInfo]                   = useState<RutaInfo | null>(null);
  const [justExitedZn, setJustExitedZn]           = useState(false);
  const exitZnTimerRef                            = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectedPlanningEvent, setSelectedPlanningEvent] = useState<UpcomingEvent | null>(null);
  const [radioPending, setRadioPending]           = useState(false);

  const handleRequestRadioRebase = async () => {
    if (radioPending) return;
    setRadioPending(true);
    soundManager.playClick();
    soundManager.playInfo();
    addMsg('RADIO: SOLICITANDO AUTORIZACIÓN DE REBASE AL CTC...', '#58a6ff');
    const res = await requestRadioPass(false);
    if (res.ok) {
      if (res.outcome === 'granted') {
        addMsg('RADIO: REBASE AUTORIZADO', '#3fb950');
      } else if (res.outcome === 'denied') {
        addMsg('RADIO: REBASE DENEGADO POR CTC', '#f85149');
      } else {
        addMsg(`RADIO: ${res.message || 'SOLICITUD DE REBASE ENVIADA AL CTC'}`, '#dfb100');
      }
    } else {
      addMsg(`RADIO: ${res.message || 'NO SE PUDO CONTACTAR CON RAILWORKS'}`, '#dfb100');
    }
    setTimeout(() => setRadioPending(false), 1200);
  };

  const formatPk = (pk: number) => pk.toFixed(3).replace('.', ',');

  const formatStationName = (label: string) => {
    const clean = label.trim();
    const upper = clean.toUpperCase();
    if (/^(ESTACI[ÓO]N|PAET|PB|PCA|BIFURCACI[ÓO]N)\b/i.test(clean)) {
      return upper.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    return `ESTACION ${upper.normalize('NFD').replace(/[\u0300-\u036f]/g, '')}`;
  };

  const toAsciiUpper = (text: string) =>
    text.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const handlePassedEvent = (e: any) => {
    if (hasBooted) {
      soundManager.playInfo();
    }
    if (selectedPlanningEvent && (selectedPlanningEvent.label === e.label || (!selectedPlanningEvent.isDynamic && !offRoute && Math.abs(selectedPlanningEvent.km - (e.km || 0)) < 0.2))) {
      setSelectedPlanningEvent(null);
    }
    const hasValidPk = typeof e.km === 'number' && (!offRoute || data.routeContext?.pk != null);
    const pkStr = hasValidPk ? formatPk(e.km) : '';
    const pkSuffix = pkStr ? ` PK ${pkStr}` : '';
    const lenM = e.kmCordoba !== undefined ? Math.round(Math.abs(e.kmCordoba - e.km) * 1000) : 0;

    if (e.type === 'pkm') {
      if (pkStr || e.label) addMsg(`PK ${pkStr || e.label}`, '#888');
    } else if (e.type === 'bifurcacion') {
      addMsg(`PASO POR ${toAsciiUpper(e.label)}${pkSuffix}`, '#58a6ff');
    } else if (e.type === 'estacion') {
      addMsg(`PASO POR ${formatStationName(e.label)}${pkSuffix}`, '#58a6ff');
    } else if (e.type === 'zona_neutra') {
      const znShort = toAsciiUpper(
        e.label.replace(/\s*\((Inicio|Fin)\)$/, '').replace(/^Zona Neutra\s+/i, '')
      );
      if (e.label.includes('Fin')) {
        addMsg(`SALIDA ZONA NEUTRA ${znShort} · CERRAR DISYUNTOR`, '#dfb100');
        setJustExitedZn(true);
        if (exitZnTimerRef.current) clearTimeout(exitZnTimerRef.current);
        exitZnTimerRef.current = setTimeout(() => setJustExitedZn(false), 5000);
      } else {
        addMsg(`ENTRADA ZONA NEUTRA ${znShort} · ABRIR DISYUNTOR`, '#dfb100');
      }
    } else if (e.type === 'tunel' || e.type === 'viaducto') {
      // Un único aviso por túnel/viaducto (gestionado en proximidad; sin repetir entrada ni salida)
      if (e.label.includes('Fin')) return;
      const cleanName = toAsciiUpper(e.label.replace(/\s*\((Inicio|Fin)\)$/, ''));
      const key = `infra_once:${e.type}:${cleanName}`;
      if (!announcedApproachRef.current.has(key)) {
        announcedApproachRef.current.add(key);
        addMsg(`${cleanName} PK ${pkStr}${lenM > 0 ? ` L ${lenM}M` : ''}`, '#c8d8e8');
      }
    }
  };

  const handleEventClick = (evt: UpcomingEvent) => {
    setSelectedPlanningEvent(evt);
  };

  const {
    setSpeed,
    upcomingEvents,
    speedRestrictions: routeSpeedRestrictions,
    currentSpeedLimit: routeSpeedLimit,
    currentPk,
    bifCrossed,
    levelTransition,
    routeLevel,
    bifDirection,
    passedEvent,
    activeEvents,
    offRoute,
    tripDistanceM,
  } = useRouteDistance(rutaInfo, {
    lat: data.latitude,
    lon: data.longitude,
    simTime: data.simSeconds,
    speedKmh: data.currentSpeed,
    gradient: data.gradient,
    lzbActive: data.lzbActive,
    lzbTargetSpeed: data.lzbTargetSpeed,
    lzbTargetDist: data.lzbTargetDistance,
    speedLimit: data.speedLimit,
    routeContext: data.routeContext,
    onPassedEvent: handlePassedEvent,
  });

  // Anuncio en Area C al sincronizar ruta/escenario o entrar en modo universal
  const prevOffRouteRef = useRef<boolean>(false);
  const announcedRouteKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isConnected) {
      prevOffRouteRef.current = false;
      announcedRouteKeyRef.current = null;
      return;
    }
    const rc = data.routeContext;
    const routeKey = rc?.routeId ? `${rc.routeId}:${rc.scenarioId ?? ''}` : null;
    if (routeKey && announcedRouteKeyRef.current !== routeKey && rc?.routeName) {
      announcedRouteKeyRef.current = routeKey;
      const scenText = rc.scenarioName ? ` · ${toAsciiUpper(rc.scenarioName)}` : '';
      addMsg(`LINEA ${toAsciiUpper(rc.routeName)}${scenText}`, '#58a6ff');
      if (rc.stops && rc.stops.length > 0) {
        addMsg(`ITINERARIO SINCRONIZADO: ${rc.stops.length} PARADA${rc.stops.length === 1 ? '' : 'S'}`, '#3fb950');
      }
      prevOffRouteRef.current = offRoute;
      return;
    }
    if (offRoute && !prevOffRouteRef.current && !routeKey) {
      addMsg('MODO UNIVERSAL · TELEMETRIA DIRECTA DE RUTA', '#58a6ff');
    }
    prevOffRouteRef.current = offRoute;
  }, [
    offRoute,
    isConnected,
    data.routeContext?.routeId,
    data.routeContext?.scenarioId,
    data.routeContext?.routeName,
    data.routeContext?.scenarioName,
    data.routeContext?.stops?.length,
  ]);

  // Suavizado EMA de pendiente longitudinal (canal 404) para curvas ETCS estables
  useEffect(() => {
    const raw = data.gradient;
    const cleanG = typeof raw === 'number' && Number.isFinite(raw) && Math.abs(raw) >= 1e-4 ? raw : 0;
    const next = smoothGradientRef.current * 0.92 + cleanG * 0.08;
    smoothGradientRef.current = Math.abs(next) < 1e-5 ? 0 : next;
    setSmoothedGradient(prev => (Math.abs(smoothGradientRef.current - prev) >= 0.0005 ? smoothGradientRef.current : prev));
  }, [data.gradient]);

  // Sincronización oficial del Nivel ETCS de la infraestructura (solo dentro de la LAV Córdoba-Málaga confirmada)
  const prevRouteLevelRef = useRef<'N0' | 'N1' | 'STM' | null>(null);
  useEffect(() => {
    if (offRoute || !data.routeContext?.isLavCordobaMalaga || !isConnected || (data.latitude === 0 && data.longitude === 0) || applyingMirrorRef.current) return;
    if (!prevRouteLevelRef.current) {
      prevRouteLevelRef.current = routeLevel;
      setActiveLevel(routeLevel);
      return;
    }
    if (routeLevel !== prevRouteLevelRef.current) {
      const oldLvl = prevRouteLevelRef.current;
      prevRouteLevelRef.current = routeLevel;
      setActiveLevel(routeLevel);
      manualSrRef.current = false;
      setManualFs(false);
      setIsStaffResponsible(routeLevel === 'N1');
      soundManager.playInfo();
      if (routeLevel === 'N1' && oldLvl === 'N0') {
        addMsg('Entrada en nivel 1', '#3fb950');
      } else if (routeLevel === 'N0') {
        addMsg('Entrada en nivel 0', '#dfb100');
      }
    }
  }, [routeLevel, offRoute, isConnected, data.latitude, data.longitude]);

  // ── Detección de pausa del juego (canal 408 = segundos de simulación) ───────
  const [isGamePaused, setIsGamePaused]   = useState(false);
  const lastSimSecondsRef                 = useRef<number | null>(null);
  const pauseTimerRef                     = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const current = data.simSeconds;
    if (lastSimSecondsRef.current !== current) {
      lastSimSecondsRef.current = current;
      setIsGamePaused(false);
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = setTimeout(() => setIsGamePaused(true), 1500);
    }
    return () => { if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current); };
  }, [data.simSeconds]); // eslint-disable-line

  // ── Handlers de Teclado Horizontal y Menús Integrados ERA ───────────────────
  const handleStartMission = () => {
    if (dmiScreen !== 'main_menu' || !missionData.driverId || !missionData.trainNumber || !missionData.validatedTrainData || !missionData.levelConfirmed) return;
    soundManager.playClick();
    soundManager.stopWarning();
    soundManager.playInfo(); // Chime acústico S_info de inicio y reconocimiento
    setMissionCompleted(true);
    setDmiScreen('planning');
    setSelectedTrain(missionData.trainKey);

    setAckPending(true);
    somAckPendingRef.current = true;

    // Si estamos en andenes de Málaga (PK >= 153.5), arranca en Nivel 0 a 30 km/h hasta la señal

    const chosenLevel = missionData.startLevel;
    setIntendedLevel(chosenLevel);
    setActiveLevel(chosenLevel);
    manualSrRef.current = false;
    setManualFs(false);

    if (chosenLevel === 'N0') {
      setIsStaffResponsible(false);
      addMsg('INICIO DE MISIÓN COMPLETADO', '#3fb950');
      addMsg('Salida en Nivel 0 (Vmax 30 km/h) hasta señal de salida.', '#dfb100');
    } else if (chosenLevel === 'N1') {
      setIsStaffResponsible(true);
      addMsg('INICIO DE MISIÓN COMPLETADO', '#3fb950');
      addMsg('Entrada en modo SR', '#dfb100');
    } else {
      setIsStaffResponsible(false);
      addMsg('INICIO DE MISIÓN COMPLETADO', '#3fb950');
      addMsg(`Nivel ${chosenLevel.replace('N', '')} activo.`, '#58a6ff');
    }
    addMsg(`Maquinista: ${missionData.driverId || '48201'} | Tren: ${missionData.trainNumber || '02140'}`, '#58a6ff');
    addMsg(`Composición: ${missionData.trainName} (${missionData.length}m, λ=${missionData.brakePercentage}%)`, '#c9d1d9');
  };

  useEffect(() => {
    if (missionCompleted || userPickedTrainRef.current || applyingMirrorRef.current || !loco) return;
    const key = detectTrainKey(loco);
    const preset = PRESET_TRAINS.find(train => train.key === key);
    const next = preset && { trainKey: preset.key, trainName: preset.name, length: preset.length,
      brakePercentage: preset.brakePercentage, maxSpeed: preset.maxSpeed };
    if (next && next.trainKey !== missionData.trainKey) {
      setMissionData(prev => ({ ...prev, ...next }));
      if (next.trainKey) setSelectedTrain(next.trainKey);
    }
  }, [loco, missionCompleted, missionData.trainKey]);

  const handleUpdateMission = (updated: Partial<MissionData>) => {
    const merged = { ...missionData, ...updated };
    if (updated.trainKey) merged.validatedTrainData = false;
    if (updated.startLevel) merged.levelConfirmed = true;
    setMissionData(merged);
    if (updated.trainKey) {
      userPickedTrainRef.current = true;
      setSelectedTrain(updated.trainKey);
    }
    if (updated.startLevel !== undefined) {
      setActiveLevel(updated.startLevel);
      setIntendedLevel(updated.startLevel);
      manualSrRef.current = false;
      setManualFs(false);
      addMsg(`Nivel cambiado a: ${updated.startLevel}`, '#58a6ff');
    }
    if (updated.driverId) addMsg(`Maquinista: ${updated.driverId}`, '#58a6ff');
    if (updated.trainNumber) addMsg(`Nº de tren: ${updated.trainNumber}`, '#58a6ff');
    if (updated.trainName) addMsg(`Composición: ${updated.trainName}`, '#58a6ff');
  };

  const clearOverrideTimer = () => {
    if (overrideTimerRef.current) {
      clearTimeout(overrideTimerRef.current);
      overrideTimerRef.current = null;
    }
  };

  const expireOverride = (reason: 'distancia' | 'tiempo' | 'manual') => {
    clearOverrideTimer();
    setOverrideActive(false);
    if (reason === 'distancia') {
      soundManager.playInfo();
      addMsg('OVERRIDE FINALIZADO (200 m superados)', '#888');
    } else if (reason === 'tiempo') {
      soundManager.playInfo();
      addMsg('OVERRIDE FINALIZADO (tiempo límite 60s)', '#888');
    } else {
      addMsg('OVERRIDE DESACTIVADO', '#888');
    }
  };

  const handleToggleOverride = () => {
    const next = !overrideActive;
    soundManager.playClick();
    soundManager.playInfo();
    if (next) {
      clearOverrideTimer();
      overrideOriginTripRef.current = tripDistanceM;
      setOverrideActive(true);
      if (ebiIntervention) {
        setEbiIntervention(false);
        setSimulatorEmergencyBrake(false);
      }
      overrideTimerRef.current = setTimeout(() => {
        expireOverride('tiempo');
      }, 60000);
      addMsg('OVERRIDE ACTIVO (Rebase autorizado Vmax 40 km/h · 200 m / 60 s)', '#ea6e00');
    } else {
      expireOverride('manual');
    }
  };

  useEffect(() => {
    if (overrideActive && tripDistanceM - overrideOriginTripRef.current >= 200) {
      expireOverride('distancia');
    }
  }, [overrideActive, tripDistanceM]);

  useEffect(() => () => clearOverrideTimer(), []);


  const isLzbOrEtcs = Boolean(data.fsMode || data.lzbU === 1 || data.lzbState >= 2 || data.lzbActive);

  // En andenes de la LAV en Málaga (PK >= 153.5), el techo de salida es 30 km/h en Nivel 0.
  const isAtMalagaStation = !offRoute && Boolean(data.routeContext?.isLavCordobaMalaga) && currentPk >= 153.5;
  const fsEnabled = activeLevel === 'N1' && !isAtMalagaStation && missionCompleted && manualFs;

  useEffect(() => {
    const supervisedLevel = activeLevel === 'N1';
    if (!missionCompleted || !supervisedLevel || isAtMalagaStation) {
      if (manualSrRef.current) manualSrRef.current = false;
      return;
    }
    if (!manualFs && !ackPending && !manualSrRef.current) {
      setManualFs(true);
      setIsStaffResponsible(false);
    }
  }, [missionCompleted, activeLevel, isAtMalagaStation, manualFs, ackPending]);

  // Detección de límite de vía:
  // - En andenes de Málaga (PK >= 153.5), techo estricto de 30 km/h en Nivel 0.
  // - Una vez en línea (PK < 153.5), se prioriza la velocidad real del simulador (data.speedLimit).
  const playerRoute = data.playerRoute;
  const liveRoute = isConnected && playerRoute?.status === 'live' ? playerRoute : null;
  const lzbAuthoritative = Boolean(isConnected && data.lzbActive && data.lzbVSoll > 0);
  const liveRouteSpeed = liveRoute && liveRoute.speedLimit != null && liveRoute.speedLimit > 0 ? liveRoute.speedLimit : null;
  const rawLineSpeed = lzbAuthoritative
    ? Math.max(liveRouteSpeed ?? 0, data.lzbVSoll)
    : liveRouteSpeed != null
    ? liveRouteSpeed
    : (data.speedLimit > 0)
    ? data.speedLimit
    : (ocrInfo?.speed && ocrInfo.speed > 0)
    ? ocrInfo.speed
    : routeSpeedLimit;

  const baseLineLimit = Math.round(
    isAtMalagaStation
      ? Math.min(30, rawLineSpeed > 0 ? rawLineSpeed : 30)
      : (liveRouteSpeed != null || lzbAuthoritative ? rawLineSpeed : (rawLineSpeed > 0 ? rawLineSpeed : (isStaffResponsible ? 30 : 300)))
  );
  const currentLineLimit = overrideActive ? Math.min(40, baseLineLimit) : baseLineLimit;

  // En LZB o ERTMS, targetSpeed y targetDistance provienen directamente de la telemetría / OCR / señalización
  let resolvedTargetSpeed = fsEnabled ? currentLineLimit : 0;
  let resolvedTargetDist = 0;

  const rawProfile = routeProfile(liveRoute);
  // Si el LZB del tren está activo y autoriza V=max (sin objetivo de reducción propio),
  // filtramos restricciones de desvío/vía secundaria de GetNextSpeedLimit que el LZB ignora en vía directa.
  const profile = lzbAuthoritative
    ? rawProfile.filter(change =>
        change.speed === 0 ||
        (data.lzbTargetDistance > 0 && change.speed >= data.lzbTargetSpeed - 5) ||
        Math.round(change.speed) >= currentLineLimit
      )
    : rawProfile;

  if (lzbAuthoritative && data.lzbTargetDistance > 0 && data.lzbTargetSpeed < currentLineLimit) {
    resolvedTargetSpeed = data.lzbTargetSpeed;
    resolvedTargetDist = data.lzbTargetDistance;
  } else if (liveRoute && !lzbAuthoritative) {
    let lowestPermitted = Infinity;
    for (const target of profile) {
      if (Math.round(target.speed) >= currentLineLimit) continue;
      const permitted = calculatePermittedSpeed(target.distance, target.speed, smoothedGradient, missionData.brakePercentage || 150);
      if (permitted < lowestPermitted) {
        lowestPermitted = permitted;
        resolvedTargetDist = target.distance;
        resolvedTargetSpeed = target.speed;
      }
    }
  } else if (liveRoute && lzbAuthoritative) {
    // Con LZB activo en V=max, solo supervisamos señal de parada real si existiera a > 5 m
    const stopTarget = profile.find(t => t.speed === 0 && t.distance > 5);
    if (stopTarget) {
      resolvedTargetDist = stopTarget.distance;
      resolvedTargetSpeed = 0;
    }
  } else if (activeLevel === 'STM' && data.lzbActive && data.lzbTargetDistance > 0) {
    resolvedTargetSpeed = data.lzbTargetSpeed;
    resolvedTargetDist = data.lzbTargetDistance;
  }

  const servicePermitted = serviceStop?.distanceM != null
    ? calculatePermittedSpeed(serviceStop.distanceM, 0, smoothedGradient, missionData.brakePercentage || 150, 0)
    : Infinity;
  const signalPermitted = resolvedTargetSpeed < currentLineLimit
    ? calculatePermittedSpeed(resolvedTargetDist, resolvedTargetSpeed, smoothedGradient, missionData.brakePercentage || 150)
    : currentLineLimit;
  const serviceIsTarget = fsEnabled && !!serviceStop && servicePermitted < signalPermitted;
  if (serviceIsTarget) {
    resolvedTargetSpeed = 0;
    resolvedTargetDist = serviceStop!.distanceM!;
    profile.push({ speed: 0, distance: resolvedTargetDist });
    profile.sort((a, b) => a.distance - b.distance);
  }

  // Envolver la P-curve de forma estrictamente no creciente mientras siga aplicando al mismo objetivo
  const curveEnvelopeRef = useRef<{
    targetSpeed: number;
    lastDist: number;
    minLimit: number;
  } | null>(null);

  // Cálculo de la Curva Permitida (P-Curve) ERTMS Subset-026
  // El preaviso solo se activa cuando el tren entra en la ventana de aproximación (~12 s antes de frenar), nunca a 8-10 km.
  const rawTargetSupervision = !overrideActive && fsEnabled && resolvedTargetSpeed < currentLineLimit;
  const rawPermitted = rawTargetSupervision
    ? calculatePermittedSpeed(
        resolvedTargetDist,
        resolvedTargetSpeed,
        smoothedGradient,
        missionData.brakePercentage || 150,
        serviceIsTarget ? 0 : undefined
      )
    : currentLineLimit;
  const vRefMs = Math.max(data.currentSpeed, currentLineLimit) / 3.6;
  const vTargetMs = resolvedTargetSpeed / 3.6;
  const brakeDistM = Math.max(0, (vRefMs * vRefMs - vTargetMs * vTargetMs) / (2 * 0.45));
  const previewWindowM = Math.min(currentLineLimit > 200 ? 4500 : 2400, Math.max(700, brakeDistM + vRefMs * 12));
  const hasTargetSupervision = rawTargetSupervision && (
    resolvedTargetDist <= previewWindowM || rawPermitted < currentLineLimit
  );
  const cabTarget = !fsEnabled || overrideActive ? null : hasTargetSupervision
    ? { speed: resolvedTargetSpeed, distance: resolvedTargetDist }
    : profile.find(change => Math.round(change.speed) !== currentLineLimit);
  const calculatedPermitted = hasTargetSupervision ? rawPermitted : currentLineLimit;

  const prevEnvelope = curveEnvelopeRef.current;
  const sameCurveTarget =
    hasTargetSupervision &&
    prevEnvelope !== null &&
    Math.abs(resolvedTargetSpeed - prevEnvelope.targetSpeed) <= 2 &&
    resolvedTargetDist <= prevEnvelope.lastDist + 350;
  const monotonicPermitted = sameCurveTarget
    ? Math.min(prevEnvelope.minLimit, calculatedPermitted)
    : calculatedPermitted;

  useEffect(() => {
    if (!hasTargetSupervision) {
      curveEnvelopeRef.current = null;
      return;
    }
    const prev = curveEnvelopeRef.current;
    const same =
      prev !== null &&
      Math.abs(resolvedTargetSpeed - prev.targetSpeed) <= 2 &&
      resolvedTargetDist <= prev.lastDist + 350;
    curveEnvelopeRef.current = {
      targetSpeed: resolvedTargetSpeed,
      lastDist: resolvedTargetDist,
      minLimit: same ? Math.min(prev.minLimit, calculatedPermitted) : calculatedPermitted,
    };
  }, [hasTargetSupervision, resolvedTargetSpeed, resolvedTargetDist, calculatedPermitted]);

  // La velocidad máxima permitida (P-Curve) desciende de forma suave y monótona por la parábola
  let activeSpeedLimit = currentLineLimit;
  if (hasTargetSupervision) {
    activeSpeedLimit = Math.min(currentLineLimit, monotonicPermitted);
    if (!playerRoute && data.lzbActive && data.lzbVSoll > 0 && data.lzbVSoll < activeSpeedLimit) {
      activeSpeedLimit = data.lzbVSoll;
    }
  }
  if (overrideActive) {
    activeSpeedLimit = Math.min(40, activeSpeedLimit);
  }

  const effectiveData: TrainData = missionCompleted ? {
    ...data,
    signalTrip: overrideActive ? false : data.signalTrip,
    speedLimit: overrideActive
      ? 40
      : (isStaffResponsible && !fsEnabled)
      ? 30
      : (hasTargetSupervision ? Math.round(activeSpeedLimit) : currentLineLimit),
    targetSpeed: overrideActive || !fsEnabled
      ? 0
      : ((isStaffResponsible && !fsEnabled) ? (resolvedTargetSpeed || 30) : resolvedTargetSpeed),
    targetDistance: overrideActive || !fsEnabled ? 0 : resolvedTargetDist,
    speedRestrictions: (overrideActive || !fsEnabled || (isStaffResponsible && !fsEnabled))
      ? []
      : profile,
    brakePercentage: missionData.brakePercentage || 150,
  } : {
    ...data,
    currentSpeed: data.currentSpeed,
    speedLimit: 0,
    targetSpeed: 0,
    targetDistance: 0,
    speedRestrictions: [],
    brakePercentage: 150,
  };

  const endOfSupervisionWarning = Boolean(
    data.lzbActive && (data.endOfSupervisionWarning || data.lzbEnde === 1 || (data.transitionAnnounced && data.transitionType === 'EOA'))
  );

 // --- LÓGICA DE VELOCIDAD OBJETIVO Y CURVA DE FRENADO REAL ---
  const { targetDistance, targetSpeed, speedLimit, currentSpeed } = effectiveData;
  const isTargetActive = hasTargetSupervision;
  const brakingCurveActive = isTargetActive && activeSpeedLimit < currentLineLimit;
  const curvePhase = !isTargetActive ? 'none' : brakingCurveActive ? 'braking' : 'preview';

  let speedProgress = 0;
  let rectColor = '#dfb100'; // Amarillo por defecto

  if (brakingCurveActive) {
    const permittedSpeed = activeSpeedLimit;

    // 1. Calcular el tamaño basado en el PELIGRO REAL
    if (currentSpeed <= targetSpeed) {
      // Si ya vas a la velocidad objetivo o menos, el peligro se ha disipado por completo.
      speedProgress = 0; 
    } else if (permittedSpeed > targetSpeed) {
      // El tamaño depende de cuánto excedas el objetivo en comparación con la curva de frenado
      speedProgress = (currentSpeed - targetSpeed) / (permittedSpeed - targetSpeed);
    } else {
      speedProgress = currentSpeed > targetSpeed ? 1 : 0;
    }
    
    // Asegurarnos de que no baje de 0 ni suba de 1
    speedProgress = Math.max(0, Math.min(1, speedProgress));

    // 2. Calcular el color
    if (currentSpeed > speedLimit + 5) {
      rectColor = '#bf0000'; // Rojo (Exceso grave)
    } else if (currentSpeed > speedLimit) {
      rectColor = '#ea6e00'; // Naranja (Exceso de límite)
    } else if (currentSpeed > permittedSpeed) {
      rectColor = '#ea6e00'; // Naranja (Advertencia de curva de frenado)
    } else {
      rectColor = '#dfb100'; // Amarillo (Dentro de la curva, todo correcto)
    }
  }
  
  // Interpolar tamaño (mínimo 10px, máximo ancho/alto total)
  const dynamicWidth = 10 + (43 * speedProgress);
  const dynamicHeight = 10 + (36 * speedProgress);

  // ── Nivel ETCS ──────────────────────────────────────────────────────────────
  const etcsLevel = (() => {
    if (offRoute) return activeLevel;
    if (!rutaInfo || rutaInfo.lav !== 'LAV Málaga-Córdoba') return null;
    if (!fsEnabled || endOfSupervisionWarning) return 'N0';
    const sMalaga = rutaInfo.sentido === 'S Málaga';
    if (sMalaga) return bifCrossed ? 'N1' : 'STM';
    else         return bifCrossed ? 'STM' : 'N1';
  })();

  const transitionIcon = levelTransition ? (bifDirection === 1 ? 'LE_10' : 'LE_08_10') : null;

  // ── Refs ────────────────────────────────────────────────────────────────────
  const prevFsRef           = useRef(false);
  const prevWarnRef         = useRef(false);
  const ackFromWarnRef      = useRef(false);
  const prevW34             = useRef(false);
  const prevW35             = useRef(false);

  // ── addMsg helper (tope circular 100 entradas) ─────────────────────────────
  const addMsg = (text: string, color: string) => {
    const time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setMsgOffset(0);
    setLoggedMessages(prev => {
      if (prev.length > 0 && prev[prev.length - 1].text === text) return prev;
      return [...prev, { text, color, time }].slice(-100);
    });
  };

  // ── Effects ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (isGamePaused || !missionCompleted) {
      setSpeed(0); 
    } else {
      setSpeed(effectiveData.currentSpeed);
    }
  }, [effectiveData.currentSpeed, isGamePaused, missionCompleted]); // eslint-disable-line

  // Aviso acústico y en DMI de Inicio de Curva de Frenado (Meta de velocidad reducida)
  const displayedTarget = Math.round(targetSpeed);
  useEffect(() => {
    if (curvePhase === 'none') return;
    const message = curvePhase === 'braking' ? 'INICIO CURVA DE FRENADO' : 'PREAVISO CURVA DE FRENADO';
    addMsg(`${message} · META ${displayedTarget} KM/H`, curvePhase === 'braking' ? '#dfb100' : '#ffffff');
    if (curvePhase === 'preview' && hasBooted && missionCompleted) soundManager.playInfo();
  }, [curvePhase, displayedTarget]);

  // Avisos de aproximación a zonas de ruta (Estaciones, Bifurcaciones, Zonas Neutras, Viaductos, Túneles)
  const announcedApproachRef = useRef<Set<string>>(new Set());
  const prevApproachRouteRef = useRef<string | null>(null);
  useEffect(() => {
    announcedApproachRef.current.clear();
  }, [rutaInfo?.lav, rutaInfo?.sentido, rutaInfo?.estacion]);
  useEffect(() => {
    const rc = data.routeContext;
    if (!rc?.routeId) return;
    const key = `${rc.routeId}:${rc.scenarioId ?? ''}`;
    if (prevApproachRouteRef.current && prevApproachRouteRef.current !== key) {
      announcedApproachRef.current.clear();
    }
    prevApproachRouteRef.current = key;
  }, [data.routeContext?.routeId, data.routeContext?.scenarioId]);

  const upcomingNeutralZone = upcomingEvents.find(e => e.type === 'zona_neutra' && e.distanceM <= 1000 && e.distanceM > 0);

  useEffect(() => {
    if (isGamePaused || Math.abs(data.currentSpeed) <= 1.5) return;

    for (const evt of upcomingEvents) {
      if (evt.type === 'zona_neutra' && evt.distanceM <= 1000 && evt.distanceM > 0 && !evt.label.includes('(Fin)')) {
        const distStep = evt.distanceM <= 550 ? 500 : 1000;
        const key = `zn:${evt.km.toFixed(3)}:${distStep}`;
        if (!announcedApproachRef.current.has(key)) {
          announcedApproachRef.current.add(key);
          const znShort = toAsciiUpper(evt.label.replace(/\s*\(Inicio\)$/, '').replace(/^Zona Neutra\s+/i, ''));
          if (distStep === 1000) {
            addMsg(`LLEGADA ZONA NEUTRA ${znShort}`, '#dfb100');
          } else {
            if (hasBooted) soundManager.playInfo();
            addMsg(`PROX. ZONA NEUTRA ${znShort} (${Math.round(evt.distanceM)}M) · ABRIR DISYUNTOR`, '#dfb100');
          }
        }
      } else if ((evt.type === 'estacion' || evt.type === 'bifurcacion') && evt.distanceM <= 2500 && evt.distanceM > 200) {
        const approachId = evt.isDynamic || offRoute
          ? toAsciiUpper(evt.label.trim())
          : evt.km.toFixed(3);
        const key = `dep:${evt.type}:${approachId}`;
        if (!announcedApproachRef.current.has(key)) {
          announcedApproachRef.current.add(key);
          if (evt.type === 'bifurcacion') {
            addMsg(`PROX. ${toAsciiUpper(evt.label)} PK ${formatPk(evt.km)}`, '#58a6ff');
          } else {
            addMsg(`PROX. ${formatStationName(evt.label)}`, '#58a6ff');
          }
        }
      } else if ((evt.type === 'viaducto' || evt.type === 'tunel') && evt.kmCordoba !== undefined && evt.distanceM <= 1200 && evt.distanceM > 120) {
        const key = `infra_once:${evt.type}:${toAsciiUpper(evt.label.replace(/\s*\((Inicio|Fin)\)$/, ''))}`;
        if (!announcedApproachRef.current.has(key)) {
          announcedApproachRef.current.add(key);
          const cleanLabel = toAsciiUpper(evt.label.replace(/\s*\(Inicio\)$/, ''));
          const lenM = Math.round(Math.abs(evt.kmCordoba - evt.km) * 1000);
          const prefix = evt.type === 'viaducto' ? '' : 'PROX. ';
          addMsg(`${prefix}${cleanLabel} PK ${formatPk(evt.km)}${lenM > 0 ? ` L ${lenM}M` : ''}`, '#ffffff');
        }
      }
    }
  }, [upcomingEvents, isGamePaused, data.currentSpeed, hasBooted]);

  const isInsideNeutralZone = activeEvents.some(e => e.type === 'zona_neutra');
  const isInsideTunnel = activeEvents.some(e => e.type === 'tunel') || data.inTunnel;
  const isInsideViaduct = activeEvents.some(e => e.type === 'viaducto');

  useEffect(() => {
    if (!prevW35.current && data.warning35) addMsg('Intervención de frenada de emergencia.', '#bf0000');
    prevW34.current = data.warning34;
    prevW35.current = data.warning35;
  }, [data.warning34, data.warning35]); // eslint-disable-line

  // 1. Detección de avisos de fin de supervisión (EOA / Fin de vía supervisada)
  useEffect(() => {
    const prev = prevWarnRef.current;
    const isEoa = Boolean(activeLevel === 'STM' && data.lzbActive && (endOfSupervisionWarning || data.lzbEnde === 1));
    if (!prev && isEoa) {
      setAckPending(true);
      ackFromWarnRef.current = true;
      soundManager.startWarning();
      addMsg('Aviso: Fin de supervisión continua LZB (Reconocer con ACK)', '#ea6e00');
    }
    if (prev && !isEoa && confirmedEndOfSup) {
      setConfirmedEndOfSup(false);
    }
    prevWarnRef.current = isEoa;
  }, [endOfSupervisionWarning, data.lzbEnde, data.lzbActive, activeLevel, confirmedEndOfSup]);

  // 2. Anuncio de inicio de supervisión continua en DMI
  useEffect(() => {
    const prev = prevFsRef.current;
    if (!prev && fsEnabled) {
      soundManager.playInfo();
      addMsg('Entrada en modo FS', '#dfb100');
    }
    prevFsRef.current = fsEnabled;
  }, [fsEnabled]);

  const announcedLevel = levelTransition?.announced ? levelTransition.toLevel : undefined;
  useEffect(() => {
    if (missionCompleted && announcedLevel) {
      setPendingLevels(levels => [...levels, announcedLevel]);
      soundManager.playInfo();
      addMsg('Anuncio de transición a ' + (announcedLevel === 'STM' ? 'STM' : 'nivel ' + announcedLevel.slice(1)), '#dfb100');
    }
  }, [missionCompleted, announcedLevel]);

  useEffect(() => {
    const handleKeyAck = (e: KeyboardEvent) => {
      if (!e.repeat && (e.key === 'Enter' || e.key === 'a' || e.key === 'A' || e.key === ' ') && ackPending && dmiScreen === 'planning') {
        e.preventDefault();
        handleAck();
      }
    };
    window.addEventListener('keydown', handleKeyAck);
    return () => window.removeEventListener('keydown', handleKeyAck);
  }, [ackPending, dmiScreen, pendingLevel, otherAckPending, activeLevel]);

  useEffect(() => {
    if (!hasBooted) { 
      soundManager.stopWarning();
    }
  }, [hasBooted]);

  // Aviso acústico de inicio y final de curva de frenado (Tono Informativo S_info ERTMS)
  const prevBrakingCurveRef = useRef(false);
  useEffect(() => {
    if (!prevBrakingCurveRef.current && brakingCurveActive && currentSpeed > 10 && hasBooted && missionCompleted) {
      soundManager.playInfo();
    } else if (prevBrakingCurveRef.current && !brakingCurveActive && hasBooted && missionCompleted && isConnected) {
      soundManager.playInfo();
      addMsg(`FIN CURVA DE FRENADO · VMAX ${Math.round(currentLineLimit)} KM/H`, '#3fb950');
    }
    prevBrakingCurveRef.current = brakingCurveActive;
  }, [brakingCurveActive, currentSpeed, hasBooted, missionCompleted, isConnected, currentLineLimit]);

  // Supervisión acústica y de freno de emergencia EBI (según norma ERTMS Subset-026)
  // V1 (Overspeed): +0.5 a V2 -> S1 periódico
  // V2 (Warning) / SBI: requiere reconocimiento ACK; si supera umbral EBI o agota tiempo en V2 -> EBI (requiere ACK para liberar)
  useEffect(() => {
    const effectivePermittedNow = overrideActive ? 40 : (fsEnabled ? activeSpeedLimit : speedLimit);
    if (ebiIntervention && !ebiAckPendingRef.current && (currentSpeed <= 1.0 || (!data.signalTrip && effectivePermittedNow > 0 && currentSpeed <= effectivePermittedNow - 2.0))) {
      setEbiIntervention(false);
      setEbiAckRequired(false);
      v2OverspeedStartRef.current = null;
      setSimulatorEmergencyBrake(false);
      addMsg('Freno de emergencia liberado.', '#3fb950');
    }

    // Si el tren está detenido (<= 3 km/h), no hay límite fijado o no ha arrancado el DMI
    if (currentSpeed <= 3 || speedLimit <= 0 || !hasBooted || !missionCompleted) {
      soundManager.stopOverspeed();
      soundManager.stopWarning();
      v2OverspeedStartRef.current = null;
      return;
    }

    // La velocidad permitida efectiva (Subset-026 ERA): coincide exactamente con la curva mostrada en el velocímetro
    const effectivePermitted = effectivePermittedNow;
    const isHighSpeed = effectivePermitted >= 160;
    const v2Margin = isHighSpeed ? 8.0 : 5.0;
    const v2TimeoutMs = isHighSpeed ? 5500 : 3500;
    // Umbral SBI (pre-intervención) y EBI (emergencia)
    const sbiThreshold = Math.max(effectivePermitted + (isHighSpeed ? 8.0 : 5.0), calculateSBISpeed(effectivePermitted));
    const ebiThreshold = Math.max(effectivePermitted + (isHighSpeed ? 12.0 : 7.0), calculateEBISpeed(effectivePermitted));

    if (data.signalTrip && !overrideActive && currentSpeed > 2.0) {
      if (!ebiIntervention) {
        setEbiIntervention(true);
        setSbiIntervention(false);
        ebiAckPendingRef.current = true;
        setEbiAckRequired(true);
        soundManager.playEmergencyBrake();
        addMsg('INTERVENCIÓN EBI: Rebase de señal sin autorización. Reconocer con ACK.', '#bf0000');
        setSimulatorEmergencyBrake(true);
      }
      return;
    }

    if (currentSpeed > effectivePermitted + v2Margin || currentSpeed >= sbiThreshold) {
      // Overspeed V2 / SBI: alarma continua S2, corte de tracción SBI y solicitud de ACK
      soundManager.stopOverspeed();
      soundManager.startWarning();

      if (!overspeedAckPendingRef.current && !ebiIntervention) {
        overspeedAckPendingRef.current = true;
        setOverspeedAckRequired(true);
        addMsg('SOBREVELOCIDAD: Reduzca velocidad y reconozca con ACK.', '#ea6e00');
      }

      if (currentSpeed >= sbiThreshold && !sbiIntervention && !ebiIntervention) {
        setSbiIntervention(true);
        setSimulatorServiceBrake(true);
        addMsg('PRE-INTERVENCIÓN SBI: Tracción cortada por sobrevelocidad.', '#ea6e00');
      }

      if (v2OverspeedStartRef.current === null) {
        v2OverspeedStartRef.current = Date.now();
      }
      const elapsedInV2 = Date.now() - v2OverspeedStartRef.current;

      if (!ebiIntervention && (currentSpeed >= ebiThreshold || elapsedInV2 >= v2TimeoutMs)) {
        setEbiIntervention(true);
        setSbiIntervention(false);
        ebiAckPendingRef.current = true;
        setEbiAckRequired(true);
        soundManager.playEmergencyBrake();
        addMsg('INTERVENCIÓN EBI: Freno de emergencia activado. Reconocer con ACK.', '#bf0000');
        setSimulatorEmergencyBrake(true);
      }
    } else if (currentSpeed > effectivePermitted + 0.5) {
      // Overspeed V1 (banda de +0.5 a V2): tono S1 espaciado sin duplicar
      v2OverspeedStartRef.current = null;
      soundManager.stopWarning();
      soundManager.startOverspeed();
      if (sbiIntervention && currentSpeed <= effectivePermitted + 2.0) {
        setSbiIntervention(false);
        setSimulatorServiceBrake(false);
      }
    } else {
      v2OverspeedStartRef.current = null;
      soundManager.stopOverspeed();
      soundManager.stopWarning();
      if (sbiIntervention) {
        setSbiIntervention(false);
        setSimulatorServiceBrake(false);
        addMsg('Supervisión SBI liberada.', '#3fb950');
      }
    }
  }, [currentSpeed, speedLimit, activeSpeedLimit, fsEnabled, targetDistance, targetSpeed, isTargetActive, hasBooted, missionCompleted, ebiIntervention, sbiIntervention, overrideActive, data.signalTrip]);

  useEffect(() => {
    if ((currentSpeed <= 3 || speedLimit <= 0 || !hasBooted || !missionCompleted) && sbiIntervention) {
      setSbiIntervention(false);
      setSimulatorServiceBrake(false);
    }
  }, [currentSpeed, speedLimit, hasBooted, missionCompleted, sbiIntervention]);

  // ── Espejo bidireccional PC ⇄ Móvil (/api/stream SSE + /api/dmi-state) ─────
  const mirrorClientIdRef = useRef<string>(
    `dmi-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  );
  const mirrorSeqRef = useRef<number>(0);
  const mirrorSnapshotRef = useRef<string>('');
  const mirrorHydratedRef = useRef<boolean>(false);
  const applyingMirrorRef = useRef<boolean>(false);
  const mirrorApplyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tripDistanceMRef = useRef<number>(0);
  tripDistanceMRef.current = tripDistanceM;
  const overrideActiveRef = useRef<boolean>(false);
  overrideActiveRef.current = overrideActive;

  const normLevel = (lvl: any): 'N0' | 'N1' | 'STM' =>
    lvl === 'N0' ? 'N0' : lvl === 'STM' ? 'STM' : 'N1';

  const buildCanonicalMirrorState = (s: any) => ({
    missionCompleted: Boolean(s?.missionCompleted),
    dmiScreen: (s?.dmiScreen || 'driver_id') as EraDmiScreen,
    missionData: {
      driverId: String(s?.missionData?.driverId ?? ''),
      trainNumber: String(s?.missionData?.trainNumber ?? ''),
      trainKey: (s?.missionData?.trainKey || 'S103') as TrainKey,
      trainName: String(s?.missionData?.trainName ?? 'Renfe S-103 Simple'),
      length: Number(s?.missionData?.length ?? 200),
      brakePercentage: Number(s?.missionData?.brakePercentage ?? 150),
      maxSpeed: Number(s?.missionData?.maxSpeed ?? 300),
      startLevel: normLevel(s?.missionData?.startLevel),
      validatedTrainData: Boolean(s?.missionData?.validatedTrainData),
      levelConfirmed: Boolean(s?.missionData?.levelConfirmed),
    },
    activeLevel: normLevel(s?.activeLevel || 'N0'),
    intendedLevel: normLevel(s?.intendedLevel || 'N0'),
    rutaInfo: s?.rutaInfo ?? null,
    overrideActive: Boolean(s?.overrideActive),
    dayMode: Boolean(s?.dayMode),
    otherAckPending: Boolean(s?.otherAckPending),
    pendingLevels: Array.isArray(s?.pendingLevels) ? s.pendingLevels.map(String) : [],
    manualFs: Boolean(s?.manualFs),
    isStaffResponsible: Boolean(s?.isStaffResponsible),
    showInfAdic: Boolean(s?.showInfAdic),
    selectedTrain: (s?.selectedTrain ?? null) as TrainKey | null,
    confirmedEndOfSup: Boolean(s?.confirmedEndOfSup),
    somAckPending: Boolean(s?.somAckPending),
    ackFromWarn: Boolean(s?.ackFromWarn),
  });

  const mirrorPayloadObj = buildCanonicalMirrorState({
    missionCompleted,
    dmiScreen,
    missionData,
    activeLevel,
    intendedLevel,
    rutaInfo,
    overrideActive,
    dayMode,
    otherAckPending,
    pendingLevels,
    manualFs,
    isStaffResponsible,
    showInfAdic,
    selectedTrain,
    confirmedEndOfSup,
    somAckPending: somAckPendingRef.current,
    ackFromWarn: ackFromWarnRef.current,
  });
  const mirrorPayloadJson = JSON.stringify(mirrorPayloadObj);
  const latestLocalObjRef = useRef(mirrorPayloadObj);
  latestLocalObjRef.current = mirrorPayloadObj;
  const latestLocalJsonRef = useRef<string>(mirrorPayloadJson);
  latestLocalJsonRef.current = mirrorPayloadJson;

  const postMirrorState = async (stateObj: any, stateJson: string, attempt = 0): Promise<void> => {
    try {
      const res = await fetch('/api/dmi-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          sourceId: mirrorClientIdRef.current,
          state: stateObj,
        }),
      });
      if (!res.ok) throw new Error('Mirror POST failed');
      const data: MirrorEnvelope = await res.json();
      mirrorSnapshotRef.current = stateJson;
      if (typeof data?.seq === 'number' && data.seq > mirrorSeqRef.current) {
        mirrorSeqRef.current = data.seq;
      }
      if (typeof data?.mobileConnected === 'boolean') {
        setMobileConnected(data.mobileConnected);
        setMobileCount(Number(data.mobileCount ?? (data.mobileConnected ? 1 : 0)));
      }
    } catch (_) {
      if (attempt < 2 && stateJson === latestLocalJsonRef.current) {
        setTimeout(() => {
          void postMirrorState(stateObj, stateJson, attempt + 1);
        }, attempt === 0 ? 150 : 450);
      }
    }
  };

  const applyRemoteMirrorState = (s: any) => {
    applyingMirrorRef.current = true;
    if (mirrorApplyTimerRef.current) clearTimeout(mirrorApplyTimerRef.current);

    const normalized = buildCanonicalMirrorState(s);
    const normalizedJson = JSON.stringify(normalized);
    mirrorSnapshotRef.current = normalizedJson;
    prevRouteLevelRef.current = normalized.activeLevel;
    if (normalized.missionCompleted || normalized.selectedTrain || normalized.missionData.trainKey !== 'S103') {
      userPickedTrainRef.current = true;
    }

    if (normalized.overrideActive !== overrideActiveRef.current) {
      if (normalized.overrideActive) {
        clearOverrideTimer();
        overrideOriginTripRef.current = tripDistanceMRef.current;
        overrideTimerRef.current = setTimeout(() => expireOverride('tiempo'), 60000);
        setEbiIntervention(false);
        setSimulatorEmergencyBrake(false);
        addMsg('OVERRIDE ACTIVO (Rebase autorizado Vmax 40 km/h · 200 m / 60 s)', '#ea6e00');
      } else {
        clearOverrideTimer();
        addMsg('OVERRIDE DESACTIVADO', '#888');
      }
    }

    if (!normalized.otherAckPending) {
      soundManager.stopWarning();
    }
    somAckPendingRef.current = normalized.somAckPending;
    ackFromWarnRef.current = normalized.ackFromWarn;

    setMissionCompleted(normalized.missionCompleted);
    setDmiScreen(normalized.dmiScreen);
    setMissionData(normalized.missionData);
    setActiveLevel(normalized.activeLevel);
    setIntendedLevel(normalized.intendedLevel);
    setRutaInfo(normalized.rutaInfo);
    setOverrideActive(normalized.overrideActive);
    setDayMode(normalized.dayMode);
    setAckPending(normalized.otherAckPending);
    setPendingLevels(normalized.pendingLevels);
    setManualFs(normalized.manualFs);
    setIsStaffResponsible(normalized.isStaffResponsible);
    setShowInfAdic(normalized.showInfAdic);
    setSelectedTrain(normalized.selectedTrain);
    setConfirmedEndOfSup(normalized.confirmedEndOfSup);

    mirrorApplyTimerRef.current = setTimeout(() => {
      applyingMirrorRef.current = false;
      mirrorApplyTimerRef.current = null;
    }, 60);
  };

  useEffect(() => {
    let cancelled = false;
    const isDesktopApp = Boolean((window as any).electronAPI?.isElectron);

    const handleEnvelope = (payload: MirrorEnvelope) => {
      if (cancelled || !payload) return;
      if (typeof payload.mobileConnected === 'boolean') {
        setMobileConnected(payload.mobileConnected);
        setMobileCount(Number(payload.mobileCount ?? (payload.mobileConnected ? 1 : 0)));
      }
      if (!mirrorHydratedRef.current) {
        mirrorHydratedRef.current = true;
        if (!payload.state || !payload.seq) {
          mirrorSnapshotRef.current = latestLocalJsonRef.current;
          // Desktop seeds initial server snapshot when a mobile device joins a fresh server
          if (isDesktopApp) {
            void postMirrorState(latestLocalObjRef.current, latestLocalJsonRef.current);
          }
          return;
        }
      }
      if (typeof payload.seq === 'number' && payload.seq > mirrorSeqRef.current) {
        mirrorSeqRef.current = payload.seq;
        if (payload.sourceId !== mirrorClientIdRef.current && payload.state) {
          applyRemoteMirrorState(payload.state);
        }
      } else if (isDesktopApp && (!payload.state || payload.seq === 0) && payload.mobileConnected) {
        void postMirrorState(latestLocalObjRef.current, latestLocalJsonRef.current);
      }
    };

    const pollMirror = async () => {
      try {
        const res = await fetch(`/api/dmi-state?client=${isDesktopApp ? 'desktop' : 'mobile'}`, { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const payload: MirrorEnvelope = await res.json();
        handleEnvelope(payload);
      } catch (_) {
        if (!mirrorHydratedRef.current) {
          mirrorHydratedRef.current = true;
          mirrorSnapshotRef.current = latestLocalJsonRef.current;
        }
      }
    };

    const unsubscribe = telemetryStream.canUseSse()
      ? telemetryStream.subscribeMirror(handleEnvelope)
      : null;

    void pollMirror();
    const id = setInterval(() => {
      if (!telemetryStream.canUseSse() || !mirrorHydratedRef.current) {
        void pollMirror();
      }
    }, telemetryStream.canUseSse() ? 2000 : 350);

    return () => {
      cancelled = true;
      unsubscribe?.();
      clearInterval(id);
      if (mirrorApplyTimerRef.current) clearTimeout(mirrorApplyTimerRef.current);
    };
  }, []); // eslint-disable-line

  useEffect(() => {
    if (!mirrorHydratedRef.current || applyingMirrorRef.current) return;
    if (mirrorPayloadJson === mirrorSnapshotRef.current) return;
    mirrorSnapshotRef.current = mirrorPayloadJson;
    void postMirrorState(mirrorPayloadObj, mirrorPayloadJson);
  }, [mirrorPayloadJson]); // eslint-disable-line

  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'g') setGKeyPressed(v => !v); };
    window.addEventListener('keydown', down);
    return () => {
      window.removeEventListener('keydown', down);
      soundManager.stopOverspeed();
      soundManager.stopWarning();
    };
  }, []);

  const handleAck = () => {
    soundManager.playClick();
    if (ebiAckPendingRef.current || ebiIntervention) {
      ebiAckPendingRef.current = false;
      setEbiAckRequired(false);
      overspeedAckPendingRef.current = false;
      setOverspeedAckRequired(false);
      soundManager.stopWarning();
      const effectivePermitted = overrideActive ? 40 : (fsEnabled ? activeSpeedLimit : speedLimit);
      if (currentSpeed <= 1.0 || (!data.signalTrip && effectivePermitted > 0 && currentSpeed <= effectivePermitted - 2.0)) {
        setEbiIntervention(false);
        v2OverspeedStartRef.current = null;
        setSimulatorEmergencyBrake(false);
        addMsg('Freno de emergencia reconocido y liberado.', '#3fb950');
      } else {
        addMsg('EBI reconocido. Detenga el tren para liberar el freno.', '#dfb100');
      }
      return;
    }
    if (overspeedAckPendingRef.current) {
      overspeedAckPendingRef.current = false;
      setOverspeedAckRequired(false);
      soundManager.stopWarning();
      addMsg('Sobrevelocidad reconocida.', '#dfb100');
      return;
    }
    if (pendingLevel) {
      setPendingLevels(levels => levels.slice(1));
      addMsg('Transición a ' + (pendingLevel === 'STM' ? 'STM' : 'nivel ' + pendingLevel.slice(1)) + ' reconocida', '#dfb100');
      return;
    }
    if (somAckPendingRef.current) {
      setAckPending(ackFromWarnRef.current);
      somAckPendingRef.current = false;
      addMsg('Nivel ' + activeLevel.replace('N', '') + ' reconocido', '#dfb100');
      return;
    }

    setAckPending(false);
    if (ackFromWarnRef.current) {
      soundManager.stopWarning();
      setConfirmedEndOfSup(true);
      ackFromWarnRef.current = false;
      addMsg('Aviso de supervisión reconocido.', '#888');
    } else {
      setShowN0Confirm(true);
      setTimeout(() => setShowN0Confirm(false), 2500);
    }
  };

  const showMiddleLE06Passive  = confirmedEndOfSup && !ackPending;
  const showMiddleConfirmBrief = showN0Confirm && !ackPending && !confirmedEndOfSup;

  const trainLabel = selectedTrain ?? '—';
  const trainColor = selectedTrain === 'S103' ? '#969696' : selectedTrain === 'BR407' ? '#969696' : selectedTrain === 'TGV' ? '#969696' : '#969696';

  const currentLevel = activeLevel;

  const levelIcon = (currentLevel === 'N1')
    ? MODE_ICONS['LE_03']
    : currentLevel === 'STM'
    ? MODE_ICONS['LE_02_10']
    : currentLevel === 'N0'
    ? MODE_ICONS['LE_01']
    : MODE_ICONS['LE_03'];

  const currentModeIcon = overrideActive
    ? MODE_ICONS['MO_12'] // Override
    : fsEnabled
    ? MODE_ICONS['MO_03'] // Full Supervision (FS)
    : isStaffResponsible
    ? MODE_ICONS['MO_05'] // Staff Responsible (SR)
    : currentLevel === 'N0'
    ? MODE_ICONS['MO_19'] // Unfitted (UN)
    : currentLevel === 'STM'
    ? MODE_ICONS['MO_16'] // National System / STM (LZB)
    : MODE_ICONS['MO_05'];

  return (
    <div className="cab-viewport w-full bg-[#031122] flex flex-col overflow-hidden">
      <OverlayHeader
        onOpenServicePlanner={() => setShowServicePlanner(true)}
        onOpenAsfa={() => setShowAsfa(true)}
        isFullscreen={expanded}
        onToggleFullscreen={toggle}
        isConnected={isConnected}
        bridgeReachable={bridgeReachable}
        playerRoute={playerRoute}
        routeContext={data.routeContext}
        mobileConnected={mobileConnected}
        mutePcOnMobile={mutePcOnMobile}
        onToggleMutePcOnMobile={handleToggleMutePcOnMobile}
        onOpenMobileQr={() => setShowMobileQr(true)}
      />
      {showAsfa && <AsfaPanel onClose={() => setShowAsfa(false)} connected={isConnected}
        speed={data.currentSpeed} asfa={data.asfa} beacon={liveRoute?.baliza} />}
      {showServicePlanner && <ServicePlanner context={data.routeContext} onClose={() => setShowServicePlanner(false)} />}
      {serviceStop && <div role="status" style={{ background: '#071c35', color: '#dfb100', padding: '4px 10px', fontSize: 12 }}>
        Aproximación estimada · {serviceStop.name} · {Math.round(serviceStop.distanceM!)} m · V meta 0 km/h
      </div>}
      <MobileQrModal
        isOpen={showMobileQr}
        onClose={() => setShowMobileQr(false)}
        mobileConnected={mobileConnected}
        mobileCount={mobileCount}
        mutePcOnMobile={mutePcOnMobile}
        onToggleMutePcOnMobile={handleToggleMutePcOnMobile}
      />

      <div ref={dmiStageRef} className="flex-1 flex items-center justify-center overflow-hidden">
        <div style={{ width: 800 * dmiScale, height: 600 * dmiScale, position: 'relative', flexShrink: 0 }}>
          <div
            className="relative bg-[#031122] border border-[#2e3440] flex overflow-hidden transition-[filter] duration-200"
            style={{
              width: 800,
              height: 600,
              transform: `scale(${dmiScale})`,
              transformOrigin: 'top left',
              filter: dayMode ? 'brightness(1.26) contrast(1.08) saturate(1.05)' : 'none',
            }}
          >
          <BootScreen onBoot={() => { setHasBooted(true); }} />

          {/* ================================================================= */}
          {/* MODO 1: INICIO DE MISIÓN (SoM) - IMÁGENES 1 A 7                   */}
          {/* ================================================================= */}
          {dmiScreen !== 'planning' ? (
            <div className="flex-1 flex w-full h-full overflow-hidden">
              {/* Columna Izquierda: Velocímetro, Area B (B1 Level, B7 Standby ⏻) y Area C */}
              <div className="w-[440px] h-full flex flex-col border-r border-[#2e3440] bg-[#031122] select-none">
                {/* Area A: Dial */}
                <div className="flex-1 flex items-center justify-center relative">
                  <Speedometer phase={curvePhase} permitted={activeSpeedLimit} data={effectiveData} size={370} fsEnabled={missionCompleted ? fsEnabled : false} maxSpeed={activeSpeedoScale} />
                </div>

                {/* Area B: Casillas B1 a B7 */}
                <div style={{ height: 48, display: 'flex', borderTop: '1px solid #2e3440', borderBottom: '1px solid #2e3440', background: '#031122' }}>
                  {/* B1: Nivel (0, 1, 2) */}
                  <div style={{ width: 52, height: '100%', borderRight: '1px solid #2e3440', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <img src={levelIcon} alt="" style={{ height: 22, imageRendering: 'pixelated' }} />
                  </div>
                  {/* B2 - B6: Ranuras vacías */}
                  {[2, 3, 4, 5, 6].map(i => (
                    <div key={i} style={{ flex: 1, height: '100%', borderRight: '1px solid #2e3440', background: '#031122' }} />
                  ))}
                  {/* B7: Símbolo Standby (Power ⏻) idéntico a las fotos de cabina */}
                  <div style={{ width: 48, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#031122' }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18.36 6.64a9 9 0 1 1-12.73 0"/>
                      <line x1="12" y1="2" x2="12" y2="12"/>
                    </svg>
                  </div>
                </div>

                {/* Area C: Ranuras inferiores y flechas ▲/▼ a la derecha */}
                <div style={{ height: 64, display: 'flex', background: '#031122' }}>
                  <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', borderRight: '1px solid #2e3440' }}>
                    {[0, 1, 2, 3, 4].map(i => (
                      <div key={i} style={{ borderRight: i < 4 ? '1px solid #2e3440' : undefined, background: '#031122' }} />
                    ))}
                  </div>
                  <div style={{ width: 48, display: 'flex', flexDirection: 'column', background: '#04172e' }}>
                    <button
                      onClick={() => { soundManager.playClick(); setZoomIndex(i => Math.max(0, i - 1)); }}
                      style={{ flex: 1, background: 'transparent', border: 'none', borderBottom: '1px solid #2e3440', color: '#8899aa', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      ▲
                    </button>
                    <button
                      onClick={() => { soundManager.playClick(); setZoomIndex(i => Math.min(3, i + 1)); }}
                      style={{ flex: 1, background: 'transparent', border: 'none', color: '#8899aa', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      ▼
                    </button>
                  </div>
                </div>
              </div>

              {/* Columna Derecha: Menús SoM (EraAreaDContent ocupando el 100% del espacio) */}
              <div className="flex-1 h-full bg-[#031122] flex flex-col overflow-hidden">
                <EraAreaDContent
                  screen={dmiScreen}
                  missionData={missionData}
                  overrideActive={overrideActive}
                  detectedLzb={isLzbOrEtcs}
                  missionCompleted={missionCompleted}
                  onSelectScreen={screen => { if (screen !== 'planning' || missionCompleted) setDmiScreen(screen); }}
                  onUpdateMission={handleUpdateMission}
                  onStartMission={handleStartMission}
                  onToggleOverride={handleToggleOverride}
                  onRequestRadioRebase={handleRequestRadioRebase}
                  onOpenSettings={() => setShowSettings(v => !v)}
                  onScrollUp={() => setZoomIndex(i => Math.max(0, i - 1))}
                  onScrollDown={() => setZoomIndex(i => Math.min(3, i + 1))}
                />
              </div>
            </div>
          ) : (
            /* =============================================================== */
            /* MODO 2: CONDUCCIÓN ACTIVA (DRIVING SCREEN) - EXACTO A IMAGEN 2  */
            /* =============================================================== */
            <div className="flex-1 flex flex-col w-full h-full overflow-hidden select-none bg-[#031122]">
              {/* FILA SUPERIOR: Area A/B a la izquierda, Area D al centro, Area F a la derecha */}
              <div className="flex-1 flex overflow-hidden">
                {/* ── COLUMNA IZQUIERDA (440px): Area A (Velocímetro) + Area B ── */}
                <div className="w-[440px] h-full flex flex-col border-r border-[#2e3440] bg-[#031122]">
                  {/* Area A: Velocímetro */}
                  <div className="flex-1 relative flex items-center justify-center">
                    <Speedometer phase={curvePhase} permitted={activeSpeedLimit} data={effectiveData} size={370} fsEnabled={fsEnabled} maxSpeed={activeSpeedoScale} />
                    {cabTarget && <div className="dmi-target" aria-label="Velocidad permitida, distancia y velocidad meta">
                      <span title="Velocidad permitida ahora (km/h)">{Math.round(activeSpeedLimit)}</span>
                      <span title="Distancia a la meta">{Math.round(cabTarget.distance)} m<b aria-hidden="true">→</b></span>
                      <span title="Velocidad meta (km/h)">{Math.round(cabTarget.speed)}</span>
                    </div>}
                  </div>

                  {/* Area B (Casillas B1 a B7) - Exacto a Imagen 2 */}
                  <div style={{ height: 48, display: 'flex', borderTop: '1px solid #2e3440', background: '#031122' }}>
                    {/* B1: Nivel activo con subrayado (52px) */}
                    <div 
                      onClick={() => {
                        soundManager.playClick();
                        if (activeLevel !== 'N1') {
                          setActiveLevel('N1');
                          addMsg('Nivel de supervisión establecido en Nivel 1 (ETCS).', '#73c5fa');
                        } else {
                          addMsg('Nivel 1 activo (único nivel ETCS disponible).', '#73c5fa');
                        }
                      }}
                      style={{ 
                        width: 52, 
                        height: '100%', 
                        borderRight: '1px solid #2e3440', 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'center',
                        cursor: 'pointer' 
                      }}
                      title="Nivel ETCS activo (clic para pasar a Nivel 1)"
                    >
                      <img src={levelIcon} alt="" style={{ height: 22, imageRendering: 'pixelated' }} />
                    </div>

                    {/* B2: Anuncio de transición o Diamante Ack parpadeante (72px) */}
                    <div
                      title={pendingLevel ? 'Reconocer transición a ' + pendingLevel : 'Reconocimiento'}
                      onClick={ackPending ? handleAck : undefined}
                      style={{
                        width: 72,
                        height: '100%',
                        borderRight: '1px solid #2e3440',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: ackPending ? 'pointer' : 'default',
                        background: '#031122',
                      }}
                    >
                      {ackPending ? (
                        pendingLevel ? <strong style={{ color: '#dfb100', fontSize: 13 }}>ACK {pendingLevel}</strong> :
                        <div style={{ width: 22, height: 22, border: '2.5px solid #dfb100', transform: 'rotate(45deg)' }} />
                      ) : levelTransition ? (
                        <img
                          src={
                            levelTransition.toLevel === 'N1' ? MODE_ICONS['LE_11'] :
                            levelTransition.toLevel === 'N0' ? MODE_ICONS['LE_06'] :
                            MODE_ICONS['LE_08']
                          }
                          alt=""
                          style={{ height: 20, imageRendering: 'pixelated' }}
                        />
                      ) : null}
                    </div>

                    {/* B3: ATF / Control de Crucero (solo visible si el tren reporta VSoll / ATF real) */}
                    <div style={{
                      width: 80,
                      height: '100%',
                      borderRight: '1px solid #2e3440',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: '#031122',
                    }}>
                      {(effectiveData.atfSpeed ?? 0) > 0 ? (
                        <>
                          <span style={{ fontSize: 10, color: '#8899aa', fontWeight: 'bold', lineHeight: 1.1 }}>ATF</span>
                          <span style={{ fontSize: 11, color: '#ffffff', fontFamily: 'monospace', lineHeight: 1.1 }}>
                            {`${Math.round(effectiveData.atfSpeed!)} km/h`}
                          </span>
                        </>
                      ) : null}
                    </div>

                    {/* B4: Track Condition (Zona Neutra / Disyuntor) */}
                    <div style={{
                      flex: 1,
                      height: '100%',
                      borderRight: '1px solid #2e3440',
                      background: isInsideNeutralZone ? '#2a1a00' : '#031122',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      {isInsideNeutralZone ? (
                        <img src={MODE_ICONS['TC_02']} alt="disyuntor abierto" style={{ height: 26, imageRendering: 'pixelated' }} />
                      ) : upcomingNeutralZone ? (
                        <img src={MODE_ICONS['PL_05']} alt="aviso zona neutra" style={{ height: 26, imageRendering: 'pixelated' }} />
                      ) : justExitedZn ? (
                        <img src={MODE_ICONS['PL_07']} alt="cerrar disyuntor" style={{ height: 26, imageRendering: 'pixelated' }} />
                      ) : null}
                    </div>

                    {/* B5: Track Condition (Túnel) */}
                    <div style={{
                      flex: 1,
                      height: '100%',
                      borderRight: '1px solid #2e3440',
                      background: isInsideTunnel ? '#081c30' : '#031122',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      {isInsideTunnel ? (
                        <img src={MODE_ICONS['TC_19']} alt="tunel" style={{ height: 26, imageRendering: 'pixelated' }} />
                      ) : null}
                    </div>

                    {/* B6: Celda auxiliar oscura */}
                    <div style={{ flex: 1, height: '100%', borderRight: '1px solid #2e3440', background: '#031122' }} />

                    {/* B7: Modo de conducción (52px) */}
                    <div
                      onClick={() => {
                        if (ackPending) {
                          handleAck();
                          return;
                        }
                        soundManager.playClick();
                        if (!missionCompleted || isAtMalagaStation || activeLevel !== 'N1') return;
                        const nextFs = !fsEnabled;
                        manualSrRef.current = !nextFs;
                        setManualFs(nextFs);
                        setIsStaffResponsible(!nextFs);
                        if (!nextFs) addMsg('Entrada en modo SR', '#dfb100');
                      }}
                      style={{
                        width: 52,
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: '#031122',
                        cursor: 'pointer',
                        boxSizing: 'border-box',
                        border: ackPending ? '2px solid #dfb100' : 'none',
                      }}
                      title="Simulación: alternar entre SR y FS"
                    >
                      <img src={currentModeIcon} alt="" style={{ height: 28, imageRendering: 'pixelated' }} />
                    </div>
                  </div>
                </div>

                {/* ── COLUMNA CENTRAL (Area D): Planning Area (N1/N2/N3) + 4 Iconos de vía ── */}
                <div className="flex-1 h-full bg-[#031122] flex flex-col relative overflow-hidden">
                  {showInfAdic && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: '6px 6px auto 6px',
                        zIndex: 30,
                        background: 'rgba(4, 18, 36, 0.96)',
                        border: '1px solid #3b82f6',
                        borderRadius: 4,
                        padding: '8px 10px',
                        color: '#e6edf3',
                        fontFamily: 'monospace',
                        fontSize: 11,
                        boxShadow: '0 8px 24px rgba(0,0,0,0.75)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #1e3a5f', paddingBottom: 4, marginBottom: 6 }}>
                        <span style={{ color: '#73c5fa', fontWeight: 'bold' }}>INF ADIC · TELEMETRÍA</span>
                        <button
                          onClick={() => { soundManager.playClick(); setShowInfAdic(false); }}
                          style={{ background: '#0e2c54', border: '1px solid #3b82f6', color: '#fff', fontSize: 10, padding: '1px 6px', cursor: 'pointer' }}
                        >
                          X
                        </button>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 10px', lineHeight: 1.35 }}>
                        <div>Modo: <span style={{ color: '#dfb100' }}>{overrideActive ? 'OV (Rebase)' : fsEnabled ? 'FS' : isStaffResponsible ? 'SR' : currentLevel === 'STM' ? 'STM' : 'UN'}</span></div>
                        <div>Nivel: <span style={{ color: '#58a6ff' }}>{currentLevel}</span></div>
                        <div>Ruta: {data.routeContext?.routeChoices?.length ? (
                          <select aria-label="Ruta del escenario" value={data.routeContext.routeId ?? ''} style={{ maxWidth: '100%', background: '#222', color: '#fff' }}
                            onChange={async event => { if (!await selectSimulatorRoute(event.target.value)) addMsg('Error al seleccionar la ruta', '#ff6961'); }}>
                            <option disabled value="">Selecciona la ruta</option>
                            {data.routeContext.routeChoices.map(route => <option key={route.id} value={route.id}>{route.name}</option>)}
                          </select>
                        ) : (data.routeContext?.routeName ?? 'Universal')}</div>
                        <div>{(offRoute && data.routeContext?.pk == null) ? 'Dist:' : 'PK:'} <span style={{ color: '#fff' }}>{(offRoute && data.routeContext?.pk == null) ? `${tripDistanceM} m` : `${formatPk(currentPk)}`}</span></div>
                        <div>Gradiente: <span style={{ color: '#fff' }}>{`${(smoothedGradient * 1000).toFixed(1)} ‰`}</span></div>
                        <div>Tema: <span style={{ color: '#fff' }}>{dayMode ? 'DÍA' : 'NOCHE'}</span></div>
                        <div>SBI / EBI: <span style={{ color: ebiIntervention ? '#f85149' : sbiIntervention ? '#ea6e00' : '#3fb950' }}>{ebiIntervention ? 'EBI ACT' : sbiIntervention ? 'SBI ACT' : 'OK'}</span></div>
                        <div>Freno λ: <span style={{ color: '#fff' }}>{missionData.brakePercentage}%</span></div>
                      </div>
                      {data.routeContext?.scenarioName && (
                        <div style={{ marginTop: 6, paddingTop: 5, borderTop: '1px solid #1e3a5f', color: '#c8daf0', fontSize: 10 }}>
                          Escenario: <span style={{ color: '#fff' }}>{data.routeContext.scenarioName}</span>
                          {data.routeContext.stops && data.routeContext.stops.length > 0 && (
                            <span style={{ color: '#f0c040' }}>{` · ${data.routeContext.stops.length} paradas`}</span>
                          )}
                        </div>
                      )}
                      {liveRoute && (
                        <div style={{ marginTop: 6, paddingTop: 5, borderTop: '1px solid #1e3a5f', color: '#9cb0c4', fontSize: 10 }}>
                          Vía directa: Vmax {liveRouteSpeed ?? '—'} km/h · Señal {liveRoute.signal.state}{liveRoute.signal.distance != null ? ` (${Math.round(liveRoute.signal.distance)} m)` : ''}
                        </div>
                      )}
                    </div>
                  )}
                  {/* Planning Area: muestra la lectura gráfica de la vía (perfiles, señales y estaciones) en N1 (FS/SR) y STM */}
                  {(fsEnabled || activeLevel === 'N1' || activeLevel === 'STM') ? (
                    <div style={{ flex: 1, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                      {liveRoute ? (
                      <PlanningArea
                        data={{
                          ...effectiveData,
                          speedLimit: liveRouteSpeed ?? effectiveData.speedLimit,
                          speedRestrictions: profile,
                        }}
                        width={270}
                        height={360}
                        fsEnabled={true}
                        showTractionView={showTractionView}
                        upcomingEvents={upcomingEvents}
                        zoomIndex={zoomIndex}
                        onZoomChange={setZoomIndex}
                        onEventClick={handleEventClick}
                        maxSpeed={activeSpeedoScale}
                      />
                      ) : <div className="dmi-route-status">{playerRoute?.status === 'stale' ? 'Datos de vía caducados' : 'Esperando datos de vía'}</div>}

                      {/* ── Subpanel de Información de Evento / PAET (Estilo RailBridge / DMI) ── */}
                      {(() => {
                        const displayEvt = selectedPlanningEvent ?? (upcomingEvents.length > 0 ? upcomingEvents[0] : null);
                        const distText = displayEvt
                          ? (displayEvt.distanceM >= 1000
                              ? `${(displayEvt.distanceM / 1000).toFixed(1)} km`
                              : `${Math.round(displayEvt.distanceM)} m`)
                          : '';
                        const typeText = displayEvt
                          ? (displayEvt.type === 'estacion'
                              ? (displayEvt.isStop ? 'PARADA PROGRAMADA' : 'ESTACIÓN')
                              : displayEvt.type === 'bifurcacion'
                              ? 'BIFURCACIÓN'
                              : displayEvt.type === 'zona_neutra'
                              ? 'ZONA NEUTRA'
                              : displayEvt.type === 'tunel'
                              ? 'TÚNEL'
                              : displayEvt.type === 'viaducto'
                              ? 'VIADUCTO'
                              : 'VÍA DIRECTA / PAET')
                          : '';
                        const showEvtPk = displayEvt && !displayEvt.isDynamic && !offRoute && displayEvt.km != null;

                        return (
                          <div style={{
                            width: '100%',
                            height: 52,
                            background: '#04172e',
                            borderTop: '1px solid #1c3050',
                            borderBottom: '1px solid #1c3050',
                            display: 'flex',
                            alignItems: 'center',
                            padding: '4px 10px',
                            boxSizing: 'border-box',
                            gap: 8,
                            userSelect: 'none',
                          }}>
                            {/* Icono del evento */}
                            {displayEvt?.icon && MODE_ICONS[displayEvt.icon] ? (
                              <img
                                src={MODE_ICONS[displayEvt.icon]}
                                alt=""
                                style={{ width: 22, height: 22, imageRendering: 'pixelated', flexShrink: 0 }}
                              />
                            ) : (
                              <div style={{ width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                <div style={{ width: 10, height: 10, border: '1.5px solid #73c5fa', transform: 'rotate(45deg)' }} />
                              </div>
                            )}

                            {/* Contenido textual */}
                            <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                              <div style={{
                                color: '#ffffff',
                                fontSize: 12,
                                fontWeight: 'bold',
                                fontFamily: 'Inter, monospace, sans-serif',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                lineHeight: 1.2,
                              }}>
                                {displayEvt ? displayEvt.label : (data.routeContext?.routeName ?? 'Supervisión de vía')}
                              </div>
                              <div style={{
                                color: displayEvt?.type === 'zona_neutra' ? '#e5a00d' : displayEvt?.isStop ? '#f0c040' : '#73c5fa',
                                fontSize: 10,
                                fontFamily: 'monospace',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                lineHeight: 1.2,
                                marginTop: 2,
                              }}>
                                {displayEvt
                                  ? `${distText}${showEvtPk ? ` · PK ${displayEvt.km.toFixed(1)}` : ''} · ${typeText}`
                                  : (data.routeContext?.scenarioName || 'Lectura directa de vía')}
                              </div>
                            </div>

                            {/* Botón de deselección para volver al evento automático */}
                            {selectedPlanningEvent && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedPlanningEvent(null);
                                }}
                                title="Volver a seguimiento automático"
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: '#6e8294',
                                  fontSize: 12,
                                  cursor: 'pointer',
                                  padding: '2px 4px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  ) : (
                    <div style={{ flex: 1, background: '#031122', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', position: 'relative', overflow: 'hidden' }}>
                      {missionCompleted ? (
                        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                          <AsfaPanel
                            embedded
                            connected={isConnected}
                            speed={data.currentSpeed}
                            asfa={data.asfa}
                            beacon={liveRoute?.baliza}
                            onClose={() => {}}
                          />
                        </div>
                      ) : null}
                      {missionCompleted && (upcomingEvents.length > 0 || data.routeContext?.routeName) && (() => {
                        const nextEvt = upcomingEvents.length > 0 ? upcomingEvents[0] : null;
                        return (
                          <div style={{
                            width: '100%',
                            height: 52,
                            background: '#04172e',
                            borderTop: '1px solid #1c3050',
                            borderBottom: '1px solid #1c3050',
                            display: 'flex',
                            alignItems: 'center',
                            padding: '4px 10px',
                            boxSizing: 'border-box',
                            gap: 8,
                            userSelect: 'none',
                          }}>
                            {nextEvt?.icon && MODE_ICONS[nextEvt.icon] ? (
                              <img src={MODE_ICONS[nextEvt.icon]} alt="" style={{ width: 20, height: 20, imageRendering: 'pixelated', flexShrink: 0 }} />
                            ) : null}
                            <div style={{ flex: 1, overflow: 'hidden' }}>
                              <div style={{ color: '#ffffff', fontSize: 12, fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {nextEvt ? nextEvt.label : (data.routeContext?.routeName ?? 'Nivel 0 ASFA')}
                              </div>
                              <div style={{ color: nextEvt?.isStop ? '#f0c040' : '#73c5fa', fontSize: 10, fontFamily: 'monospace', marginTop: 2 }}>
                                {nextEvt
                                  ? `${nextEvt.distanceM >= 1000 ? `${(nextEvt.distanceM / 1000).toFixed(1)} km` : `${Math.round(nextEvt.distanceM)} m`} · ${nextEvt.isStop ? 'PARADA PROGRAMADA' : 'PRÓXIMA ESTACIÓN'}`
                                  : `${data.routeContext?.scenarioName || 'Conducción ASFA'}`}
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* 4 Iconos de vía en la fila inferior de Area D (48px de alto) */}
                  <div style={{ height: 48, display: 'flex', borderTop: '1px solid #2e3440' }}>
                    {/* Icono 1: Puertas */}
                    <div style={{ flex: 1, height: 48, borderRight: '1px solid #2e3440', background: '#031122', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <img src={(data.door59 === 1 || data.door60 === 1) ? MODE_ICONS['DOOR_02'] : MODE_ICONS['DOOR_01']} alt="doors" style={{ height: 32, imageRendering: 'pixelated' }} />
                    </div>
                    {/* Icono 2: Pantógrafo / Disyuntor (Zona Neutra / Tracción) */}
                    <div style={{
                      flex: 1,
                      height: 48,
                      borderRight: '1px solid #2e3440',
                      background: isInsideNeutralZone ? '#2a1a00' : '#031122',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <img
                        src={
                          isInsideNeutralZone
                            ? MODE_ICONS['TC_02']
                            : upcomingNeutralZone
                            ? MODE_ICONS['PL_05']
                            : MODE_ICONS['TC_04']
                        }
                        alt="traction"
                        style={{ height: 32, imageRendering: 'pixelated' }}
                      />
                    </div>
                    {/* Icono 3: Túnel */}
                    <div style={{
                      flex: 1,
                      height: 48,
                      borderRight: '1px solid #2e3440',
                      background: isInsideTunnel ? '#081c30' : '#031122',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <img
                        src={(isInsideTunnel || gKeyPressed) ? MODE_ICONS['TC_19'] : MODE_ICONS['TC_20']}
                        alt="tunnel"
                        style={{ height: 32, imageRendering: 'pixelated' }}
                      />
                    </div>
                    {/* Icono 4: Barra vertical con flechas ↕ (Catenaria / Estado de Zona Neutra) */}
                    <div style={{
                      flex: 1,
                      height: 48,
                      borderRight: '1px solid #2e3440',
                      background: isInsideNeutralZone ? '#3a1f00' : '#031122',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <svg width="20" height="28" viewBox="0 0 20 28" fill="none" stroke={isInsideNeutralZone ? '#f58220' : '#ffffff'} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M10 2 L6 6 M10 2 L14 6" />
                        <line x1="10" y1="2" x2="10" y2="26" />
                        <line x1="5" y1="14" x2="15" y2="14" strokeWidth="3" />
                        <path d="M10 26 L6 22 M10 26 L14 22" />
                      </svg>
                    </div>
                    {/* Icono 5: Botón de Radio (Solicitar Rebase al CTC en RailWorks vía TAB) */}
                    <button
                      onClick={() => { void handleRequestRadioRebase(); }}
                      title="Radio / Solicitar autorización de rebase en RailWorks (TAB)"
                      style={{
                        flex: 1,
                        height: 48,
                        background: radioPending ? '#0c3058' : '#031122',
                        border: radioPending ? '1px solid #58a6ff' : 'none',
                        padding: 0,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 1,
                      }}
                    >
                      <img
                        src={isConnected ? MODE_ICONS['ST_03'] : MODE_ICONS['ST_04']}
                        alt="radio"
                        style={{ height: 22, imageRendering: 'pixelated' }}
                      />
                      <span style={{ fontSize: 7.5, fontFamily: 'monospace', fontWeight: 'bold', color: radioPending ? '#73c5fa' : '#9cb0c4', lineHeight: 1 }}>
                        RADIO
                      </span>
                    </button>
                  </div>
                </div>

                {/* ── COLUMNA DERECHA (Area F): Botonera oficial Siemens Trainguard S-103 ── */}
                <div className="w-20 bg-[#031122] border-l border-[#2e3440] flex flex-col relative">
                  {showSettings && (
                    <div style={{ position: 'absolute', right: '100%', top: 0, bottom: 0, background: '#0a1828', border: '1px solid #2e3440', padding: '12px', width: 190, zIndex: 10, display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ color: '#c8d8f0', fontSize: 11, fontFamily: 'monospace', fontWeight: 'bold', borderBottom: '1px solid #2e3440', paddingBottom: 6 }}>AJUSTES</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ color: '#c8d8f0', fontSize: 10, fontFamily: 'monospace' }}>Visualización Tracción/Freno</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div onClick={() => setShowTractionView(v => !v)} style={{ width: 32, height: 18, borderRadius: 9, background: showTractionView ? '#2a7fff' : '#2e3440', position: 'relative', cursor: 'pointer', transition: 'background 0.2s', border: '1px solid #445' }}>
                            <div style={{ position: 'absolute', top: 3, left: showTractionView ? 16 : 3, width: 10, height: 10, borderRadius: '50%', background: '#fff', transition: 'left 0.2s' }} />
                          </div>
                          <span style={{ color: showTractionView ? '#2a7fff' : '#555', fontSize: 10, fontFamily: 'monospace' }}>{showTractionView ? 'ON' : 'OFF'}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid #2e3440', paddingTop: 8 }}>
                        <div style={{ color: '#c8d8f0', fontSize: 10, fontFamily: 'monospace' }}>Escala Velocímetro ({activeSpeedoScale})</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
                          {(['auto', 140, 180, 200, 250, 400] as const).map(opt => {
                            const active = speedoScalePref === opt;
                            return (
                              <button
                                key={String(opt)}
                                onClick={() => {
                                  soundManager.playClick();
                                  setSpeedoScalePref(opt);
                                  try { localStorage.setItem('ertms_speedo_scale', String(opt)); } catch (_) {}
                                }}
                                style={{
                                  padding: '4px 2px',
                                  fontSize: 10,
                                  fontFamily: 'monospace',
                                  fontWeight: 'bold',
                                  cursor: 'pointer',
                                  background: active ? '#1e4a7a' : '#031122',
                                  color: active ? '#ffffff' : '#8899aa',
                                  border: `1px solid ${active ? '#58a6ff' : '#2e3440'}`,
                                }}
                              >
                                {opt === 'auto' ? 'Auto' : opt}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 1. MODO */}
                  <button
                    onClick={() => {
                      soundManager.playClick();
                      setDmiScreen(prev => prev === 'main_menu' ? 'planning' : 'main_menu');
                    }}
                    style={{
                      flex: 1,
                      borderBottom: '1px solid #2e3440',
                      background: dmiScreen === 'main_menu' ? '#0e2c54' : '#031122',
                      color: '#ffffff',
                      fontSize: 13,
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      letterSpacing: '0.04em',
                    }}
                  >
                    MODO
                  </button>

                  {/* 2. REBASE */}
                  <button onClick={() => { soundManager.playClick(); handleToggleOverride(); }} style={{ flex: 1, borderBottom: '1px solid #2e3440', background: overrideActive ? '#2e1111' : '#031122', color: overrideActive ? '#f85149' : '#ffffff', fontSize: 12, fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', letterSpacing: '0.04em' }}>
                    REBASE
                  </button>

                  {/* 3. DATOS */}
                  <button
                    onClick={() => {
                      soundManager.playClick();
                      setDmiScreen(prev => prev === 'data_view' ? 'planning' : 'data_view');
                    }}
                    style={{
                      flex: 1,
                      borderBottom: '1px solid #2e3440',
                      background: dmiScreen === 'data_view' ? '#0e2c54' : '#031122',
                      color: '#ffffff',
                      fontSize: 13,
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      letterSpacing: '0.04em',
                    }}
                  >
                    DATOS
                  </button>

                  {/* 4. INF ADIC */}
                  <button
                    onClick={() => {
                      soundManager.playClick();
                      soundManager.playInfo();
                      setShowInfAdic(v => !v);
                    }}
                    style={{
                      flex: 1,
                      borderBottom: '1px solid #2e3440',
                      background: showInfAdic ? '#0e2c54' : '#031122',
                      color: showInfAdic ? '#73c5fa' : '#ffffff',
                      fontSize: 12,
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      letterSpacing: '0.02em',
                    }}
                  >
                    INF ADIC
                  </button>

                  {/* Fila de 3 botones táctiles circulares Siemens (AUTO, Brillo, Ajustes) */}
                  <div style={{ height: 60, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderTop: '1px solid #2e3440', background: '#031122', padding: '4px 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                      {/* Botón AUTO */}
                      <button
                        onClick={() => {
                          soundManager.playClick();
                          setDayMode(false);
                          addMsg('Luminosidad automática activada (Modo Noche)', '#58a6ff');
                        }}
                        title="Brillo Automático (Modo Noche)"
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          background: !dayMode ? '#0b2547' : '#04172e',
                          border: `1px solid ${!dayMode ? '#58a6ff' : '#2e3440'}`,
                          color: '#ffffff',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <span style={{ fontSize: 6, fontWeight: '900', lineHeight: 1 }}>⚙</span>
                        <span style={{ fontSize: 5, fontWeight: 'bold', lineHeight: 1 }}>AUTO</span>
                      </button>

                      {/* Botón Brillo Día/Noche */}
                      <button
                        onClick={() => {
                          soundManager.playClick();
                          setDayMode(prev => {
                            const next = !prev;
                            addMsg(next ? 'Modo DÍA activado (alto contraste)' : 'Modo NOCHE activado', '#58a6ff');
                            return next;
                          });
                        }}
                        title="Contraste Día/Noche"
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          background: dayMode ? '#143b66' : '#04172e',
                          border: `1px solid ${dayMode ? '#f59e0b' : '#2e3440'}`,
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={dayMode ? '#fbbf24' : '#ffffff'} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="5" />
                          <line x1="12" y1="1" x2="12" y2="3" />
                          <line x1="12" y1="21" x2="12" y2="23" />
                        </svg>
                      </button>

                      {/* Botón Ajustes */}
                      <button onClick={() => { soundManager.playClick(); setShowSettings(v => !v); }} title="Ajustes" style={{ width: 24, height: 24, borderRadius: '50%', background: showSettings ? '#1a2b3d' : '#04172e', border: `1px solid ${showSettings ? '#58a6ff' : '#2e3440'}`, color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="3" />
                          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* ── FILA INFERIOR: Area C (Flexible y amplia) y Franja Siemens S-103 (a la derecha) ── */}
              <div style={{ height: 64, display: 'flex', borderTop: '1px solid #2e3440', background: '#031122' }}>
                {/* Area C: 6 Celdas a la izq + Línea de Mensajes flexible + Flechas ▲/▼ a la der */}
                <div style={{ flex: 1, minWidth: 460, height: '100%', display: 'flex', borderRight: '1px solid #2e3440', overflow: 'hidden' }}>
                  {/* 3 celdas verticales en el lateral izquierdo (38px) alineadas con las 3 filas de mensaje */}
                  <div style={{ width: 38, height: '100%', borderRight: '1px solid #2e3440', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
                    <div style={{ flex: 1, borderBottom: '1px solid #2e3440', background: '#031122', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {isInsideNeutralZone ? (
                        <img src={MODE_ICONS['TC_02']} alt="zona neutra" style={{ height: 16, imageRendering: 'pixelated' }} />
                      ) : upcomingNeutralZone ? (
                        <img src={MODE_ICONS['PL_05']} alt="prox zona neutra" style={{ height: 16, imageRendering: 'pixelated' }} />
                      ) : isInsideViaduct ? (
                        <img src={MODE_ICONS['PL_010']} alt="viaducto" style={{ height: 16, imageRendering: 'pixelated' }} />
                      ) : isInsideTunnel ? (
                        <img src={MODE_ICONS['PL_012']} alt="tunel" style={{ height: 16, imageRendering: 'pixelated' }} />
                      ) : null}
                    </div>
                    <div style={{ flex: 1, borderBottom: '1px solid #2e3440', background: '#031122' }} />
                    <div style={{ flex: 1, background: '#031122' }} />
                  </div>

                  {/* Lista de mensajes central (ocupa todo el ancho disponible) */}
                  <div style={{ flex: 1, height: '100%', overflow: 'hidden' }}>
                    <MsgList messages={loggedMessages} offset={msgOffset} />
                  </div>

                  {/* Flechas de navegación ▲/▼ (36px) */}
                  <div style={{ width: 36, height: '100%', display: 'flex', flexDirection: 'column', borderLeft: '1px solid #2e3440', background: '#04172e', flexShrink: 0 }}>
                    <button
                      onClick={() => { soundManager.playClick(); setMsgOffset(o => Math.max(0, o - 1)); }}
                      style={{ flex: 1, background: 'transparent', border: 'none', borderBottom: '1px solid #2e3440', color: '#8899aa', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      ▲
                    </button>
                    <button
                      onClick={() => { soundManager.playClick(); setMsgOffset(o => Math.min(o + 1, Math.max(0, loggedMessages.length - 1))); }}
                      style={{ flex: 1, background: 'transparent', border: 'none', color: '#8899aa', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      ▼
                    </button>
                  </div>
                </div>

                {/* Area E derecha: Contador 8 dígitos | SIEMENS | Reloj Digital de Cabina */}
                <div style={{ flexShrink: 0, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, paddingRight: 8, background: '#031122' }}>
                  {/* Caja 1: Odómetro métrico real / PK de línea (8 dígitos) */}
                  <div
                    title={(offRoute && data.routeContext?.pk == null) ? 'Odómetro métrico recorrido (modo universal)' : 'Punto kilométrico de línea en metros'}
                    style={{ height: 42, minWidth: 92, border: '1px solid #2e3440', background: '#04172e', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 8px', boxSizing: 'border-box' }}
                  >
                    <span style={{ color: '#ffffff', fontSize: 13, fontFamily: 'monospace', fontWeight: 'bold', letterSpacing: '0.08em' }}>
                      {String(
                        Math.min(
                          99999999,
                          Math.max(
                            0,
                            (offRoute && data.routeContext?.pk == null)
                              ? tripDistanceM
                              : (isConnected || missionCompleted ? Math.round(Math.abs(currentPk) * 1000) : 0)
                          )
                        )
                      ).padStart(8, '0')}
                    </span>
                  </div>

                  {/* Caja 2: Logo oficial SIEMENS */}
                  <div style={{ height: 42, minWidth: 88, border: '1px solid #2e3440', background: '#04172e', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 10px', boxSizing: 'border-box' }}>
                    <span style={{ color: '#ffffff', fontSize: 13, fontFamily: 'Arial, sans-serif', fontWeight: '900', letterSpacing: '0.12em' }}>
                      SIEMENS
                    </span>
                  </div>

                  {/* Caja 3: Reloj Digital de cabina hh:mm:ss */}
                  <div style={{ height: 42, minWidth: 84, border: '1px solid #2e3440', background: '#04172e', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 6px', boxSizing: 'border-box' }}>
                    <span style={{ color: '#ffffff', fontSize: 14, fontFamily: 'monospace', fontWeight: 'bold', letterSpacing: '0.04em' }}>
                      <CabinClock />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
