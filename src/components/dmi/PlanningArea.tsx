import React, { useEffect, useRef, useState } from 'react';
import { calculatePermittedSpeed, ETCS_COLORS, SpeedoScale } from '../../utils/etcs';
import { TrainData } from '../../hooks/useActiveTrainData';
import { MODE_ICONS } from '../../utils/ModeIcons';
import { UpcomingEvent } from '../../hooks/useRouteDistance';

interface PlanningAreaProps {
  data:              TrainData;
  width:             number;
  height:            number;
  fsEnabled:         boolean;
  showTractionView?: boolean;
  upcomingEvents?:   UpcomingEvent[];
  zoomIndex?:        number;
  onZoomChange?:     (z: number) => void;
  onEventClick?:     (event: UpcomingEvent) => void;
  maxSpeed?:         SpeedoScale;
}

const ZOOM_LEVELS  = [4000, 8000, 16000, 32000];

const DIST_LABEL_W = 36;
const BTN_COL_W    = 16;
const PROFILE_GAP  = 2;
const TRI_W        = 10;
const SPD_LABEL_W  = 28;

const ICON_SIZE = 20;

export const PlanningArea: React.FC<PlanningAreaProps> = ({
  data, width, height, fsEnabled, showTractionView = false, upcomingEvents = [],
  zoomIndex: propZoomIndex, onZoomChange, onEventClick, maxSpeed = 400,
}) => {
  const canvasRef   = useRef<HTMLCanvasElement>(null);
  const tractionRef = useRef<HTMLCanvasElement>(null);
  const [internalZoom, setInternalZoom] = useState(2);
  const zoomIndex = propZoomIndex !== undefined ? propZoomIndex : internalZoom;
  const maxDist = ZOOM_LEVELS[zoomIndex] ?? 4000;

  const zoomIn = () => {
    const next = Math.max(0, zoomIndex - 1);
    if (onZoomChange) onZoomChange(next);
    else setInternalZoom(next);
  };
  const zoomOut = () => {
    const next = Math.min(ZOOM_LEVELS.length - 1, zoomIndex + 1);
    if (onZoomChange) onZoomChange(next);
    else setInternalZoom(next);
  };

  // ── Y mapping (sqrt scale) ─────────────────────────────────────────────────
  const getY = (dist: number, maxD: number): number => {
    const PAD_TOP = 14;
    const PAD_BOT = 14;
    const availH  = height - PAD_TOP - PAD_BOT;
    const clamped = Math.max(0, Math.min(maxD, dist));
    const norm    = (clamped <= 500 ? clamped / 500 : 1 + Math.log2(clamped / 500)) / (1 + Math.log2(maxD / 500));
    return height - PAD_BOT - norm * availH;
  };

  // ── Traction/Brake view ────────────────────────────────────────────────────
  useEffect(() => {
    if (fsEnabled || !showTractionView) return;
    const canvas = tractionRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = width;
    const H = height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#031122';
    ctx.fillRect(0, 0, W, H);

    const throttlePct  = Math.max(0, Math.min(1, data.throttle)) * 100;
    const brakePct     = Math.max(0, Math.min(1, data.brake))    * 100;
    const isThrottling = throttlePct >= brakePct;
    const pct          = isThrottling ? throttlePct : brakePct;
    const prefPct      = pct * 1;

    const barColor  = isThrottling ? '#2a7fff' : '#e8820a';
    const prefColor = isThrottling ? '#cc44cc' : '#00ccaa';

    const TITLE_H  = 32;
    const PAD_BOT  = 24;
    const PAD_LEFT = 8;
    const SCALE_X  = W - 38;
    const barAreaX = PAD_LEFT;
    const barAreaY = TITLE_H;
    const barAreaH = H - TITLE_H - PAD_BOT;
    const barAreaW = SCALE_X - PAD_LEFT - 6;

    const title = isThrottling ? 'Esf. tracción' : 'Esf. freno eléc.';
    ctx.fillStyle = isThrottling ? '#2a7fff' : '#e8820a';
    ctx.fillRect(PAD_LEFT, 4, 110, 16);
    ctx.fillStyle = '#031122';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, PAD_LEFT + 3, 12);

    ctx.strokeStyle = '#4a5a6a';
    ctx.lineWidth = 1;
    ctx.font = '10px monospace';
    ctx.fillStyle = '#c8d8f0';
    ctx.textAlign = 'left';
    [0, 25, 50, 75, 100].forEach(v => {
      const y = barAreaY + barAreaH - (v / 100) * barAreaH;
      ctx.strokeStyle = v % 50 === 0 ? '#3a4a5a' : '#2a3a4a';
      ctx.beginPath();
      ctx.moveTo(barAreaX, y);
      ctx.lineTo(SCALE_X, y);
      ctx.stroke();
      if (v % 50 === 0) {
        ctx.fillStyle = '#c8d8f0';
        ctx.textBaseline = 'middle';
        ctx.fillText(v.toString(), SCALE_X + 4, y);
      }
    });

    const NUM_BARS        = 4;
    const GAP             = 3;
    const barW            = (barAreaW - GAP * (NUM_BARS - 1)) / NUM_BARS;
    const barH            = (pct / 100) * barAreaH;
    const prefH           = (prefPct / 100) * barAreaH;
    const PREF_TRI_WIDTH  = barW * 0.6;
    const PREF_TRI_HEIGHT = 10;

    for (let i = 0; i < NUM_BARS; i++) {
      const bx = barAreaX + i * (barW + GAP);
      const by = barAreaY + barAreaH - barH;

      ctx.fillStyle = barColor;
      ctx.fillRect(bx, by, barW, barH);

      const prefY = barAreaY + barAreaH - prefH;
      ctx.fillStyle = prefColor;
      ctx.beginPath();
      if (i % 2 === 0) {
        ctx.moveTo(bx,                  prefY - PREF_TRI_HEIGHT);
        ctx.lineTo(bx,                  prefY + PREF_TRI_HEIGHT);
        ctx.lineTo(bx + PREF_TRI_WIDTH, prefY);
      } else {
        ctx.moveTo(bx + barW,                  prefY - PREF_TRI_HEIGHT);
        ctx.lineTo(bx + barW,                  prefY + PREF_TRI_HEIGHT);
        ctx.lineTo(bx + barW - PREF_TRI_WIDTH, prefY);
      }
      ctx.closePath();
      ctx.fill();
    }

    ctx.font = '10px monospace';
    ctx.fillStyle = '#c8d8f0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('kV', PAD_LEFT, H - 4);

    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(pct)}%`, SCALE_X - 2, H - 4);

  }, [data.throttle, data.brake, fsEnabled, showTractionView, width, height]);

  // ── Main planning canvas ───────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = width;
    const h = height;

    ctx.clearRect(0, 0, w, h);

    // Fondo del Planning completo (azul muy oscuro)
    ctx.fillStyle = '#031122';
    ctx.fillRect(0, 0, w, h);

    if (!fsEnabled) return;

    // ────────────────────────────────────────────────────────────────
    // LAYOUT DEL ETCS:
    // 1. Columnas izq: Escala de distancias y botones
    // 2. HUECO: Espacio vacío para gradientes
    // 3. Gráfica: Ancho fijo arrinconado a la derecha
    // ────────────────────────────────────────────────────────────────
    
    const rightMargin = 8;
    const profileW    = 80; // Ancho fijo y estrecho para la gráfica, dejando espacio libre para etiquetas de velocidad
    
    // Al calcular profileX restando desde la derecha, automáticamente
    // creamos el "hueco" vacío en la parte central-izquierda
    const profileX    = w - rightMargin - profileW;
    const allTicks = [0, 500, 1000, 2000, 4000, 8000, 16000, 32000];
    const ticks    = allTicks.filter(t => t <= maxDist);

    const MAX_SPD      = maxSpeed;
    // The locomotive queries at most 10 km and three successive speed changes.
    const reported = data.playerRoute?.limits ?? [];
    const lastKnownDistance = reported.length >= 3 ? Math.max(...reported.map(r => r.distance)) : 10000;
    const effectiveHorizon = Math.min(maxDist, 10000, lastKnownDistance);
    const restrictions = data.speedRestrictions.filter(r => r.distance >= 0 && r.distance <= effectiveHorizon)
      .sort((a, b) => a.distance - b.distance);
    const steps = [
      { distance: 0, speed: data.speedLimit },
      ...restrictions,
    ];

    // Dibujar la curva de velocidad hasta el horizonte de la MA (Nivel 1)
    for (let i = 0; i < steps.length; i++) {
      const from  = steps[i];
      const nextStepDist = steps[i + 1]?.distance ?? effectiveHorizon;
      const toDist = Math.min(nextStepDist, effectiveHorizon);
      if (from.distance >= toDist) continue;

      const yTop  = getY(toDist, maxDist);
      const yBot  = getY(from.distance, maxDist);
      const segH  = yBot - yTop;
      const fillW = Math.round((Math.min(from.speed, MAX_SPD) / MAX_SPD) * profileW);

      // 1. Fondo del área de gráfica
      ctx.fillStyle = '#0a1728';
      ctx.fillRect(profileX, yTop, profileW, segH);

      // 2. Barra de velocidad azul oficial Siemens Velaro E (S-103)
      if (fillW > 0) {
        ctx.fillStyle = '#2486e5';
        ctx.fillRect(profileX, yTop, fillW, segH);
      }
    }

    // Marcador oficial ERTMS de inicio de curva de frenado (Advisory / Indication Brake Marker: ├────── amarillo)
    const grad = data.gradient || 0;
    const brkPct = data.brakePercentage || 150;
    let firstBrakeMarkerDrawn = false;
    for (let i = 0; i < restrictions.length; i++) {
      const target = restrictions[i];
      const prevSpeed = i === 0 ? data.speedLimit : restrictions[i - 1].speed;
      if (!(target.speed < prevSpeed)) continue;

      // Distancia de frenado necesaria desde prevSpeed hasta target.speed
      let reqBrakeDist = 0;
      const STEP_M = 25;
      for (let d = 0; d <= Math.min(target.distance, 10000); d += STEP_M) {
        const vPerm = calculatePermittedSpeed(d, target.speed, grad, brkPct);
        if (vPerm >= prevSpeed) {
          reqBrakeDist = d;
          break;
        }
        reqBrakeDist = d;
      }

      const curveStartDist = Math.max(0, target.distance - reqBrakeDist);
      if (!firstBrakeMarkerDrawn && curveStartDist > 0 && curveStartDist <= effectiveHorizon) {
        firstBrakeMarkerDrawn = true;
        const markerY = getY(curveStartDist, maxDist);
        const barW = Math.max(24, Math.round((Math.min(prevSpeed, MAX_SPD) / MAX_SPD) * profileW));
        ctx.save();
        ctx.strokeStyle = ETCS_COLORS.YELLOW;
        ctx.lineWidth = 3;
        // T girada amarilla (├──────) idéntica al DMI ETCS oficial
        ctx.beginPath();
        ctx.moveTo(profileX, markerY - 6);
        ctx.lineTo(profileX, markerY + 6);
        ctx.moveTo(profileX, markerY);
        ctx.lineTo(profileX + barW, markerY);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Sub-marcas intermedias Siemens (100, 200, 300, 400 m bajo la cota de 500 m)
    if (maxDist >= 1000) {
      [100, 200, 300, 400].forEach(subT => {
        const subY = getY(subT, maxDist);
        ctx.beginPath();
        ctx.moveTo(DIST_LABEL_W + BTN_COL_W, subY);
        ctx.lineTo(profileX + profileW, subY);
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      });
    }

    // Dibujar rejilla y textos de distancia
    ticks.forEach(t => {
      const y = getY(t, maxDist);

      // Línea horizontal que cruza TANTO EL HUECO como la GRÁFICA
      ctx.beginPath();
      ctx.moveTo(DIST_LABEL_W + BTN_COL_W, y);
      ctx.lineTo(profileX + profileW, y);
      ctx.strokeStyle = t === 0 ? 'rgba(255,255,255,0.90)' : 'rgba(255,255,255,0.50)';
      ctx.lineWidth = t === 0 ? 1.5 : 1;
      ctx.stroke();

      // Pestaña en la escala izquierda
      ctx.beginPath();
      ctx.moveTo(DIST_LABEL_W - 4, y);
      ctx.lineTo(DIST_LABEL_W + 2, y);
      ctx.strokeStyle = '#aabbd0';
      ctx.lineWidth   = 1;
      ctx.stroke();

      // Número de la distancia
      ctx.font         = 'bold 11px Arial, sans-serif';
      ctx.textAlign    = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle    = '#c8daf0';
      ctx.fillText(t.toString(), DIST_LABEL_W - 6, y);
    });

    // Línea separadora principal de la escala izquierda
    ctx.beginPath();
    ctx.moveTo(DIST_LABEL_W, 6);
    ctx.lineTo(DIST_LABEL_W, h - 6);
    ctx.strokeStyle = '#6a8aaa';
    ctx.lineWidth   = 1;
    ctx.stroke();

    // Triángulos de restricciones y números de velocidad
    // Each label is anchored to the actual step in the static speed profile.
    const labelRows = restrictions.map(r => getY(r.distance, maxDist));
    for (let i = labelRows.length - 2; i >= 0; i--) {
      labelRows[i] = Math.max(labelRows[i], labelRows[i + 1] + 14);
    }
    for (let i = 0; i < labelRows.length; i++) {
      labelRows[i] = Math.min(labelRows[i], i === 0 ? h - 14 : labelRows[i - 1] - 14);
    }
    restrictions.forEach((r, index) => {
      const prevSpeed = index === 0 ? data.speedLimit : restrictions[index - 1].speed;
      const isDrop = r.speed < prevSpeed;
      const color = isDrop ? ETCS_COLORS.YELLOW : ETCS_COLORS.WHITE;
      const y = getY(r.distance, maxDist);
      const x = profileX + profileW * Math.min(r.speed, MAX_SPD) / MAX_SPD;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(profileX - 3, labelRows[index]);
      ctx.lineTo(x, y);
      ctx.lineTo(profileX + profileW, y);
      ctx.stroke();

      // Triángulo ▼ amarillo en bajadas / ▲ blanco en subidas
      ctx.fillStyle = color;
      ctx.beginPath();
      const tx = profileX - 6;
      const ty = labelRows[index];
      if (isDrop) {
        ctx.moveTo(tx - 3, ty - 3);
        ctx.lineTo(tx + 3, ty - 3);
        ctx.lineTo(tx, ty + 3);
      } else {
        ctx.moveTo(tx - 3, ty + 3);
        ctx.lineTo(tx + 3, ty + 3);
        ctx.lineTo(tx, ty - 3);
      }
      ctx.closePath();
      ctx.fill();

      ctx.font = 'bold 12px Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(r.speed)), profileX - 11, labelRows[index]);
    });
    
    // Título de velocidad actual abajo del todo, centrado con su respectiva barra
    const y0 = getY(0, maxDist);
    ctx.font         = 'bold 11px monospace';
    ctx.textAlign    = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle    = ETCS_COLORS.WHITE;
    ctx.fillText(data.speedLimit > 0 ? Math.round(data.speedLimit).toString() : '—', profileX + profileW / 2, y0 + 2);

    // ────────────────────────────────────────────────────────────────
    // PERFIL DE GRADIENTE (En el "hueco")
    // ────────────────────────────────────────────────────────────────
    let rawGrad = data.gradient || 0;
    
    // Si contiene "e" / "E" (notación científica, p. ej. 1.2e-7), lo forzamos a 0
    if (String(rawGrad).toLowerCase().includes('e')) {
      rawGrad = 0;
    }
    
    const gradVal = Math.round(rawGrad * 100);
    const isNegative = gradVal < 0;
    const gradAbs = Math.abs(gradVal);
    
    // Posicionamos la barra en la columna vacía, separada a la izquierda de los números de velocidad
    const gradX = DIST_LABEL_W + BTN_COL_W + 40;
    const gradW = 16;
    const gradYTop = getY(maxDist, maxDist); // Top del área gráfica
    const gradYBot = y0;                     // Bottom (línea del tren)
    const gradH = gradYBot - gradYTop;

    if (gradH > 0) {
      // Fondo: Oscuro para caídas (negativo), Claro para subidas o plano
      ctx.fillStyle = isNegative ? '#5b6168' : '#d2d6d9'; 
      ctx.fillRect(gradX, gradYTop, gradW, gradH);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 12px sans-serif';
      
      // Color del texto y signos según el fondo
      ctx.fillStyle = isNegative ? '#ffffff' : '#031122'; 
      const sign = isNegative ? '-' : '+';
      
      // Dibujamos el signo (+ / -) arriba y abajo si la barra es suficientemente alta
      if (gradH > 40) {
        ctx.fillText(sign, gradX + gradW / 2, gradYTop + 10);
        ctx.fillText(sign, gradX + gradW / 2, gradYBot - 10);
      }

      // Dibujamos el número en el centro exacto
      ctx.fillText(gradAbs.toString(), gradX + gradW / 2, gradYTop + gradH / 2);
    }

  }, [data, width, height, maxDist, fsEnabled, maxSpeed]);

  const btnBase: React.CSSProperties = {
    position:       'absolute',
    left:           DIST_LABEL_W + 1,
    width:          BTN_COL_W - 2,
    height:         BTN_COL_W,
    background:     '#031122',
    border:         '1px solid #2a4a6a',
    color:          '#ffffff',
    fontSize:       13,
    fontWeight:     'bold',
    cursor:         'pointer',
    display:        'flex',
    alignItems:     'center',
    justifyContent: 'center',
    padding:        0,
    userSelect:     'none',
    opacity:        fsEnabled ? 1 : 0,
    pointerEvents:  fsEnabled ? 'auto' : 'none',
  };

  return (
    <div style={{ position: 'relative', width, height }}>
      <canvas
        ref={canvasRef}
        width={width} height={height}
        className="block"
        style={{ display: fsEnabled ? 'block' : 'none' }}
      />
      <canvas
        ref={tractionRef}
        width={width} height={height}
        className="block"
        style={{ display: !fsEnabled && showTractionView ? 'block' : 'none', position: 'absolute', top: 0, left: 0 }}
      />

      {/* ── Iconos de eventos de ruta interactivos en la columna del hueco ── */}
      {fsEnabled && (() => {
        // Ordenar de menor a mayor distancia (de abajo hacia arriba en pantalla)
        const sorted = [...upcomingEvents]
          .filter(e => e.distanceM <= maxDist)
          .sort((a, b) => a.distanceM - b.distanceM);

        let lastLabelY = 9999;

        return sorted.map((evt, i) => {
          const yCenter = getY(evt.distanceM, maxDist);
          const top = yCenter - ICON_SIZE / 2;
          if (top < 0 || top + ICON_SIZE > height) return null;

          const isStation = evt.type === 'estacion' || evt.type === 'bifurcacion';
          const isZn = evt.type === 'zona_neutra';
          const shortName = evt.label.replace('Estación ', '').replace('PCA ', '').replace('PB ', '');

          // Evitar colisión de texto si dos eventos están a menos de 16px en pantalla
          let showLabel = isStation || isZn;
          let labelYOffset = 0;
          if (showLabel) {
            if (lastLabelY - yCenter < 14 && lastLabelY - yCenter > -14) {
              labelYOffset = -12;
            }
            lastLabelY = yCenter + labelYOffset;
          }

          return (
            <div
              key={`event-row-${evt.label}-${i}`}
              onClick={() => onEventClick?.(evt)}
              title={`Clic para ver info: ${evt.label} a ${evt.distanceM}m`}
              style={{
                position: 'absolute',
                left: 64,
                top: top - 2,
                height: ICON_SIZE + 4,
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
                zIndex: 10,
                padding: '1px 4px',
                borderRadius: 3,
                background: 'rgba(3, 17, 34, 0.4)',
                transition: 'background 0.15s ease',
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLDivElement).style.background = 'rgba(20, 60, 110, 0.8)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLDivElement).style.background = 'rgba(3, 17, 34, 0.4)';
              }}
            >
              {evt.icon && MODE_ICONS[evt.icon] && (
                <img
                  src={MODE_ICONS[evt.icon]}
                  alt={evt.label}
                  style={{
                    width: ICON_SIZE,
                    height: ICON_SIZE,
                    imageRendering: 'pixelated',
                    flexShrink: 0,
                  }}
                />
              )}

              {showLabel && (
                <span
                  style={{
                    color: isZn ? '#ffaa00' : evt.isStop ? '#f0c040' : '#c8daf0',
                    fontSize: 9,
                    fontFamily: 'monospace',
                    fontWeight: 'bold',
                    whiteSpace: 'nowrap',
                    textShadow: '0 1px 2px rgba(0,0,0,0.9)',
                    transform: labelYOffset !== 0 ? `translateY(${labelYOffset}px)` : undefined,
                  }}
                >
                  {shortName}{evt.isStop ? ' · PARADA' : ''}
                </span>
              )}

              {evt.icon2 && MODE_ICONS[evt.icon2] && (
                <img
                  src={MODE_ICONS[evt.icon2]}
                  alt={evt.label}
                  style={{
                    width: ICON_SIZE,
                    height: ICON_SIZE,
                    imageRendering: 'pixelated',
                    flexShrink: 0,
                  }}
                />
              )}
            </div>
          );
        });
      })()}

      {fsEnabled && (
        <>
          <button style={{ ...btnBase, top: 4 }}    onClick={zoomOut} disabled={zoomIndex === ZOOM_LEVELS.length - 1}>−</button>
          <button style={{ ...btnBase, bottom: 4 }} onClick={zoomIn}  disabled={zoomIndex === 0}>+</button>
        </>
      )}
    </div>
  );
};
