import { useEffect, useRef, useState } from 'react';
import type { AsfaTelemetry, BalizaTelemetry } from '../../hooks/useActiveTrainData';
import { acknowledgeAsfaEvent } from '../../utils/bridge';
import { soundManager } from '../../utils/soundManager';
import './asfa.css';

type Props = {
  connected: boolean;
  speed: number;
  asfa?: AsfaTelemetry;
  beacon?: BalizaTelemetry;
  onClose: () => void;
  embedded?: boolean;
};

const exercises = {
  apConv: { name: 'Anuncio de parada · T120 CONV', mode: 'CONV', type: 120, final: 80 },
  apAv:   { name: 'Anuncio de parada · T120 AV', mode: 'AV', type: 120, final: 100 },
  csv:    { name: 'CSV de 80 km/h · T100 CONV', mode: 'CONV', type: 100, final: 60 },
} as const;
type Exercise = keyof typeof exercises;
type Stage = 'ready' | 'announced' | 'acknowledged' | 'atSign' | 'released';
const sourceNames = {
  '447_digital': '447 Digital', '447_analog': '447 Analógica', civia: 'Civia',
  '453': '453 · ASFA Digital', baliza: 'Balizas de vía', none: 'Sin equipo ASFA',
};

const indications: Record<BalizaTelemetry['state'], string> = {
  none: 'Sin información previa — esperando baliza o señal',
  via_libre: 'Vía libre',
  via_libre_condicional: 'Vía libre condicional',
  anuncio_parada: 'Anuncio de parada (reconocer < 3 s)',
  anuncio_precaucion: 'Anuncio de precaución (reconocer < 3 s)',
  preanuncio: 'Preanuncio de parada (reconocer < 3 s)',
  parada: 'Parada absoluta',
  spad: 'Rebase de señal sin autorización',
  aws_warning: 'Aviso de señal restrictiva (reconocer < 3 s)',
  aws_clear: 'Vía libre (AWS)',
  previa_parada: 'Previa de parada · L7 (V.Control 60 km/h)',
  parada_desviada: 'Anuncio de parada / Desviada',
  paso_nivel: 'Paso a nivel sin protección',
  lvi: 'Limitación de velocidad (LVI)',
  l1: 'L1 · Reconocimiento según aspecto',
  unknown: 'Baliza sin identificar',
};

const segments: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg',
  '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g',
};

function Digits({ value, final = false }: { value: number | null; final?: boolean }) {
  const display = value == null ? '---' : String(Math.round(value));
  return <output aria-label={final ? 'Velocidad final de control' : 'Velocidad del tren'}>
    <span className="sr-only">{final && value != null ? '▾ ' : ''}{display}</span>
    <span className="asfa-digits" aria-hidden="true">{[...display].map((v, i) =>
      <i key={i} className="asfa-digit">{[...(segments[v] ?? '')].map(s => <b key={s} data-segment={s} />)}</i>)}</span>
  </output>;
}

function Pilot({ label, lit, amber = false }: { label: string; lit?: boolean; amber?: boolean }) {
  return <span className={`asfa-pilot${amber ? ' is-amber' : ''}`} data-lit={lit === true} title={lit == null ? 'Sin dato' : lit ? 'Encendido' : 'Apagado'}>
    <i aria-hidden="true" /><span>{label}</span><span className="sr-only"> {lit == null ? 'sin dato' : lit ? 'encendido' : 'apagado'}</span>
  </span>;
}

function AspectSymbol({ event, rebaseActive }: { event?: string; rebaseActive?: boolean }) {
  if (rebaseActive) {
    return <span className="asfa-lcd-badge is-rebase" title="Rebase autorizado">↗ 40</span>;
  }
  switch (event) {
    case 'anuncio_parada':
    case 'parada_desviada':
    case 'aws_warning':
      return <span className="asfa-lcd-icon is-ap" title="Anuncio de parada" />;
    case 'anuncio_precaucion':
      return <span className="asfa-lcd-icon is-prec" title="Anuncio de precaución" />;
    case 'preanuncio':
      return <span className="asfa-lcd-icon is-pre" title="Preanuncio" />;
    case 'parada':
    case 'previa_parada':
    case 'spad':
      return <span className="asfa-lcd-icon is-stop" title="Parada" />;
    case 'lvi':
      return <span className="asfa-lcd-icon is-lvi" title="LVI">▽</span>;
    case 'via_libre':
    case 'via_libre_condicional':
    case 'aws_clear':
      return <span className="asfa-lcd-icon is-vl" title="Vía libre" />;
    default:
      return null;
  }
}

