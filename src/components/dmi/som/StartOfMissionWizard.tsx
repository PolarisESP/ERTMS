import React, { useState, useEffect } from 'react';
import { EraKeypad } from './EraKeypad';
import { soundManager } from '../../../utils/soundManager';
import { MODE_ICONS } from '../../../utils/ModeIcons';
import { TrainKey } from '../../../hooks/useActiveTrainData';

export interface MissionData {
  driverId: string;
  trainNumber: string;
  trainKey: TrainKey;
  trainName: string;
  length: number;
  brakePercentage: number;
  maxSpeed: number;
  startLevel: 'N0' | 'N1' | 'STM';
}

interface StartOfMissionWizardProps {
  onComplete: (mission: MissionData) => void;
  isOpen: boolean;
}

type WizardStep = 'train_data' | 'driver_id' | 'train_number' | 'level' | 'start_ready';

const PRESET_TRAINS: {
  key: TrainKey;
  name: string;
  length: number;
  brakePercentage: number;
  maxSpeed: number;
  category: string;
}[] = [
  {
    key: 'S103',
    name: 'Renfe S-103 Simple',
    length: 200,
    brakePercentage: 150,
    maxSpeed: 300,
    category: 'PASS 1 (Alta Velocidad)',
  },
  {
    key: 'S103',
    name: 'Renfe S-103 Doble Composición',
    length: 400,
    brakePercentage: 145,
    maxSpeed: 300,
    category: 'PASS 1 (Doble Composición)',
  },
  {
    key: 'BR407',
    name: 'DB BR 407 (Velaro D)',
    length: 200,
    brakePercentage: 155,
    maxSpeed: 320,
    category: 'PASS 1 (Internacional)',
  },
  {
    key: 'TGV',
    name: 'SNCF TGV Duplex (TVM)',
    length: 200,
    brakePercentage: 140,
    maxSpeed: 320,
    category: 'PASS 1 (Líneas Francesas)',
  },
];

