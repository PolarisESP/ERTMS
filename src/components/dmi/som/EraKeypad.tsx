import React from 'react';
import { soundManager } from '../../../utils/soundManager';

interface EraKeypadProps {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  confirmDisabled?: boolean;
}

export const EraKeypad: React.FC<EraKeypadProps> = ({
  onDigit,
  onBackspace,
  onClear,
  onConfirm,
  onCancel,
  confirmDisabled = false,
}) => {
  const handleKey = (digit: string) => {
    soundManager.playClick();
    onDigit(digit);
  };

  const handleBs = () => {
    soundManager.playClick();
    onBackspace();
  };

  const handleClr = () => {
    soundManager.playClick();
    onClear();
  };

  const handleConf = () => {
    if (confirmDisabled) return;
    soundManager.playClick();
    onConfirm();
  };

  const handleCanc = () => {
    soundManager.playClick();
    onCancel();
  };

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleKey(e.key);
      } else if (e.key === 'Backspace') {
        handleBs();
      } else if (e.key === 'Enter') {
        if (!confirmDisabled) handleConf();
      } else if (e.key === 'Escape') {
        handleCanc();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDisabled, onDigit, onBackspace, onConfirm, onCancel]); // eslint-disable-line

  const keyStyle: React.CSSProperties = {
    background: '#09213d',
    border: '1px solid #1c3d66',
    color: '#ffffff',
    fontSize: '20px',
    fontWeight: 'bold',
    fontFamily: 'monospace',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    borderRadius: '4px',
    height: '50px',
    userSelect: 'none',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)',
    transition: 'background 0.1s, transform 0.05s',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '220px' }}>
      {/* 3x3 Grid (1 to 9) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => (
          <button
            key={k}
            onClick={() => handleKey(k)}
            style={keyStyle}
            onMouseDown={(e) => (e.currentTarget.style.background = '#278ad6')}
            onMouseUp={(e) => (e.currentTarget.style.background = '#09213d')}
          >
            {k}
          </button>
        ))}
      </div>

      {/* Row 4: C, 0, Backspace */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
        <button
          onClick={handleClr}
          style={{ ...keyStyle, background: '#182b42', color: '#ff7b72', fontSize: '16px' }}
          title="Borrar todo"
        >
          C
        </button>
        <button
          onClick={() => handleKey('0')}
          style={keyStyle}
          onMouseDown={(e) => (e.currentTarget.style.background = '#278ad6')}
          onMouseUp={(e) => (e.currentTarget.style.background = '#09213d')}
        >
          0
        </button>
        <button
          onClick={handleBs}
          style={{ ...keyStyle, background: '#182b42', color: '#73c5fa', fontSize: '18px' }}
          title="Retroceso"
        >
          ⌫
        </button>
      </div>

      {/* Row 5: Cancel & Enter */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '6px', marginTop: '2px' }}>
        <button
          onClick={handleCanc}
          style={{
            ...keyStyle,
            background: '#2d141b',
            border: '1px solid #73222e',
            color: '#f85149',
            fontSize: '14px',
          }}
          title="Cancelar"
        >
          ✕
        </button>
        <button
          onClick={handleConf}
          disabled={confirmDisabled}
          style={{
            ...keyStyle,
            background: confirmDisabled ? '#0e2438' : '#1f6feb',
            border: confirmDisabled ? '1px solid #163b5c' : '1px solid #58a6ff',
            color: confirmDisabled ? '#556677' : '#ffffff',
            cursor: confirmDisabled ? 'not-allowed' : 'pointer',
            fontSize: '15px',
            letterSpacing: '0.05em',
          }}
          title="Confirmar dato"
        >
          SÍ / ENTER
        </button>
      </div>
    </div>
  );
};