export function AsfaPanel({ connected, speed, asfa, beacon, onClose, embedded = false }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'game' | 'demo'>('game');
  const [failedEvent, setFailedEvent] = useState<string>();
  const [exercise, setExercise] = useState<Exercise>('apConv');
  const [stage, setStage] = useState<Stage>('ready');
  const lastSoundEventRef = useRef<string>('');
  const lastTripSoundRef = useRef<boolean>(false);

  useEffect(() => {
    if (embedded) return;
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, [embedded]);

  const demo = view === 'demo';
  const spec = exercises[exercise];
  const csv = exercise === 'csv';
  const pending = stage === 'announced';
  const controlActive = stage === 'acknowledged' || stage === 'atSign';
  const native = connected && !demo ? asfa : undefined;
  const is453 = native?.source === '453';
  const finalSpeed = demo ? (controlActive ? spec.final : null) : (native?.finalSpeed ?? null);
  const shownSpeed = demo
    ? (stage === 'atSign' || stage === 'released' ? 60 : csv ? 87 : 112)
    : (connected && Number.isFinite(speed) ? Math.round(speed) : null);

  const lights = demo
    ? { green: csv || !controlActive, yellow: !csv && controlActive, red: false }
    : { green: native?.verde, yellow: native?.amarillo, red: native?.roja ?? native?.rojo };

  const ackKeys = native?.keys ?? [];
  const hasPendingAck = !demo && ackKeys.some(k => k === 'ap' || k === 'prec' || k === 'pre' || k === 'pn');

  // Sonidos reales ASFA al recibir baliza o intervención en la 453
  useEffect(() => {
    if (demo || !native) return;
    if (hasPendingAck && native.eventId && lastSoundEventRef.current !== native.eventId) {
      lastSoundEventRef.current = native.eventId;
      soundManager.playAsfaCorto();
    }
    const isTrip = Boolean(native.intervencion);
    if (isTrip && !lastTripSoundRef.current) {
      soundManager.playEmergencyBrake();
    }
    lastTripSoundRef.current = isTrip;
  }, [demo, native, hasPendingAck]);

  const demoPrompt = {
    ready: csv ? 'Recibe el anuncio de un cambio significativo a 80 km/h.' : 'Recibe la baliza de anuncio de parada.',
    announced: csv ? 'Reconoce el anuncio con el pulsador CSV.' : 'Reconoce con el pulsador amarillo de anuncio de parada.',
    acknowledged: csv ? 'Control de 60 km/h. Avanza al inicio de la CSV.' : 'Reconocimiento registrado. La pantalla indica la velocidad final de control.',
    atSign: 'La cabeza del tren ha llegado al inicio a 60 km/h. Libera el control con CSV.',
    released: 'Control liberado. El tramo del ejemplo tiene un límite de 80 km/h.',
  }[stage];

  const acknowledgeDemo = () => {
    soundManager.playAsfaRec();
    if (pending) setStage('acknowledged');
    else if (csv && stage === 'atSign') setStage('released');
  };

  const enabled = (key: string) => !!native?.keys?.includes(key);
  const press = async (key: string) => {
    if (demo) { acknowledgeDemo(); return; }
    if (!native) return;
    const permanent453 = is453 && ['conex', 'modo', 'rebase', 'aumento', 'alarma'].includes(key);
    if (!permanent453 && !enabled(key)) return;
    const id = native.eventId || '453-cmd';
    soundManager.playClick();
    if (key === 'ap' || key === 'prec' || key === 'pre' || key === 'rearme') {
      soundManager.playAsfaRec();
    }
    const ok = await acknowledgeAsfaEvent(id, key);
    setFailedEvent(ok ? undefined : id);
  };

  const sourceName = sourceNames[asfa?.source ?? 'none'];
  const nativeEquipment = asfa && asfa.source !== 'none' && asfa.source !== 'baliza';
  const source = !connected ? 'Sin conexión al tren' : nativeEquipment
    ? `${sourceName} · Equipo ${asfa.active ? 'conectado' : 'desconectado'}` : sourceName;
  const brake = native?.intervencion ?? native?.freno;
  const warning = native?.velRojo || native?.sobrevelocidad2 ? 'red'
    : native?.velAmbar || native?.sobrevelocidad1 ? 'amber' : undefined;
  const recProgress = native?.recRemaining ? Math.min(100, Math.max(0, (native.recRemaining / 3) * 100)) : 0;

  const panelContent = (
    <>
      {!embedded && (
        <header className="asfa-top">
          <div className="asfa-title-wrap">
            <span className="asfa-brand">ASFA DIGITAL</span>
            <h2 id="asfa-title" className="sr-only">ASFA Digital</h2>
            {!demo && native && <span className={`asfa-conn-pill ${native.active ? 'is-on' : 'is-off'}`}>
              {native.active ? 'EN SERVICIO' : 'DESCONECTADO'}
            </span>}
          </div>
          <div className="asfa-top-actions">
            <div className="asfa-switch" role="group" aria-label="Fuente del panel">
              <button aria-pressed={!demo} onClick={() => setView('game')}>Cabina</button>
              <button aria-pressed={demo} onClick={() => setView('demo')}>Simulador</button>
            </div>
            <button type="button" className="asfa-close-btn" onClick={onClose}>Volver al DMI</button>
          </div>
        </header>
      )}

      <div className={`asfa-body${embedded ? ' is-embedded' : ''}`}>
        {demo && !embedded && <div className="asfa-settings">
          <select aria-label="Ejercicio de simulación" value={exercise} onChange={e => {
            setExercise(e.target.value as Exercise); setStage('ready');
          }}>{(Object.keys(exercises) as Exercise[]).map(key =>
            <option key={key} value={key}>{exercises[key].name}</option>)}</select>
        </div>}

        {/* 1. DISPLAY DIV ASFA DIGITAL */}
        <section className="asfa-instrument" aria-label="Pantalla de visualización ASFA">
          <div className={`asfa-lcd${!demo && native && !native.active ? ' is-powered-off' : ''}`}>
            <div className="asfa-lcd-head">
              <div className="asfa-speed-main">
                <Digits value={shownSpeed} />
                <span className="asfa-unit">km/h</span>
              </div>
              <div className="asfa-vcontrol-box">
                <span className="asfa-vcontrol-lbl">▾ V.CON</span>
                <Digits value={finalSpeed} final />
              </div>
            </div>

            <div className="asfa-lcd-mid">
              <div className="asfa-train-type">
                {(demo || native?.type) && <>
                  <strong>T{demo ? spec.type : native?.type}</strong>
                  <span>{demo ? spec.mode : native?.mode}</span>
                </>}
              </div>
              <div className="asfa-aspect-symbol">
                <AspectSymbol event={demo ? (controlActive ? 'anuncio_parada' : 'via_libre') : native?.event} rebaseActive={native?.rebaseActive} />
                {demo && csv && controlActive && <span className="asfa-csv-symbol" data-release={stage === 'atSign'} aria-label="Control de CSV">◇</span>}
              </div>
              <div className="asfa-controls">
                {brake ? <b className="asfa-brake" aria-label="Intervención de freno">◯</b>
                  : warning ? <b className={'asfa-warning ' + warning} aria-label="Aviso de velocidad">F</b>
                  : native?.vCurve != null ? <span className="asfa-vcurve" title="Límite instantáneo de curva">≤{Math.round(native.vCurve)}</span> : null}
              </div>
            </div>

            {hasPendingAck && <div className="asfa-rec-bar" title="Ventana de reconocimiento (3 s)">
              <i style={{ width: `${recProgress}%` }} />
            </div>}

            <div className="asfa-aspect" aria-label={demo ? 'Última información simulada' : 'Luces recibidas del tren'}>
              <i data-on={!!lights.green} title="Vía libre" />
              <i data-on={!!lights.red} title="Parada" />
              <i data-on={!!lights.yellow} title="Anuncio" />
            </div>
          </div>
        </section>

        {/* 2. PANEL REPETIDOR AZUL RENFE */}
        <section className="asfa-repeater" aria-label="Panel repetidor">
          <div className="asfa-equipment">
            <button
              type="button"
              disabled={!is453}
              data-active={native?.active}
              onClick={() => press('conex')}
              title="Conexión / Desconexión ASFA"
              aria-label="Conexión ASFA"
            >♢</button>
            <button type="button" disabled aria-label="Selector ASFA básico"><i /></button>
          </div>

          <div className="asfa-pilots">
            <Pilot label="EFICACIA" lit={demo ? true : native?.eficacia} />
            <Pilot label="FRENAR" lit={demo ? false : (native?.frenar ?? native?.intervencion)} amber />
            <Pilot label="REBASE" lit={demo ? false : native?.rebaseActive} amber />
          </div>

          <div className="asfa-rounds">
            <button type="button" disabled={!is453 || !native?.active} onClick={() => press('modo')} title="Cambiar modo CONV / AV">
              {native?.mode ?? 'MODO'}
            </button>
            <button type="button" disabled={!enabled('rearme')} onClick={() => press('rearme')} title="Rearme (solo en parado tras freno)">
              REARME
            </button>
            <button type="button" disabled={!is453 || !native?.active} onClick={() => press('alarma')} title="Silenciar / Prueba acústica">
              ALARMA
            </button>
            <span className="asfa-grille" aria-label="Altavoz" />
          </div>

          <div className="asfa-aux">
            <button type="button" disabled={!is453 || !native?.active || (shownSpeed ?? 99) > 40} data-active={native?.rebaseActive} onClick={() => press('rebase')} title="Autorizar rebase (≤ 40 km/h)" aria-label="Rebase autorizado">
              <i className="asfa-rebase-glyph">↗</i>
            </button>
            <button type="button" disabled={!is453 || !native?.active || finalSpeed == null || native?.aumentoActive} data-active={native?.aumentoActive} onClick={() => press('aumento')} title="Aumento velocidad final (+20 km/h)" aria-label="Aumento de velocidad final de control">
              ▲
            </button>
            <button type="button" aria-label="Pulsador CSV" disabled={!demo || !csv || !(pending || stage === 'atSign')} onClick={acknowledgeDemo}>
              <i className="asfa-diamond" />
            </button>
            <button type="button" disabled={!enabled('pn')} onClick={() => press('pn')} title="Reconocer Paso a Nivel" aria-label="Paso a nivel">
              <i className="asfa-cross">×</i>
            </button>
          </div>
        </section>

        {/* 3. PULSADORES GRANDES DE RECONOCIMIENTO */}
        <div className="asfa-acks" role="group" aria-label="Pulsadores de reconocimiento">
          <button className={`asfa-ap${enabled('ap') || (demo && !csv && pending) ? ' is-blinking' : ''}`}
            aria-label="Reconocer anuncio de parada" title="Anuncio de parada"
            disabled={demo ? csv || !pending : !enabled('ap')} onClick={() => press('ap')}><i /></button>
          <button className={`asfa-prec${enabled('prec') ? ' is-blinking' : ''}`}
            aria-label="Anuncio de precaución" title="Anuncio de precaución"
            disabled={!enabled('prec')} onClick={() => press('prec')}><i /></button>
          <button className={`asfa-pre${enabled('pre') ? ' is-blinking' : ''}`}
            aria-label="Preanuncio o vía libre condicional" title="Preanuncio o vía libre condicional"
            disabled={!enabled('pre')} onClick={() => press('pre')}><i /></button>
        </div>

        <div className="asfa-footer">
          {!embedded && <p role="status">{demo ? demoPrompt : source}</p>}
          {demo ? <div>
            {stage === 'ready' && <button onClick={() => setStage('announced')}>Recibir anuncio</button>}
            {csv && stage === 'acknowledged' && <button onClick={() => setStage('atSign')}>Llegar al inicio</button>}
            {stage !== 'ready' && <button onClick={() => setStage('ready')}>Reiniciar ejemplo</button>}
          </div> : is453 ? <small aria-live="polite">
            {native.intervencion ? 'FRENO DE EMERGENCIA · Detén el tren y pulsa REARME' :
              indications[native.event ?? 'none']}
            {!embedded && <>
              {' · '}{native.eventCount || 0} eventos
              {native.eventSource ? ` · ${native.eventSource}` : ''}
              {native.eventId && failedEvent === native.eventId && ' · El puente no aceptó el reconocimiento'}
            </>}
          </small> : <small>{connected && beacon && beacon.seq > 0
            ? `Último evento de ruta · ${beacon.state} · secuencia ${beacon.seq}`
            : 'ASFA en servicio · Esperando baliza o señal'}</small>}
        </div>
      </div>
    </>
  );

  if (embedded) {
    return <div className="asfa-embedded" aria-label="ASFA Digital integrado en Nivel 0">{panelContent}</div>;
  }

  return <dialog className="asfa-dialog" ref={dialog} aria-labelledby="asfa-title"
    onCancel={e => { e.preventDefault(); onClose(); }}>
    {panelContent}
  </dialog>;
}
