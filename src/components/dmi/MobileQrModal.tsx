import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { 
  X, 
  Wifi, 
  Smartphone, 
  Tablet, 
  Copy, 
  Check, 
  ExternalLink, 
  ShieldCheck, 
  Radio, 
  Gauge, 
  Sparkles,
  VolumeX
} from 'lucide-react';

interface MobileQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  mobileConnected?: boolean;
  mobileCount?: number;
  mutePcOnMobile?: boolean;
  onToggleMutePcOnMobile?: (next: boolean) => void;
}

interface LanIp {
  address: string;
  name: string;
}

export const MobileQrModal: React.FC<MobileQrModalProps> = ({
  isOpen,
  onClose,
  mobileConnected = false,
  mobileCount = 0,
  mutePcOnMobile = true,
  onToggleMutePcOnMobile,
}) => {
  const [ips, setIps] = useState<LanIp[]>([]);
  const [selectedIp, setSelectedIp] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    // Detect if we are in Electron or web browser
    const electronAPI = (window as any).electronAPI;
    if (electronAPI && electronAPI.getLanIps) {
      electronAPI.getLanIps().then((lanIps: LanIp[]) => {
        if (lanIps && lanIps.length > 0) {
          setIps(lanIps);
          setSelectedIp(lanIps[0].address);
        } else {
          fallbackDetect();
        }
      }).catch(fallbackDetect);
    } else {
      fallbackDetect();
    }
  }, [isOpen]);

  const fallbackDetect = () => {
    const currentHost = window.location.hostname;
    const isLocalhost = currentHost === 'localhost' || currentHost === '127.0.0.1';
    
    fetch('/api/lan-info')
      .then(res => res.json())
      .then(data => {
        if (data.ips && data.ips.length > 0) {
          setIps(data.ips);
          setSelectedIp(data.ips[0].address);
        } else {
          const fallback = isLocalhost ? '192.168.0.18' : currentHost;
          setIps([{ address: fallback, name: 'Wi-Fi Local' }]);
          setSelectedIp(fallback);
        }
      })
      .catch(() => {
        const fallback = isLocalhost ? '192.168.0.18' : currentHost;
        setIps([{ address: fallback, name: 'Wi-Fi Local' }]);
        setSelectedIp(fallback);
      });
  };

  const currentUrl = selectedIp ? `http://${selectedIp}:3000` : '';

  useEffect(() => {
    if (!currentUrl) return;
    QRCode.toDataURL(currentUrl, {
      width: 280,
      margin: 1,
      color: {
        dark: '#020b17',
        light: '#ffffff'
      },
      errorCorrectionLevel: 'M'
    }).then(url => {
      setQrDataUrl(url);
    }).catch(err => {
      console.error('Error generando QR:', err);
    });
  }, [currentUrl]);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(currentUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-[460px] bg-gradient-to-b from-[#0b1728] via-[#071322] to-[#040c17] border border-slate-700/80 rounded-2xl shadow-2xl shadow-sky-950/50 text-slate-100 overflow-hidden font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Gradient Bar */}
        <div className="h-1 w-full bg-gradient-to-r from-sky-500 via-cyan-400 to-indigo-500" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-6">
          {/* Header Title with Icon Badge */}
          <div className="flex items-start gap-3.5 mb-5">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-sky-500/20 to-sky-600/10 border border-sky-500/30 text-sky-400 shadow-inner">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white tracking-tight">
                  Cabina Remota DMI
                </h3>
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border font-medium ${
                  mobileConnected
                    ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
                    : 'bg-sky-950/70 border-sky-500/30 text-sky-300'
                }`}>
                  {mobileConnected ? `CONECTADO (${mobileCount || 1})` : 'EN VIVO'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Usa tu teléfono o tablet como pantalla física táctil complementaria
              </p>
            </div>
          </div>

          {/* QR Code Container with Viewfinder Frame */}
          <div className="relative flex flex-col items-center justify-center my-2 p-5 bg-[#030914] rounded-xl border border-slate-800/80">
            {/* Viewfinder Corners */}
            <div className="relative p-2.5 bg-white rounded-lg shadow-xl shadow-black/60">
              {/* Corner Accents */}
              <div className="absolute -top-2 -left-2 w-4 h-4 border-t-2 border-l-2 border-sky-400 rounded-tl-sm pointer-events-none" />
              <div className="absolute -top-2 -right-2 w-4 h-4 border-t-2 border-r-2 border-sky-400 rounded-tr-sm pointer-events-none" />
              <div className="absolute -bottom-2 -left-2 w-4 h-4 border-b-2 border-l-2 border-sky-400 rounded-bl-sm pointer-events-none" />
              <div className="absolute -bottom-2 -right-2 w-4 h-4 border-b-2 border-r-2 border-sky-400 rounded-br-sm pointer-events-none" />

              {qrDataUrl ? (
                <img 
                  src={qrDataUrl} 
                  alt="QR Code ERTMS DMI" 
                  className="w-48 h-48 block rounded select-none pointer-events-none" 
                />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-500 font-mono">
                  Generando código QR...
                </div>
              )}
            </div>

            {/* Network Status Pill */}
            <div className="mt-4 flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/90 border border-slate-800 text-[11px] text-slate-300">
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-slate-400">Wi-Fi:</span>
              <span className="font-mono text-white font-medium">{selectedIp || '192.168.0.18'}</span>
              <span className="text-[9px] text-slate-500 font-mono">:3000</span>
            </div>
          </div>

          {/* Network Adapter Dropdown if more than one */}
          {ips.length > 1 && (
            <div className="flex items-center justify-between gap-2 mt-3 px-1 text-xs">
              <span className="text-slate-400 text-[11px]">Adaptador de red:</span>
              <select
                value={selectedIp}
                onChange={(e) => setSelectedIp(e.target.value)}
                className="bg-slate-900 border border-slate-700/80 rounded px-2 py-1 text-xs text-sky-200 font-mono focus:outline-none focus:border-sky-500 cursor-pointer"
              >
                {ips.map(ip => (
                  <option key={ip.address} value={ip.address}>
                    {ip.name} ({ip.address})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Direct Link Input Box with Quick Copy */}
          <div className="mt-3.5 flex items-center gap-1.5 p-1.5 bg-[#030914] border border-slate-800 rounded-lg">
            <span className="px-2 font-mono text-xs text-sky-300 truncate select-all flex-1">
              {currentUrl}
            </span>
            <button
              onClick={handleCopy}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer shadow-sm ${
                copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-sky-600 hover:bg-sky-500 text-white active:scale-95'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>

          {/* Default PC mute switch when mobile bridge is active */}
          {onToggleMutePcOnMobile && (
            <label className="mt-3.5 flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-900/60 border border-slate-800/80 cursor-pointer select-none">
              <span className="flex items-center gap-2 text-xs text-slate-200">
                <VolumeX className={`w-4 h-4 ${mutePcOnMobile ? 'text-rose-400' : 'text-slate-400'}`} />
                <span>
                  Silenciar ordenador en puente móvil
                  <span className="block text-[10px] text-slate-400">
                    Predeterminado: silencia el PC para que suene solo en móvil/tablet
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={mutePcOnMobile}
                onChange={(e) => onToggleMutePcOnMobile(e.target.checked)}
                className="w-4 h-4 accent-sky-500 cursor-pointer shrink-0"
              />
            </label>
          )}

          {/* Step by step simple instructions */}
          <div className="mt-4 pt-3.5 border-t border-slate-800/80 grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-lg bg-slate-900/40 border border-slate-800/50">
              <div className="text-[10px] text-sky-400 font-semibold mb-0.5">PASO 1</div>
              <div className="text-[10px] text-slate-400 leading-tight">Misma red Wi-Fi en el móvil</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-900/40 border border-slate-800/50">
              <div className="text-[10px] text-sky-400 font-semibold mb-0.5">PASO 2</div>
              <div className="text-[10px] text-slate-400 leading-tight">Apunta con la cámara</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-900/40 border border-slate-800/50">
              <div className="text-[10px] text-sky-400 font-semibold mb-0.5">PASO 3</div>
              <div className="text-[10px] text-slate-400 leading-tight">DMI táctil 60 FPS</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
