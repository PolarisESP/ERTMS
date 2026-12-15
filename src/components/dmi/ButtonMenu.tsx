import React from 'react';
import { soundManager } from '../../utils/soundManager';

interface ButtonMenuProps {
  isMenuMode?: boolean;
  screen?: string;
  ackPending?: boolean;
  onAck?: () => void;
  onDelete?: () => void;
  onCloseMenu?: () => void;
  onEnter?: () => void;
  onF4Click?: () => void;
  f4Label?: string;
  onSettingsClick?: () => void;
  onScrollUp?: () => void;
  onScrollDown?: () => void;
}

export const ButtonMenu: React.FC<ButtonMenuProps> = ({
  isMenuMode = false,
  screen,
  ackPending = false,
  onAck,
  onDelete,
  onCloseMenu,
  onEnter,
  onF4Click,
  f4Label,
  onSettingsClick,
  onScrollUp,
  onScrollDown,
}) => {
  // =========================================================================
  // 1. MODO MENÚ / INTRODUCCIÓN DE DATOS (Fotos 5 y 6: Renfe / ERA DMI Real)
  // =========================================================================
  if (isMenuMode) {
    const showDel = screen === 'driver_id' || screen === 'train_number';
    const showEnter =
      screen === 'driver_id' ||
      screen === 'train_number' ||
      screen === 'level' ||
      screen === 'train_data' ||
      screen === 'main_menu';
    const showWrench = screen === 'driver_id' || screen === 'train_number';

    const menuButtons = [
      { id: 'f1', label: showDel ? 'Del' : '', onClick: showDel ? onDelete : undefined },
      { id: 'f2', label: '✕', onClick: onCloseMenu },
      { id: 'f3', label: '', onClick: undefined },
      { id: 'f4', label: f4Label || '', onClick: onF4Click },
      { id: 'f5', isSettings: showWrench, onClick: showWrench ? onSettingsClick : undefined },
      { id: 'f6', isEnter: showEnter, onClick: showEnter ? onEnter : undefined },
    ];

    return (
      <div className="relative h-full w-20">
        <div className="flex flex-col h-full w-full bg-[#031122] border-l border-[#1c232d]">
          {menuButtons.map((btn, i) => (
            <button
              key={i}
              onClick={() => {
                if (btn.onClick) {
                  soundManager.playClick();
                  btn.onClick();
                }
              }}
              className="flex-1 w-full border-b border-[#1c232d] flex items-center justify-center active:bg-[#111827] transition-colors"
              style={{ background: 'transparent' }}
            >
              <div className="flex flex-col items-center justify-center">
                {btn.isSettings && (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                  </svg>
                )}

                {btn.isEnter && (
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="9 10 4 15 9 20" />
                    <path d="M20 4v7a4 4 0 0 1-4 4H4" />
                  </svg>
                )}

                {!btn.isSettings && !btn.isEnter && btn.label && (
                  <span
                    className={`font-bold text-center whitespace-pre-line leading-tight ${
                      btn.label === 'Del'
                        ? 'text-white text-[13px] font-mono'
                        : btn.label === '✕'
                        ? 'text-white text-[17px] font-mono'
                        : 'text-white text-[10px]'
                    }`}
                  >
                    {btn.label}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. MODO CONDUCCIÓN NORMAL (Fotos 4 y 5 de SimRail / Cabina real)
  // F1..F3: vacíos
  // F4: ▲ flecha arriba
  // F5: ▼ flecha abajo
  // F6: vacío
  // F7: Botón [ Ack ] en amarillo cuando hay reconocimiento pendiente (Foto 4)
  // =========================================================================
  return (
    <div className="relative h-full w-20">
      <div className="flex flex-col h-full w-full bg-[#031122] border-l border-[#1c232d]">
        {/* F1, F2, F3: Ranuras vacías de la columna F */}
        <div className="flex-1 w-full border-b border-[#1c232d]" />
        <div className="flex-1 w-full border-b border-[#1c232d]" />
        <div className="flex-1 w-full border-b border-[#1c232d]" />

        {/* F4: Scroll Up ▲ */}
        <button
          onClick={() => { soundManager.playClick(); onScrollUp?.(); }}
          className="flex-1 w-full border-b border-[#1c232d] flex items-center justify-center active:bg-[#111827]"
        >
          <div style={{ width: 0, height: 0, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderBottom: '8px solid #c8d8f0' }} />
        </button>

        {/* F5: Scroll Down ▼ */}
        <button
          onClick={() => { soundManager.playClick(); onScrollDown?.(); }}
          className="flex-1 w-full border-b border-[#1c232d] flex items-center justify-center active:bg-[#111827]"
        >
          <div style={{ width: 0, height: 0, borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderTop: '8px solid #c8d8f0' }} />
        </button>

        {/* F6: Ranura vacía */}
        <div className="flex-1 w-full border-b border-[#1c232d]" />

        {/* F7: Botón Ack reglamentario (Foto 4 de SimRail) */}
        <div className="flex-1 w-full border-b border-[#1c232d] flex items-center justify-center p-1">
          {ackPending ? (
            <button
              onClick={() => {
                soundManager.playClick();
                onAck?.();
              }}
              style={{
                width: '100%',
                height: '100%',
                background: '#1a1805',
                border: '2px solid #dfb100',
                borderRadius: '0px',
                color: '#dfb100',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '14px',
                fontFamily: 'monospace',
                boxShadow: '0 0 10px rgba(223, 177, 0, 0.6)',
              }}
            >
              Ack
            </button>
          ) : (
            <div style={{ width: '100%', height: '100%' }} />
          )}
        </div>
      </div>
    </div>
  );
};