export const StartOfMissionWizard: React.FC<StartOfMissionWizardProps> = ({ onComplete, isOpen }) => {
  const [step, setStep] = useState<WizardStep>('train_data');
  const [driverId, setDriverId] = useState('');
  const [trainNumber, setTrainNumber] = useState('');
  const [selectedPresetIndex, setSelectedPresetIndex] = useState(0);
  const [selectedLevel, setSelectedLevel] = useState<'N0' | 'N1' | 'STM'>('N1');
  const [blinkOn, setBlinkOn] = useState(true);

  // Parpadeo del botón START según norma ERA (500 ms)
  useEffect(() => {
    if (step !== 'start_ready') return;
    const interval = setInterval(() => setBlinkOn((v) => !v), 500);
    return () => clearInterval(interval);
  }, [step]);

  if (!isOpen) return null;

  const currentPreset = PRESET_TRAINS[selectedPresetIndex];

  // ── Manejo de teclado táctil para Driver ID ──────────────────────────────────
  const handleDriverIdDigit = (d: string) => {
    if (driverId.length < 8) setDriverId((prev) => prev + d);
  };
  const handleDriverIdBackspace = () => setDriverId((prev) => prev.slice(0, -1));
  const handleDriverIdClear = () => setDriverId('');
  const handleDriverIdConfirm = () => {
    if (!driverId.trim()) return;
    soundManager.playInfo();
    setStep('train_number');
  };

  // ── Manejo de teclado táctil para Train Number ───────────────────────────────
  const handleTrainNumberDigit = (d: string) => {
    if (trainNumber.length < 8) setTrainNumber((prev) => prev + d);
  };
  const handleTrainNumberBackspace = () => setTrainNumber((prev) => prev.slice(0, -1));
  const handleTrainNumberClear = () => setTrainNumber('');
  const handleTrainNumberConfirm = () => {
    if (!trainNumber.trim()) return;
    soundManager.playInfo();
    setStep('level');
  };

  // ── Confirmación de Datos de Tren ───────────────────────────────────────────
  const handleTrainDataConfirm = () => {
    soundManager.playClick();
    soundManager.playInfo();
    setStep('driver_id');
  };

  // ── Confirmación de Nivel ───────────────────────────────────────────────────
  const handleLevelConfirm = () => {
    soundManager.playClick();
    soundManager.playInfo();
    setStep('start_ready');
  };

  // ── Finalización de Misión (START) ──────────────────────────────────────────
  const handleStartMission = () => {
    soundManager.playClick();
    soundManager.playInfo();
    onComplete({
      driverId: driverId.trim() || '48201',
      trainNumber: trainNumber.trim() || '02140',
      trainKey: currentPreset.key,
      trainName: currentPreset.name,
      length: currentPreset.length,
      brakePercentage: currentPreset.brakePercentage,
      maxSpeed: currentPreset.maxSpeed,
      startLevel: selectedLevel,
    });
  };

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 900,
        backgroundColor: '#020b17',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'monospace',
        userSelect: 'none',
      }}
    >
      {/* Top Header Bar ERA */}
      <div
        style={{
          height: '36px',
          background: '#071c35',
          borderBottom: '2px solid #1c3d66',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 16px',
          color: '#ffffff',
          fontSize: '12px',
          fontWeight: 'bold',
          letterSpacing: '0.08em',
        }}
      >
        <span style={{ color: '#5ab2e6' }}>INICIO DE MISIÓN (START OF MISSION)</span>
        <div style={{ display: 'flex', gap: '8px', fontSize: '10px' }}>
          <span style={{ color: step === 'train_data' ? '#58a6ff' : '#6e7681' }}>1. COMPOSICIÓN</span>
          <span style={{ color: '#30363d' }}>›</span>
          <span style={{ color: step === 'driver_id' ? '#58a6ff' : '#6e7681' }}>2. DRIVER ID</span>
          <span style={{ color: '#30363d' }}>›</span>
          <span style={{ color: step === 'train_number' ? '#58a6ff' : '#6e7681' }}>3. Nº TREN</span>
          <span style={{ color: '#30363d' }}>›</span>
          <span style={{ color: step === 'level' ? '#58a6ff' : '#6e7681' }}>4. NIVEL</span>
          <span style={{ color: '#30363d' }}>›</span>
          <span style={{ color: step === 'start_ready' ? '#58a6ff' : '#6e7681' }}>5. START</span>
        </div>
      </div>

      {/* Main Body Area */}
      <div style={{ flex: 1, display: 'flex', padding: '16px', gap: '16px', overflow: 'hidden' }}>
        {/* =================================================================== */}
        {/* PASO 1: COMPOSICIÓN Y DATOS DE TREN (TRAIN DATA)                    */}
        {/* =================================================================== */}
        {step === 'train_data' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', maxWidth: '720px', margin: '0 auto' }}>
            <div style={{ fontSize: '14px', color: '#5ab2e6', fontWeight: 'bold', marginBottom: '4px' }}>
              PASO 1: SELECCIÓN DE COMPOSICIÓN (TRAIN DATA)
            </div>
            <p style={{ fontSize: '11px', color: '#8b949e', marginBottom: '14px' }}>
              Indique la composición y material rodante asignado. Los parámetros de masa frenada (λ), longitud y Vmax
              condicionarán la curva de frenado y el frenado de emergencia EBI:
            </p>

            {/* Presets Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', marginBottom: '14px' }}>
              {PRESET_TRAINS.map((preset, idx) => {
                const active = selectedPresetIndex === idx;
                return (
                  <div
                    key={idx}
                    onClick={() => {
                      soundManager.playClick();
                      setSelectedPresetIndex(idx);
                    }}
                    style={{
                      background: active ? '#0c2744' : '#041020',
                      border: active ? '2px solid #58a6ff' : '1px solid #1c3d66',
                      borderRadius: '6px',
                      padding: '10px 14px',
                      cursor: 'pointer',
                      transition: 'all 0.1s',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span style={{ fontWeight: 'bold', color: active ? '#ffffff' : '#c9d1d9', fontSize: '12px' }}>
                        {preset.name}
                      </span>
                      {active && <span style={{ color: '#3fb950', fontSize: '11px', fontWeight: 'bold' }}>✓ SELECCIONADO</span>}
                    </div>
                    <div style={{ fontSize: '10px', color: '#8b949e' }}>
                      Longitud: <span style={{ color: '#e6edf3' }}>{preset.length} m</span> | λ Freno:{' '}
                      <span style={{ color: '#e6edf3' }}>{preset.brakePercentage} %</span> | Vmax:{' '}
                      <span style={{ color: '#e6edf3' }}>{preset.maxSpeed} km/h</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Technical Parameters Table */}
            <div
              style={{
                background: '#030914',
                border: '1px solid #1c3d66',
                borderRadius: '6px',
                padding: '12px 16px',
                marginBottom: '16px',
                fontSize: '11px',
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '8px',
              }}
            >
              <div>
                <div style={{ color: '#8b949e', fontSize: '9px' }}>CATEGORÍA:</div>
                <div style={{ color: '#ffffff', fontWeight: 'bold' }}>{currentPreset.category}</div>
              </div>
              <div>
                <div style={{ color: '#8b949e', fontSize: '9px' }}>LONGITUD:</div>
                <div style={{ color: '#58a6ff', fontWeight: 'bold' }}>{currentPreset.length} metros</div>
              </div>
              <div>
                <div style={{ color: '#8b949e', fontSize: '9px' }}>% FRENO (λ):</div>
                <div style={{ color: '#3fb950', fontWeight: 'bold' }}>{currentPreset.brakePercentage} %</div>
              </div>
              <div>
                <div style={{ color: '#8b949e', fontSize: '9px' }}>VMAX TREN:</div>
                <div style={{ color: '#f0883e', fontWeight: 'bold' }}>{currentPreset.maxSpeed} km/h</div>
              </div>
            </div>

            {/* Navigation Button */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'auto' }}>
              <button
                onClick={handleTrainDataConfirm}
                style={{
                  background: '#1f6feb',
                  border: '1px solid #58a6ff',
                  color: '#ffffff',
                  padding: '10px 28px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  fontSize: '13px',
                }}
              >
                CONFIRMAR COMPOSICIÓN ›
              </button>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* PASO 2: DRIVER ID (NÚMERO DE MAQUINISTA)                            */}
        {/* =================================================================== */}
        {step === 'driver_id' && (
          <div style={{ flex: 1, display: 'flex', gap: '24px', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ maxWidth: '380px' }}>
              <div style={{ fontSize: '14px', color: '#5ab2e6', fontWeight: 'bold', marginBottom: '8px' }}>
                PASO 2: NÚMERO DE MAQUINISTA (DRIVER ID)
              </div>
              <p style={{ fontSize: '11px', color: '#8b949e', lineHeight: 1.5, marginBottom: '20px' }}>
                Introduzca su código identificador de maquinista mediante el teclado táctil ERA o su teclado numérico:
              </p>

              {/* Input Display Box */}
              <div
                style={{
                  background: '#030914',
                  border: '2px solid #58a6ff',
                  borderRadius: '6px',
                  padding: '12px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '12px',
                }}
              >
                <span style={{ fontSize: '11px', color: '#8b949e' }}>DRIVER ID:</span>
                <span style={{ fontSize: '26px', color: '#ffffff', fontWeight: 'bold', letterSpacing: '0.15em' }}>
                  {driverId || <span style={{ opacity: 0.3 }}>_</span>}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  onClick={() => {
                    soundManager.playClick();
                    setDriverId('48201');
                  }}
                  style={{
                    background: '#161b22',
                    border: '1px solid #30363d',
                    color: '#58a6ff',
                    padding: '6px 12px',
                    borderRadius: '4px',
                    fontSize: '10px',
                    cursor: 'pointer',
                  }}
                >
                  ⚡ Sugerencia: 48201
                </button>
                <span style={{ fontSize: '10px', color: '#6e7681' }}>Pulsa SÍ / ENTER para continuar</span>
              </div>
            </div>

            <EraKeypad
              onDigit={handleDriverIdDigit}
              onBackspace={handleDriverIdBackspace}
              onClear={handleDriverIdClear}
              onConfirm={handleDriverIdConfirm}
              onCancel={() => setStep('train_data')}
              confirmDisabled={!driverId.trim()}
            />
          </div>
        )}

        {/* =================================================================== */}
        {/* PASO 3: TRAIN RUNNING NUMBER (NÚMERO DE TREN)                       */}
        {/* =================================================================== */}
        {step === 'train_number' && (
          <div style={{ flex: 1, display: 'flex', gap: '24px', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ maxWidth: '380px' }}>
              <div style={{ fontSize: '14px', color: '#5ab2e6', fontWeight: 'bold', marginBottom: '8px' }}>
                PASO 3: NÚMERO DE TREN / CIRCULACIÓN
              </div>
              <p style={{ fontSize: '11px', color: '#8b949e', lineHeight: 1.5, marginBottom: '20px' }}>
                Introduzca el número de circulación del tren asignado para este trayecto (ej. 02140 para servicio comercial AVE):
              </p>

              {/* Input Display Box */}
              <div
                style={{
                  background: '#030914',
                  border: '2px solid #58a6ff',
                  borderRadius: '6px',
                  padding: '12px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '12px',
                }}
              >
                <span style={{ fontSize: '11px', color: '#8b949e' }}>Nº DE TREN:</span>
                <span style={{ fontSize: '26px', color: '#ffffff', fontWeight: 'bold', letterSpacing: '0.15em' }}>
                  {trainNumber || <span style={{ opacity: 0.3 }}>_</span>}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  onClick={() => {
                    soundManager.playClick();
                    setTrainNumber('02140');
                  }}
                  style={{
                    background: '#161b22',
                    border: '1px solid #30363d',
                    color: '#58a6ff',
                    padding: '6px 12px',
                    borderRadius: '4px',
                    fontSize: '10px',
                    cursor: 'pointer',
                  }}
                >
                  ⚡ Sugerencia: 02140
                </button>
                <span style={{ fontSize: '10px', color: '#6e7681' }}>Pulsa SÍ / ENTER para continuar</span>
              </div>
            </div>

            <EraKeypad
              onDigit={handleTrainNumberDigit}
              onBackspace={handleTrainNumberBackspace}
              onClear={handleTrainNumberClear}
              onConfirm={handleTrainNumberConfirm}
              onCancel={() => setStep('driver_id')}
              confirmDisabled={!trainNumber.trim()}
            />
          </div>
        )}

        {/* =================================================================== */}
        {/* PASO 4: SELECCIÓN DE NIVEL DE INICIO                                */}
        {/* =================================================================== */}
        {step === 'level' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', maxWidth: '720px', margin: '0 auto' }}>
            <div style={{ fontSize: '14px', color: '#5ab2e6', fontWeight: 'bold', marginBottom: '4px' }}>
              PASO 4: SELECCIÓN DE NIVEL DE SEÑALIZACIÓN (LEVEL)
            </div>
            <p style={{ fontSize: '11px', color: '#8b949e', marginBottom: '14px' }}>
              Indique en qué nivel de supervisión iniciará la marcha. Al iniciar en vía sin supervisión activa o en topera,
              se arranca normalmente en <strong style={{ color: '#58a6ff' }}>Nivel 0 (ASFA)</strong>:
            </p>

            {/* Levels List */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', marginBottom: '20px' }}>
              {[
                {
                  lvl: 'N0' as const,
                  title: 'Nivel 0 (ASFA / Convencional)',
                  desc: 'Recomendado al arrancar en estación o depósito. Circulación bajo ASFA y señales laterales.',
                  badge: 'RECOMENDADO',
                  icon: MODE_ICONS['LE_01'],
                },
                {
                  lvl: 'N1' as const,
                  title: 'Nivel 1 (ETCS L1 - Balisas)',
                  desc: 'Supervisión continua de velocidad y curvas ETCS en vía.',
                  badge: 'ETCS ACTIVO',
                  icon: MODE_ICONS['LE_03'],
                },
                {
                  lvl: 'STM' as const,
                  title: 'Nivel STM (Sistemas Nacionales)',
                  desc: 'Módulo de transmisión específica (LZB / ASFA digitalizado en cabina).',
                  badge: 'STM DIGITAL',
                  icon: MODE_ICONS['LE_02_10'],
                },
              ].map((item) => {
                const active = selectedLevel === item.lvl;
                return (
                  <div
                    key={item.lvl}
                    onClick={() => {
                      soundManager.playClick();
                      setSelectedLevel(item.lvl);
                    }}
                    style={{
                      background: active ? '#0c2744' : '#041020',
                      border: active ? '2px solid #58a6ff' : '1px solid #1c3d66',
                      borderRadius: '8px',
                      padding: '14px',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      transition: 'all 0.1s',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <span style={{ fontWeight: 'bold', color: active ? '#ffffff' : '#c9d1d9', fontSize: '13px' }}>
                          {item.title}
                        </span>
                        <span
                          style={{
                            fontSize: '9px',
                            fontWeight: 'bold',
                            padding: '2px 6px',
                            borderRadius: '3px',
                            background: active ? '#1f6feb' : '#161b22',
                            color: active ? '#ffffff' : '#8b949e',
                          }}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <p style={{ fontSize: '10px', color: '#8b949e', lineHeight: 1.4 }}>{item.desc}</p>
                    </div>

                    <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      {item.icon && <img src={item.icon} alt={item.title} style={{ height: '20px' }} />}
                      {active ? (
                        <span style={{ color: '#3fb950', fontSize: '11px', fontWeight: 'bold' }}>✓ SELECCIONADO</span>
                      ) : (
                        <span style={{ color: '#484f58', fontSize: '10px' }}>Clic para seleccionar</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Navigation Buttons */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 'auto' }}>
              <button
                onClick={() => {
                  soundManager.playClick();
                  setStep('train_number');
                }}
                style={{
                  background: '#161b22',
                  border: '1px solid #30363d',
                  color: '#c9d1d9',
                  padding: '10px 20px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                }}
              >
                ‹ VOLVER
              </button>
              <button
                onClick={handleLevelConfirm}
                style={{
                  background: '#1f6feb',
                  border: '1px solid #58a6ff',
                  color: '#ffffff',
                  padding: '10px 28px',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  fontSize: '13px',
                }}
              >
                VALIDAR NIVEL ›
              </button>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* PASO 5: RESUMEN Y BOTÓN START (PARPADEANTE)                         */}
        {/* =================================================================== */}
        {step === 'start_ready' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', maxWidth: '720px', margin: '0 auto', justifyContent: 'center' }}>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ fontSize: '18px', color: '#3fb950', fontWeight: 'bold', marginBottom: '6px' }}>
                ✓ DATOS VALIDADOS — LISTO PARA INICIAR MISIÓN
              </div>
              <p style={{ fontSize: '11px', color: '#8b949e' }}>
                Todos los parámetros de seguridad han sido registrados en el EVC. Pulse el botón START para poner la cabina
                en servicio.
              </p>
            </div>

            {/* Complete Mission Summary Box */}
            <div
              style={{
                background: '#041020',
                border: '1px solid #1c3d66',
                borderRadius: '8px',
                padding: '20px',
                marginBottom: '24px',
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '16px',
                fontSize: '12px',
              }}
            >
              <div>
                <span style={{ color: '#8b949e', fontSize: '10px' }}>MAQUINISTA (DRIVER ID):</span>
                <div style={{ color: '#ffffff', fontWeight: 'bold', fontSize: '16px' }}>{driverId || '48201'}</div>
              </div>
              <div>
                <span style={{ color: '#8b949e', fontSize: '10px' }}>NÚMERO DE TREN:</span>
                <div style={{ color: '#ffffff', fontWeight: 'bold', fontSize: '16px' }}>{trainNumber || '02140'}</div>
              </div>
              <div>
                <span style={{ color: '#8b949e', fontSize: '10px' }}>COMPOSICIÓN:</span>
                <div style={{ color: '#58a6ff', fontWeight: 'bold' }}>{currentPreset.name}</div>
                <div style={{ fontSize: '10px', color: '#8b949e' }}>
                  {currentPreset.length} m | λ = {currentPreset.brakePercentage}% | Vmax = {currentPreset.maxSpeed} km/h
                </div>
              </div>
              <div>
                <span style={{ color: '#8b949e', fontSize: '10px' }}>NIVEL OPERATIVO INICIAL:</span>
                <div style={{ color: '#3fb950', fontWeight: 'bold' }}>
                  {selectedLevel === 'N0'
                    ? 'Nivel 0 (ASFA / Línea Convencional)'
                    : selectedLevel === 'N1'
                    ? 'Nivel 1 (ETCS L1 - Balisas)'
                    : 'Nivel STM'}
                </div>
                <div style={{ fontSize: '10px', color: '#8b949e' }}>
                  Modo asignado: {selectedLevel === 'N0' ? 'N0 (ASFA)' : 'FS (Full Supervision)'}
                </div>
              </div>
            </div>

            {/* Action Bar with Yellow Flashing START Button */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 10px' }}>
              <button
                onClick={() => {
                  soundManager.playClick();
                  setStep('level');
                }}
                style={{
                  background: '#161b22',
                  border: '1px solid #30363d',
                  color: '#c9d1d9',
                  padding: '12px 24px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                }}
              >
                ‹ MODIFICAR DATOS
              </button>

              {/* The Official Flashing START Button */}
              <button
                onClick={handleStartMission}
                style={{
                  background: '#1f6feb',
                  border: blinkOn ? '3px solid #dfb100' : '3px solid #1f6feb',
                  boxShadow: blinkOn ? '0 0 18px rgba(223, 177, 0, 0.85)' : 'none',
                  color: '#ffffff',
                  padding: '16px 44px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  fontSize: '18px',
                  letterSpacing: '0.12em',
                  transition: 'border-color 0.1s, box-shadow 0.1s',
                }}
              >
                START / INICIAR
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
