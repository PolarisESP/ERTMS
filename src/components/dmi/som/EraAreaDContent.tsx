import React, { useEffect, useState } from 'react';
import { soundManager } from '../../../utils/soundManager';
import { TrainKey } from '../../../hooks/useActiveTrainData';

export type EraDmiScreen =
  | 'planning'
  | 'driver_id'
  | 'level'
  | 'main_menu'
  | 'train_data'
  | 'validate_train_data'
  | 'train_number'
  | 'data_view';

export interface MissionData {
  driverId: string;
  trainNumber: string;
  trainKey: TrainKey;
  trainName: string;
  length: number;
  brakePercentage: number;
  maxSpeed: number;
  startLevel: 'N0' | 'N1' | 'STM';
  validatedTrainData?: boolean;
  levelConfirmed?: boolean;
}

export const PRESET_TRAINS: {
  key: TrainKey;
  name: string;
  shortName: string;
  length: number;
  brakePercentage: number;
  maxSpeed: number;
  category: string;
}[] = [
  {
    key: 'S103',
    name: 'Renfe S-103 Simple',
    shortName: 'S-103 Simple',
    length: 200,
    brakePercentage: 150,
    maxSpeed: 300,
    category: 'PASS 1 (Alta Velocidad)',
  },
  {
    key: 'S103',
    name: 'Renfe S-103 Doble Composición',
    shortName: 'S-103 Doble',
    length: 400,
    brakePercentage: 145,
    maxSpeed: 300,
    category: 'PASS 1 (Doble Composición)',
  },
  {
    key: 'BR407',
    name: 'DB BR 407 (Velaro D)',
    shortName: 'DB BR 407',
    length: 200,
    brakePercentage: 155,
    maxSpeed: 320,
    category: 'PASS 1 (Internacional)',
  },
  {
    key: 'TGV',
    name: 'SNCF TGV Duplex (TVM)',
    shortName: 'TGV Duplex',
    length: 200,
    brakePercentage: 140,
    maxSpeed: 320,
    category: 'PASS 1 (Líneas Francesas)',
  },
  {
    key: '453',
    name: 'Renfe 453 / Stadler FLIRT 3',
    shortName: 'Renfe 453',
    length: 106,
    brakePercentage: 145,
    maxSpeed: 160,
    category: 'PASS 2 (Cercanías / Regional)',
  },
  {
    key: 'CIVIA',
    name: 'Renfe Civia (463/464/465)',
    shortName: 'Renfe Civia',
    length: 98,
    brakePercentage: 140,
    maxSpeed: 120,
    category: 'PASS 2 (Cercanías ASFA)',
  },
  {
    key: '447',
    name: 'Renfe UT 447 (ASFA)',
    shortName: 'Renfe 447',
    length: 76,
    brakePercentage: 140,
    maxSpeed: 120,
    category: 'PASS 2 (Cercanías / MD)',
  },
  { key: 'S100', name: 'Renfe S-100', shortName: 'S-100', length: 200,
    brakePercentage: 150, maxSpeed: 300, category: 'PASS 1 (Alta Velocidad)' },
  { key: 'S102', name: 'Renfe S-102', shortName: 'S-102', length: 200,
    brakePercentage: 150, maxSpeed: 330, category: 'PASS 1 (Alta Velocidad)' },
  { key: 'S112', name: 'Renfe S-112', shortName: 'S-112', length: 200,
    brakePercentage: 150, maxSpeed: 330, category: 'PASS 1 (Alta Velocidad)' },
  { key: 'S130', name: 'Renfe S-130', shortName: 'S-130', length: 184,
    brakePercentage: 150, maxSpeed: 250, category: 'PASS 1 (Alta Velocidad)' },
];

interface EraAreaDContentProps {
  screen: EraDmiScreen;
  missionData: MissionData;
  overrideActive: boolean;
  detectedLzb?: boolean;
  missionCompleted?: boolean;
  onSelectScreen: (s: EraDmiScreen) => void;
  onUpdateMission: (updated: Partial<MissionData>) => void;
  onStartMission: () => void;
  onToggleOverride: () => void;
  onRequestRadioRebase?: () => void;
  onOpenSettings?: () => void;
  onScrollUp?: () => void;
  onScrollDown?: () => void;
}

