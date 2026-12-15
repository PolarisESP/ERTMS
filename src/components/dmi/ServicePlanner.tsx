import { useEffect, useRef, useState } from 'react';
import type { RouteContextInfo, RouteContextStop } from '../../hooks/useActiveTrainData';

type Plan = { routeId: string; scenarioId: string | null; stops: RouteContextStop[]; active?: boolean; currentStop?: number };

export function ServicePlanner({ context, onClose }: {
  context?: RouteContextInfo; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<RouteContextStop[]>([]);
  const [message, setMessage] = useState('');
  const ready = context?.status === 'live' && !!context.routeId;
  const storageKey = ready ? 'polaris-service:' + context.routeId + ':' + (context.scenarioId ?? '') : null;
  useEffect(() => {
    dialog.current?.showModal();
    return () => dialog.current?.close();
  }, []);
  useEffect(() => {
    setMessage('');
    try {
      const saved: Plan | null = storageKey ? JSON.parse(localStorage.getItem(storageKey) ?? 'null') : null;
      setSelected(saved?.routeId === context?.routeId && Array.isArray(saved?.stops) ? saved.stops : []);
    } catch { setSelected([]); }
  }, [storageKey, context?.routeId]);
  function save(active = false, currentStop = 0) {
    if (!storageKey || !context?.routeId) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        routeId: context.routeId, scenarioId: context.scenarioId, stops: selected, active, currentStop,
      } satisfies Plan));
      setMessage('Servicio guardado en este dispositivo.');
      window.dispatchEvent(new Event('polaris-service-changed'));
    } catch { setMessage('No se pudo guardar el servicio.'); }
  }
  const candidates = context?.upcomingStations ?? [];
  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); onClose(); }}
    aria-labelledby="service-title"
    style={{ margin: 'auto', width: 'min(720px, 95vw)', maxHeight: '90dvh', overflow: 'auto',
      background: '#031122', color: '#fff', border: '1px solid #969696', padding: 20 }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
      <h2 id="service-title">Planificador de servicio</h2><button onClick={onClose}>Cerrar</button>
    </header>
    <p>{context?.routeName ?? 'Esperando identificación de ruta'}</p>
    <p>{context?.scenarioName ?? 'Escenario sin identificar'}</p>
    {!ready ? <p role="status">Confirma la ruta y espera a que termine su lectura para preparar el servicio.</p> : <>
      <button onClick={() => { setSelected((context.stops ?? []).map(s => ({ ...s }))); setMessage(''); }}>
        Importar paradas del escenario
      </button>
      <h3>Paradas del servicio</h3>
      {selected.length === 0 && <p>Importa el escenario o añade estaciones del recorrido.</p>}
      <ol>{selected.map((stop, index) => <li key={index} style={{ marginBlock: 12 }}>
        <strong>{stop.name}</strong> · {stop.dueTime ?? 'Sin horario'}
        {stop.marker && <small style={{ display: 'block' }}>Marcador de vía identificado · Longitud {Math.abs(stop.marker.endM - stop.marker.startM).toFixed(0)} m</small>}
        {index > 0 && stop.previousLegM != null && selected[index - 1]?.order === stop.order - 1 &&
          <small style={{ display: 'block' }}>Trayecto mínimo desde la parada anterior {(stop.previousLegM / 1000).toFixed(2)} km · Itinerario pendiente de confirmar</small>}
        <label style={{ marginLeft: 12 }}>Detención (s) <input aria-label={'Detención en ' + stop.name}
          type="number" min="0" max="86400" value={stop.durationSec} style={{ width: 75, color: '#111', background: '#fff' }}
          onChange={e => { const durationSec = Math.min(86400, Math.max(0, Number(e.target.value) || 0));
            setSelected(prev => prev.map((s, i) => i === index ? { ...s, durationSec } : s)); setMessage(''); }} /></label>
        <button disabled={index === 0} onClick={() => setSelected(prev => {
          const next = [...prev]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next;
        })} aria-label={'Adelantar ' + stop.name}>↑</button>
        <button onClick={() => { setSelected(prev => prev.filter((_, i) => i !== index)); setMessage(''); }}
          aria-label={'Quitar ' + stop.name}>Quitar</button>
      </li>)}</ol>
      <h3>Estaciones detectadas por el juego</h3>
      {candidates.length === 0 && <p>La ruta todavía no ofrece estaciones próximas.</p>}
      {candidates.map((station, index) => <div key={station.name + index} style={{ marginBlock: 8 }}>
        {station.name} <button onClick={() => { setSelected(prev => [...prev, {
          order: prev.length + 1, name: station.name, station: station.name, dueTime: null,
          durationSec: 60, timetabled: false, distanceM: null,
        }]); setMessage(''); }}>Añadir parada</button>
      </div>)}
      <p>La curva de aproximación usa la distancia geográfica del marcador del escenario.
        Su precisión depende del trazado y de la ubicación del marcador. Confirma la llegada
        y selecciona la siguiente parada al detenerte.</p>
      <button onClick={() => save()}>Guardar sin activar</button>
      <button disabled={!selected.length || !context.stops.some(s => s.name === selected[0]?.name)}
        onClick={() => save(true)}>Activar aproximación estimada a la primera parada</button>
      {selected.map((stop, index) => <button key={index}
        disabled={!context.stops.some(s => s.name === stop.name)}
        onClick={() => save(true, index)}>Aproximar a {stop.name}</button>)}
      <button onClick={() => save(false)}>Finalizar aproximación</button>
      <p role="status">{message}</p>
    </>}
  </dialog>;
}