const KEYPAD_NUMS_IMAGE1 = [
  { num: '1', sub: '' },
  { num: '2', sub: 'abc' },
  { num: '3', sub: 'def' },
  { num: '4', sub: 'ghi' },
  { num: '5', sub: 'jkl' },
  { num: '6', sub: 'mno' },
  { num: '7', sub: 'pqrs' },
  { num: '8', sub: 'tuv' },
  { num: '9', sub: 'wxyz' },
  { num: 'DEL', sub: '' },
  { num: '0', sub: '' },
  { num: '↵', sub: '' },
];

const KEYPAD_NUMS_IMAGE6 = [
  { num: '1' },
  { num: '2' },
  { num: '3' },
  { num: '4' },
  { num: '5' },
  { num: '6' },
  { num: '7' },
  { num: '8' },
  { num: '9' },
  { num: 'DEL' },
  { num: '0' },
  { num: '↵' },
];

export const EraAreaDContent: React.FC<EraAreaDContentProps> = ({
  screen,
  missionData,
  overrideActive,
  missionCompleted,
  onSelectScreen,
  onUpdateMission,
  onStartMission,
  onToggleOverride,
  onRequestRadioRebase,
  onOpenSettings,
  onScrollUp,
  onScrollDown,
}) => {
  const [selectedTrainIndex, setSelectedTrainIndex] = useState(0);

  // Físicas del teclado de PC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (screen === 'driver_id') {
        if (e.key >= '0' && e.key <= '9') {
          soundManager.playClick();
          if (missionData.driverId.length < 8) {
            onUpdateMission({ driverId: missionData.driverId + e.key });
          }
        } else if (e.key === 'Backspace') {
          soundManager.playClick();
          onUpdateMission({ driverId: missionData.driverId.slice(0, -1) });
        } else if (e.key === 'Enter') {
          soundManager.playClick();
          if (missionData.driverId) onSelectScreen('train_number');
        } else if (e.key === 'Escape') {
          soundManager.playClick();
          onUpdateMission({ driverId: '' });
        }
      } else if (screen === 'train_data') {
        if (e.key === 'Enter') {
          soundManager.playClick();
          onSelectScreen('validate_train_data');
        } else if (e.key === 'Escape') {
          soundManager.playClick();
          onSelectScreen('train_number');
        }
      } else if (screen === 'validate_train_data') {
        if (e.key === 'Enter' || e.key === 'y' || e.key === 'Y') {
          soundManager.playClick();
          onUpdateMission({ validatedTrainData: true });
          onSelectScreen('level');
        } else if (e.key === 'Escape' || e.key === 'n' || e.key === 'N') {
          soundManager.playClick();
          onSelectScreen('train_data');
        }
      } else if (screen === 'train_number') {
        if (e.key >= '0' && e.key <= '9') {
          soundManager.playClick();
          if (missionData.trainNumber.length < 8) {
            onUpdateMission({ trainNumber: missionData.trainNumber + e.key });
          }
        } else if (e.key === 'Backspace') {
          soundManager.playClick();
          onUpdateMission({ trainNumber: missionData.trainNumber.slice(0, -1) });
        } else if (e.key === 'Enter') {
          soundManager.playClick();
          if (missionData.trainNumber) onSelectScreen('train_data');
        } else if (e.key === 'Escape') {
          soundManager.playClick();
          onSelectScreen('driver_id');
        }
      } else if (screen === 'level') {
        if (e.key === '0') {
          soundManager.playClick();
          onUpdateMission({ startLevel: 'N0' });
          onSelectScreen('main_menu');
        } else if (e.key === '1') {
          soundManager.playClick();
          onUpdateMission({ startLevel: 'N1' });
          onSelectScreen('main_menu');
        } else if (e.key === 'Escape') {
          soundManager.playClick();
          onSelectScreen('train_number');
        }
      } else if (screen === 'main_menu') {
        if (e.key === 'Enter') {
          soundManager.playClick();
          if (canStart) {
            onStartMission();
          }
        } else if (e.key === 'Escape') {
          soundManager.playClick();
          if (missionCompleted) onSelectScreen('planning');
          else onSelectScreen('level');
        }
      } else if (screen === 'data_view') {
        if (e.key === 'Escape' || e.key === 'Enter') {
          soundManager.playClick();
          onSelectScreen('planning');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [screen, missionData, missionCompleted, onUpdateMission, onSelectScreen, onStartMission]);

  if (screen === 'planning') return null;

  const canStart = Boolean(
    missionData.driverId && missionData.trainNumber && missionData.validatedTrainData &&
    missionData.levelConfirmed
  );

  // Botón vertical de flechas Up / Down (idéntico a todas las imágenes del usuario)
  const formatLevelLabel = (lvl: MissionData['startLevel']) =>
    lvl === 'N0' ? 'Level 0 ASFA' : lvl === 'STM' ? 'Level STM' : `Level ${lvl.replace('N', '')}`;

  const renderNavArrows = () => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '42px',
        height: '64px',
        border: '1px solid #0c2647',
        background: '#04172e',
      }}
    >
      <button
        onClick={() => {
          soundManager.playClick();
          onScrollUp?.();
        }}
        style={{
          flex: 1,
          background: 'transparent',
          border: 'none',
          borderBottom: '1px solid #0c2647',
          color: '#8b949e',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 0,
        }}
      >
        <span style={{ fontSize: '12px', color: '#8899aa' }}>▲</span>
      </button>
      <button
        onClick={() => {
          soundManager.playClick();
          onScrollDown?.();
        }}
        style={{
          flex: 1,
          background: 'transparent',
          border: 'none',
          color: '#8b949e',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 0,
        }}
      >
        <span style={{ fontSize: '12px', color: '#8899aa' }}>▼</span>
      </button>
    </div>
  );

  // Botón de cancelar/cerrar [ ✕ ]
  const renderCancelBtn = (onClick?: () => void) => (
    <button
      onClick={() => {
        soundManager.playClick();
        if (onClick) onClick();
      }}
      style={{
        width: '74px',
        height: '64px',
        background: '#04172e',
        border: '1px solid #0c2647',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
      }}
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </svg>
    </button>
  );

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 50,
        background: '#031122',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'sans-serif',
        userSelect: 'none',
        boxSizing: 'border-box',
      }}
    >
      {/* =================================================================== */}
      {/* 1. DRIVER ID (IMAGEN 1)                                             */}
      {/* =================================================================== */}
      {screen === 'driver_id' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '0' }}>
          <div style={{ height: '32px', display: 'flex', alignItems: 'center', padding: '0 8px', color: '#ffffff', fontSize: '15px' }}>
            Driver ID
          </div>

          {/* Caja gris de entrada */}
          <div
            style={{
              width: '100%',
              height: '44px',
              background: '#8c9298',
              display: 'flex',
              alignItems: 'center',
              padding: '0 12px',
              boxSizing: 'border-box',
            }}
          >
            <span style={{ fontSize: '22px', fontWeight: 'bold', fontFamily: 'monospace', color: '#000000', letterSpacing: '0.08em' }}>
              {missionData.driverId || <span style={{ opacity: 0.5 }}>_</span>}
            </span>
          </div>

          {/* Espacio intermedio y Keypad 3x4 en la parte inferior derecha */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'flex-end' }}>
            <div style={{ width: '270px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1px', background: '#0c2647', border: '1px solid #0c2647' }}>
              {KEYPAD_NUMS_IMAGE1.map((k) => (
                <button
                  key={k.num}
                  onClick={() => {
                    soundManager.playClick();
                    if (k.num === 'DEL') {
                      onUpdateMission({ driverId: missionData.driverId.slice(0, -1) });
                    } else if (k.num === '.' || k.num === '↵') {
                      if (missionData.driverId) onSelectScreen('train_number');
                    } else {
                      if (missionData.driverId.length < 8) {
                        onUpdateMission({ driverId: missionData.driverId + k.num });
                      }
                    }
                  }}
                  style={{
                    height: '50px',
                    background: '#04172e',
                    border: 'none',
                    color: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ fontSize: k.num === 'DEL' ? '14px' : '20px', fontWeight: 'bold', lineHeight: 1 }}>
                    {k.num}
                  </span>
                  {k.sub && (
                    <span style={{ fontSize: '9px', color: '#8899aa', marginTop: '2px', lineHeight: 1 }}>
                      {k.sub}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Barra inferior: Flechas [▲/▼], [✕], [TRN], [🔧] */}
          <div style={{ height: '64px', display: 'flex', alignItems: 'center', gap: '2px', borderTop: '1px solid #0c2647' }}>
            {renderNavArrows()}
            {renderCancelBtn(() => onUpdateMission({ driverId: '' }))}

            <div style={{ flex: 1 }} />

            <button
              onClick={() => {
                soundManager.playClick();
                if (missionData.driverId) onSelectScreen('train_number');
              }}
              style={{
                width: '88px',
                height: '64px',
                background: '#04172e',
                border: '1px solid #0c2647',
                color: '#ffffff',
                fontSize: '15px',
                fontWeight: 'bold',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              TRN
            </button>

            <button
              onClick={() => {
                soundManager.playClick();
                onOpenSettings?.();
              }}
              style={{
                width: '88px',
                height: '64px',
                background: '#04172e',
                border: '1px solid #0c2647',
                color: '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 2. LEVEL (IMAGEN 2)                                                 */}
      {/* =================================================================== */}
      {screen === 'level' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: '32px', display: 'flex', alignItems: 'center', padding: '0 8px', color: '#ffffff', fontSize: '15px' }}>
            Level
          </div>

          <div style={{ width: '100%', height: '44px', background: '#8c9298', display: 'flex', alignItems: 'center', padding: '0 12px', boxSizing: 'border-box' }}>
            <span style={{ fontSize: '20px', fontWeight: 'bold', fontFamily: 'monospace', color: '#000000' }}>
              {missionData.startLevel ? formatLevelLabel(missionData.startLevel) : <span style={{ opacity: 0.5 }}>_</span>}
            </span>
          </div>

          {/* Botones de selección de nivel oficiales ERA */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', padding: '0 8px', gap: '6px' }}>
            {[
              { id: 'N0', label: 'Level 0 ASFA' },
              { id: 'N1', label: 'Level 1' },
              { id: 'STM', label: 'Level STM' },
            ].map((lvl) => (
              <button
                key={lvl.id}
                onClick={() => {
                  soundManager.playClick();
                  onUpdateMission({ startLevel: lvl.id as MissionData['startLevel'] });
                  onSelectScreen('main_menu');
                }}
                style={{
                  flex: 1,
                  height: '46px',
                  background: missionData.startLevel === lvl.id ? '#0e2c54' : '#04172e',
                  border: `1px solid ${missionData.startLevel === lvl.id ? '#58a6ff' : '#0c2647'}`,
                  color: '#ffffff',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  lineHeight: 1.15,
                  textAlign: 'center',
                  padding: '0 4px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {lvl.label}
              </button>
            ))}
          </div>

          {/* Barra inferior: [▲/▼], [✕] */}
          <div style={{ height: '64px', display: 'flex', alignItems: 'center', gap: '2px', borderTop: '1px solid #0c2647' }}>
            {renderNavArrows()}
            {renderCancelBtn(() => onSelectScreen('train_number'))}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. MAIN MENU (IMAGEN 3 E IMAGEN 7)                                  */}
      {/* =================================================================== */}
      {screen === 'main_menu' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: '32px', display: 'flex', alignItems: 'center', padding: '0 8px', color: '#ffffff', fontSize: '15px' }}>
            Main
          </div>

          {/* Grid de 2 columnas x 5 filas exacto a las Imágenes 3 y 7 */}
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gridTemplateRows: 'repeat(5, 1fr)', gap: '1px', background: '#0c2647', border: '1px solid #0c2647' }}>
            {/* Fila 1 */}
            <button
              disabled={!canStart}
              onClick={() => {
                soundManager.playClick();
                onStartMission();
              }}
              style={{
                background: canStart ? '#04172e' : '#020b17',
                border: canStart ? '1px solid #1a4971' : 'none',
                color: canStart ? '#ffffff' : '#4b5563',
                fontSize: '15px',
                fontWeight: 'bold',
                cursor: canStart ? 'pointer' : 'default',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Start
            </button>

            <button
              onClick={() => {
                soundManager.playClick();
                onSelectScreen('driver_id');
              }}
              style={{
                background: '#04172e',
                border: 'none',
                color: '#ffffff',
                fontSize: '15px',
                fontWeight: 'bold',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Driver ID
            </button>

            {/* Fila 2 */}
            <button
              onClick={() => {
                soundManager.playClick();
                onSelectScreen('train_data');
              }}
              style={{
                background: '#04172e',
                border: 'none',
                color: '#ffffff',
                fontSize: '15px',
                fontWeight: 'bold',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Train Data
            </button>

            <div style={{ background: '#020e1c' }} />

            {/* Fila 3 */}
            <button
              onClick={() => {
                soundManager.playClick();
                onSelectScreen('level');
              }}
              style={{
                background: '#04172e',
                border: 'none',
                color: '#ffffff',
                fontSize: '15px',
                fontWeight: 'bold',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Level
            </button>

            <button
              onClick={() => {
                soundManager.playClick();
                onSelectScreen('train_number');
              }}
              style={{
                background: '#04172e',
                border: 'none',
                color: '#ffffff',
                fontSize: '14px',
                fontWeight: 'bold',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
              }}
            >
              Train running number
            </button>

            {/* Fila 4 */}
            <button
              onClick={() => {
                soundManager.playClick();
                onToggleOverride();
              }}
              style={{
                background: '#04172e',
                border: 'none',
                color: overrideActive ? '#f85149' : '#ffffff',
                fontSize: '15px',
                fontWeight: 'bold',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Shunting
            </button>

            <div
              style={{
                background: '#04172e',
                color: '#3b4859',
                fontSize: '15px',
                fontWeight: 'bold',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Non-Leading
            </div>

            {/* Fila 5 */}
            <div
              style={{
                background: '#04172e',
                color: '#3b4859',
                fontSize: '14px',
                fontWeight: 'bold',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Maintain shunting
            </div>

            <button
              onClick={() => {
                soundManager.playClick();
                onRequestRadioRebase?.();
              }}
              title="Solicitar rebase / autorización al Puesto de Mando (envía TAB a RailWorks)"
              style={{
                background: '#04172e',
                border: 'none',
                color: '#ffffff',
                fontSize: '15px',
                fontWeight: 'bold',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Radio · Rebase
            </button>
          </div>

          {/* Barra inferior: [▲/▼], [✕] */}
          <div style={{ height: '64px', display: 'flex', alignItems: 'center', gap: '2px', borderTop: '1px solid #0c2647' }}>
            {renderNavArrows()}
            {renderCancelBtn(() => {
              if (missionCompleted) onSelectScreen('planning');
              else onSelectScreen('level');
            })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. TRAIN DATA (IMAGEN 4)                                            */}
      {/* =================================================================== */}
      {screen === 'train_data' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: '32px', display: 'flex', alignItems: 'center', padding: '0 8px', color: '#ffffff', fontSize: '15px' }}>
            Train Data
          </div>

          <div style={{ width: '100%', height: '44px', background: '#8c9298', display: 'flex', alignItems: 'center', padding: '0 12px', boxSizing: 'border-box' }}>
            <span style={{ fontSize: '16px', fontWeight: 'bold', fontFamily: 'monospace', color: '#000000' }}>
              {missionData.trainName ? missionData.trainName : <span style={{ opacity: 0.5 }}>_</span>}
            </span>
          </div>

          {/* Botones de trenes existentes (Regla: "LOS TRENES NO LOS CAMBIES") */}
          <div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gridAutoRows: 'minmax(44px, 1fr)', alignContent: 'center', padding: '8px 4px', gap: '4px', overflow: 'hidden' }}>
            {PRESET_TRAINS.map((preset, idx) => {
              const activePresetIdx = PRESET_TRAINS.findIndex(p => p.name === missionData.trainName);
              const isSelected = activePresetIdx >= 0 ? activePresetIdx === idx : selectedTrainIndex === idx;
              return (
                <button
                  key={idx}
                  onClick={() => {
                    soundManager.playClick();
                    setSelectedTrainIndex(idx);
                    onUpdateMission({
                      trainKey: preset.key,
                      trainName: preset.name,
                      length: preset.length,
                      brakePercentage: preset.brakePercentage,
                      maxSpeed: preset.maxSpeed,
                    });
                  }}
                  style={{
                    minWidth: 0,
                    width: '100%',
                    height: '100%',
                    background: isSelected ? '#0e2c54' : '#04172e',
                    border: `1px solid ${isSelected ? '#58a6ff' : '#0c2647'}`,
                    color: '#ffffff',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    padding: '0 3px',
                    whiteSpace: 'normal',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {preset.shortName}
                </button>
              );
            })}
          </div>

          {/* Barra inferior: [▲/▼], [✕], y en la esquina derecha [Enter data] */}
          <div style={{ height: '64px', display: 'flex', alignItems: 'center', gap: '2px', borderTop: '1px solid #0c2647' }}>
            {renderNavArrows()}
            {renderCancelBtn(() => onSelectScreen('driver_id'))}

            <div style={{ flex: 1 }} />

            <button
              onClick={() => {
                soundManager.playClick();
                onSelectScreen('validate_train_data');
              }}
              style={{
                width: '88px',
                height: '64px',
                background: '#04172e',
                border: '1px solid #0c2647',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 'bold',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1.2,
              }}
            >
              <span>Enter</span>
              <span>data</span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 5. VALIDATE TRAIN DATA (IMAGEN 5)                                   */}
      {/* =================================================================== */}
      {screen === 'validate_train_data' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          {/* Cabecera negra con "Validate train data" y cuadro gris "Yes" a la derecha */}
          <div style={{ height: '36px', background: '#000000', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 0 0 12px' }}>
            <span style={{ color: '#ffffff', fontSize: '15px', fontWeight: 'bold' }}>
              Validate train data
            </span>
            <div style={{ width: '130px', height: '36px', background: '#8c9298', display: 'flex', alignItems: 'center', padding: '0 12px' }}>
              <span style={{ color: '#000000', fontSize: '14px', fontWeight: 'bold' }}>Yes</span>
            </div>
          </div>

          {/* Cuerpo central: "Train type <Nombre>" */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 32px' }}>
            <div style={{ fontSize: '16px', color: '#ffffff', letterSpacing: '0.04em' }}>
              <span style={{ color: '#c8daf0', marginRight: '16px' }}>Train type</span>
              <span style={{ fontWeight: 'bold' }}>{missionData.trainName || '465_1UT'}</span>
            </div>

            {/* Botones [No] y [Yes] a la derecha */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '60px' }}>
              <button
                onClick={() => {
                  soundManager.playClick();
                  onSelectScreen('train_data');
                }}
                style={{
                  width: '90px',
                  height: '46px',
                  background: '#04172e',
                  border: '1px solid #0c2647',
                  color: '#ffffff',
                  fontSize: '15px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                No
              </button>

              <button
                onClick={() => {
                  soundManager.playClick();
                  onUpdateMission({ validatedTrainData: true });
                  onSelectScreen('level');
                }}
                style={{
                  width: '90px',
                  height: '46px',
                  background: '#04172e',
                  border: '1px solid #0c2647',
                  color: '#ffffff',
                  fontSize: '15px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                Yes
              </button>
            </div>
          </div>

          {/* Barra inferior: [✕] centrado */}
          <div style={{ height: '64px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderTop: '1px solid #0c2647' }}>
            {renderCancelBtn(() => onSelectScreen('train_data'))}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 6. TRAIN RUNNING NUMBER (IMAGEN 6)                                  */}
      {/* =================================================================== */}
      {screen === 'train_number' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: '32px', display: 'flex', alignItems: 'center', padding: '0 8px', color: '#ffffff', fontSize: '15px' }}>
            Train running number
          </div>

          <div style={{ width: '100%', height: '44px', background: '#8c9298', display: 'flex', alignItems: 'center', padding: '0 12px', boxSizing: 'border-box' }}>
            <span style={{ fontSize: '22px', fontWeight: 'bold', fontFamily: 'monospace', color: '#000000', letterSpacing: '0.08em' }}>
              {missionData.trainNumber || <span style={{ opacity: 0.5 }}>_</span>}
            </span>
          </div>

          {/* Keypad 3x4 inferior derecho */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'flex-end' }}>
            <div style={{ width: '270px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1px', background: '#0c2647', border: '1px solid #0c2647' }}>
              {KEYPAD_NUMS_IMAGE6.map((k) => (
                <button
                  key={k.num}
                  onClick={() => {
                    soundManager.playClick();
                    if (k.num === 'DEL') {
                      onUpdateMission({ trainNumber: missionData.trainNumber.slice(0, -1) });
                    } else if (k.num === '.' || k.num === '↵') {
                      if (missionData.trainNumber) onSelectScreen('train_data');
                    } else {
                      if (missionData.trainNumber.length < 8) {
                        onUpdateMission({ trainNumber: missionData.trainNumber + k.num });
                      }
                    }
                  }}
                  style={{
                    height: '50px',
                    background: '#04172e',
                    border: 'none',
                    color: '#ffffff',
                    fontSize: k.num === 'DEL' ? '14px' : '20px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {k.num}
                </button>
              ))}
            </div>
          </div>

          {/* Barra inferior: [▲/▼], [✕] */}
          <div style={{ height: '64px', display: 'flex', alignItems: 'center', gap: '2px', borderTop: '1px solid #0c2647' }}>
            {renderNavArrows()}
            {renderCancelBtn(() => onSelectScreen('driver_id'))}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 7. VISTA DE DATOS (DATA VIEW)                                       */}
      {/* =================================================================== */}
      {screen === 'data_view' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ height: '32px', display: 'flex', alignItems: 'center', padding: '0 12px', color: '#ffffff', fontSize: '15px' }}>
            Data view
          </div>

          <div style={{ flex: 1, padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12px', color: '#c8daf0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #0c2647', paddingBottom: '6px' }}>
              <span>Driver ID:</span>
              <span style={{ color: '#ffffff', fontWeight: 'bold' }}>{missionData.driverId || '—'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #0c2647', paddingBottom: '6px' }}>
              <span>Train running number:</span>
              <span style={{ color: '#ffffff', fontWeight: 'bold' }}>{missionData.trainNumber || '—'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #0c2647', paddingBottom: '6px' }}>
              <span>Train data:</span>
              <span style={{ color: '#ffffff', fontWeight: 'bold' }}>{missionData.trainName}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #0c2647', paddingBottom: '6px' }}>
              <span>Length / Brake %:</span>
              <span style={{ color: '#ffffff', fontWeight: 'bold' }}>{missionData.length} m / {missionData.brakePercentage}%</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #0c2647', paddingBottom: '6px' }}>
              <span>Level:</span>
              <span style={{ color: '#dfb100', fontWeight: 'bold' }}>{formatLevelLabel(missionData.startLevel)}</span>
            </div>
          </div>

          <div style={{ height: '64px', display: 'flex', alignItems: 'center', gap: '2px', borderTop: '1px solid #0c2647' }}>
            {renderNavArrows()}
            {renderCancelBtn(() => onSelectScreen('planning'))}
          </div>
        </div>
      )}
    </div>
  );
};
