import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Pin, 
  PinOff, 
  Smartphone, 
  Eye, 
  Minus, 
  Square, 
  X, 
  Volume2,
  VolumeX,
  ChevronDown,
  Play,
  Square as StopSquare,
  ArrowUpCircle,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  FileText,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { soundManager } from '../../utils/soundManager';
import { PlayerRoute, RouteContextInfo } from '../../hooks/useActiveTrainData';

interface ChangelogEntry {
  version: string;
  title?: string;
  date?: string;
  channel?: string;
  changes?: string[];
  highlights?: string[];
}

interface OverlayHeaderProps {
  isConnected: boolean;
  bridgeReachable: boolean | null;
  playerRoute?: PlayerRoute;
  routeContext?: RouteContextInfo;
  mobileConnected?: boolean;
  mutePcOnMobile?: boolean;
  onToggleMutePcOnMobile?: (next: boolean) => void;
  onOpenMobileQr: () => void;
  onOpenAsfa: () => void;
  onOpenServicePlanner: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

const SEEN_VERSION_STORAGE_KEY = 'ertms_last_seen_version';
const MOBILE_MUTED_STORAGE_KEY = 'ertms_mobile_muted';

export const OverlayHeader: React.FC<OverlayHeaderProps> = ({
  onOpenMobileQr,
  onOpenAsfa,
  onOpenServicePlanner,
  isConnected,
  bridgeReachable,
  playerRoute,
  routeContext,
  mobileConnected = false,
  mutePcOnMobile = true,
  onToggleMutePcOnMobile,
  isFullscreen = false,
  onToggleFullscreen,
}) => {
  const [isElectron, setIsElectron] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [opacity, setOpacity] = useState(1.0);
  const [isOpacityOpen, setIsOpacityOpen] = useState(false);
  const [isAudioMenuOpen, setIsAudioMenuOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(() => soundManager.isMuted());
  const [audioUnlocked, setAudioUnlocked] = useState(() => soundManager.isUnlocked());
  const preMobileMutedRef = useRef<boolean>(false);
  const wasAutoMutedRef = useRef<boolean>(false);
  const manualOverrideOnMobileRef = useRef<boolean>(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [currentAppVersion, setCurrentAppVersion] = useState('1.1.0');
  const [appChannel, setAppChannel] = useState<string>('stable');
  const [appRepo, setAppRepo] = useState<string>('PolarisESP/ERTMS');
  const [changelogEntries, setChangelogEntries] = useState<ChangelogEntry[]>([]);
  const [isChangelogModalOpen, setIsChangelogModalOpen] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<any | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<{
    status: string;
    percent: number;
    detail: string;
  } | null>(null);

  useEffect(() => {
    const unsubUnlock = soundManager.subscribeUnlock(setAudioUnlocked);
    const unsubMute = soundManager.subscribeMute(setIsMuted);

    const api = (window as any).electronAPI;
    const runningInElectron = Boolean(api && api.isElectron);

    // En móvil/tablet web: sonido activo por defecto (respetando silencio si el usuario lo activó) y pantalla siempre encendida
    if (!runningInElectron) {
      let savedMobileMuted = false;
      try {
        savedMobileMuted = localStorage.getItem(MOBILE_MUTED_STORAGE_KEY) === 'true';
      } catch (_) {}
      setIsMuted(savedMobileMuted);
      soundManager.setMuted(savedMobileMuted);

      let wakeLockSentinel: any = null;
      let wakeVideo: HTMLVideoElement | null = null;
      let wakeStream: MediaStream | null = null;
      let wakeStarted = false;

      const requestWakeLock = async () => {
        try {
          const nav = navigator as any;
          if (nav.wakeLock && typeof nav.wakeLock.request === 'function') {
            wakeLockSentinel = await nav.wakeLock.request('screen');
          }
        } catch (_) {}
      };

      const startSilentVideoFallback = () => {
        if (wakeStarted) return;
        wakeStarted = true;
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 2;
          canvas.height = 2;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#031122';
            ctx.fillRect(0, 0, 2, 2);
          }
          if (typeof (canvas as any).captureStream === 'function') {
            wakeStream = (canvas as any).captureStream(1);
            wakeVideo = document.createElement('video');
            wakeVideo.muted = true;
            wakeVideo.playsInline = true;
            wakeVideo.autoplay = true;
            wakeVideo.loop = true;
            wakeVideo.srcObject = wakeStream;
            wakeVideo.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0.001;pointer-events:none;left:0;top:0;';
            document.body.appendChild(wakeVideo);
            wakeVideo.play().catch(() => {});
          }
        } catch (_) {}
      };

      const keepScreenAwake = () => {
        void requestWakeLock();
        startSilentVideoFallback();
      };

      void requestWakeLock();
      const onVisibility = () => {
        if (document.visibilityState === 'visible') {
          keepScreenAwake();
        }
      };
      window.addEventListener('pointerdown', keepScreenAwake, { passive: true });
      window.addEventListener('touchstart', keepScreenAwake, { passive: true });
      document.addEventListener('visibilitychange', onVisibility);

      // Guardamos limpieza en window para el unmount del efecto
      (window as any).__ertmsWakeCleanup = () => {
        window.removeEventListener('pointerdown', keepScreenAwake);
        window.removeEventListener('touchstart', keepScreenAwake);
        document.removeEventListener('visibilitychange', onVisibility);
        try { wakeLockSentinel?.release?.(); } catch (_) {}
        try { wakeVideo?.pause?.(); wakeVideo?.remove?.(); } catch (_) {}
        try { wakeStream?.getTracks?.().forEach(t => t.stop()); } catch (_) {}
      };
    }

    const loadChangelogAndMaybeShowWhatsNew = (activeVer: string) => {
      fetch('./changelog.json', { cache: 'no-cache' })
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (!json || !Array.isArray(json.releases)) return;
          setChangelogEntries(json.releases);
          const resolvedVer = activeVer || json.currentVersion || '1.1.0';
          if (runningInElectron && resolvedVer) {
            try {
              const lastSeen = localStorage.getItem(SEEN_VERSION_STORAGE_KEY);
              if (lastSeen !== resolvedVer) {
                setIsChangelogModalOpen(true);
              }
            } catch (_) {}
          }
        })
        .catch(() => {});
    };

    if (runningInElectron) {
      setIsElectron(true);
      if (api.onAlwaysOnTopChanged) {
        api.onAlwaysOnTopChanged((val: boolean) => setAlwaysOnTop(val));
      }
      if (api.getAppVersion) {
        api.getAppVersion().then((v: any) => {
          const ver = v?.activeVersion || '1.1.0';
          setCurrentAppVersion(ver);
          if (v?.channel) setAppChannel(v.channel);
          if (v?.updateRepo) setAppRepo(v.updateRepo);
          loadChangelogAndMaybeShowWhatsNew(ver);
        }).catch(() => {
          loadChangelogAndMaybeShowWhatsNew('1.1.0');
        });
      } else {
        loadChangelogAndMaybeShowWhatsNew('1.1.0');
      }
      // Check for updates quietly after 2 seconds
      const checkTimer = setTimeout(() => {
        if (api.checkForUpdates) {
          api.checkForUpdates().then((res: any) => {
            if (res && res.hasUpdate) {
              setUpdateInfo(res);
            }
          }).catch(() => {});
        }
      }, 2000);

      let unsub: (() => void) | undefined;
      if (api.onUpdateStatus) {
        unsub = api.onUpdateStatus((data: any) => {
          setUpdateProgress(data);
        });
      }

      return () => {
        clearTimeout(checkTimer);
        unsubMute();
        unsubUnlock();
        if (typeof unsub === 'function') unsub();
      };
    } else {
      loadChangelogAndMaybeShowWhatsNew('1.1.0');
      return () => {
        unsubMute();
        unsubUnlock();
        try { (window as any).__ertmsWakeCleanup?.(); } catch (_) {}
      };
    }
  }, []);

  const handleManualCheckUpdates = async () => {
    soundManager.playClick();
    const api = (window as any).electronAPI;
    if (!api || !api.checkForUpdates) return;
    setIsCheckingUpdate(true);
    try {
      const res = await api.checkForUpdates();
      if (res && res.hasUpdate) {
        setUpdateInfo(res);
        setIsUpdateModalOpen(true);
      } else {
        setUpdateInfo(res);
        setIsUpdateModalOpen(true);
      }
    } catch (_) {
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handleApplyUpdate = async () => {
    soundManager.playClick();
    const api = (window as any).electronAPI;
    if (!api || !api.applyUpdate) return;
    try {
      await api.applyUpdate(updateInfo?.updateType);
    } catch (err: any) {
      setUpdateProgress({
        status: 'error',
        percent: 0,
        detail: err.message || 'Error al aplicar actualización'
      });
    }
  };

  const handleTogglePin = () => {
    soundManager.playClick();
    const api = (window as any).electronAPI;
    if (api && api.toggleAlwaysOnTop) {
      api.toggleAlwaysOnTop(!alwaysOnTop).then((val: boolean) => setAlwaysOnTop(val));
    } else {
      setAlwaysOnTop(!alwaysOnTop);
    }
  };

  const handleSelectOpacity = (val: number) => {
    soundManager.playClick();
    setOpacity(val);
    setIsOpacityOpen(false);
    const api = (window as any).electronAPI;
    if (api && api.setOpacity) {
      api.setOpacity(val);
    }
  };

  useEffect(() => {
    if (!isElectron) return;
    const shouldAutoMutePc = Boolean(mobileConnected && mutePcOnMobile);
    if (shouldAutoMutePc) {
      if (!manualOverrideOnMobileRef.current && !wasAutoMutedRef.current) {
        preMobileMutedRef.current = isMuted;
        wasAutoMutedRef.current = true;
        if (!isMuted) {
          setIsMuted(true);
          soundManager.setMuted(true);
        }
      }
    } else {
      manualOverrideOnMobileRef.current = false;
      if (wasAutoMutedRef.current) {
        wasAutoMutedRef.current = false;
        const restoreMuted = preMobileMutedRef.current;
        setIsMuted(restoreMuted);
        soundManager.setMuted(restoreMuted);
      }
    }
  }, [isElectron, mobileConnected, mutePcOnMobile]); // eslint-disable-line

  const handleToggleMute = () => {
    const next = !isMuted;
    if (isElectron && mobileConnected && mutePcOnMobile) {
      manualOverrideOnMobileRef.current = true;
    }
    if (!isElectron) {
      try { localStorage.setItem(MOBILE_MUTED_STORAGE_KEY, next ? 'true' : 'false'); } catch (_) {}
    }
    setIsMuted(next);
    soundManager.setMuted(next);
    if (!next) {
      void soundManager.unlock().then((ok) => {
        if (ok) soundManager.playClick();
      });
    }
  };

  const handleMinimize = () => {
    soundManager.playClick();
    const api = (window as any).electronAPI;
    if (api && api.minimize) api.minimize();
  };

  const handleMaximize = () => {
    soundManager.playClick();
    const api = (window as any).electronAPI;
    if (api && api.maximize) api.maximize();
  };

  const handleClose = () => {
    soundManager.playClick();
    const api = (window as any).electronAPI;
    if (api && api.close) api.close();
  };

  const handleDeviceAudio = () => {
    if (!isMuted && !audioUnlocked) {
      void soundManager.unlock().then(ok => { if (ok) soundManager.playClick(); });
    } else {
      handleToggleMute();
    }
  };

  if (isFullscreen) {
    return (
      <header className="cab-screen-controls">
        <button type="button" data-device-audio onClick={handleDeviceAudio}
          aria-label={isMuted || !audioUnlocked ? 'Activar sonido' : 'Silenciar sonido'}>
          {isMuted || !audioUnlocked ? 'Activar sonido' : 'Silenciar'}
        </button>
        <button type="button" onClick={onToggleFullscreen} aria-label="Salir de pantalla completa">Salir</button>
      </header>
    );
  }

  return (
    <header className="relative z-50 select-none border-b border-slate-800/80 bg-gradient-to-r from-[#040c17] via-[#071526] to-[#040c17] text-xs font-sans text-slate-300 backdrop-blur-md">
      {/* Compact top bar: brand/status + tools toggle + persistent window controls */}
      <div
        className="h-8 px-2.5 flex items-center justify-between gap-2"
        style={{ WebkitAppRegion: 'drag' as any }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
          <div className="flex items-center gap-1.5 font-mono tracking-wider font-semibold whitespace-nowrap min-w-0">
            <span className="text-white text-xs font-bold tracking-tight shrink-0">ERTMS</span>
            {appChannel === 'beta' && (
              <span
                className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-bold tracking-wider shrink-0"
                title={`Canal Beta (${appRepo})`}
              >
                BETA
              </span>
            )}
            {playerRoute && (
              <span
                className="text-[10px] font-normal text-cyan-300/90 shrink-0"
                title="Lectura directa del escenario de RailWorks"
              >
                {playerRoute.status === 'stale' ? 'Vía: sin datos' :
                  `Vía ${playerRoute.speedLimit == null ? '—' : Math.round(playerRoute.speedLimit)} · ${{
                    unknown: 'señal ?', none: 'vía libre', end_of_track: 'fin vía',
                    warning: 'aviso', stop: 'parada',
                  }[playerRoute.signal.state]}${playerRoute.signal.distance == null ? '' : ' ' + Math.round(playerRoute.signal.distance) + ' m'}`}
              </span>
            )}
            {routeContext?.routeName && (
              <span
                className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-500/25 text-[10px] font-medium text-sky-200/95 min-w-0 max-w-[140px] md:max-w-[190px]"
                title={[
                  routeContext.routeName,
                  routeContext.scenarioName ? `Escenario: ${routeContext.scenarioName}` : '',
                  routeContext.pk != null ? `PK ${routeContext.pk.toFixed(1)}` : '',
                ].filter(Boolean).join(' · ')}
              >
                <span className="truncate">{routeContext.routeName}</span>
              </span>
            )}
          </div>

          <div className="h-3 w-px bg-slate-800 shrink-0" />

          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 shrink-0">
            <span className="relative flex h-2 w-2">
              <span className={`relative inline-flex rounded-full h-2 w-2 ${isConnected ? 'bg-emerald-500' : 'bg-amber-400'}`}></span>
            </span>
            <span className="font-mono uppercase tracking-widest text-[9px] text-slate-300 whitespace-nowrap">
              {isConnected ? 'Tren conectado' : bridgeReachable === null ? 'Conectando' :
                bridgeReachable ? 'Esperando tren' : 'Puente sin respuesta'}
            </span>
          </div>
        </div>

        <div
          className="flex items-center gap-1.5 shrink-0"
          style={{ WebkitAppRegion: 'no-drag' as any }}
        >
          {updateInfo?.hasUpdate && (
            <button
              onClick={() => {
                soundManager.playClick();
                setIsUpdateModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-emerald-500/25 to-sky-500/25 border border-emerald-400/60 hover:border-emerald-300 text-emerald-300 text-[10px] font-semibold transition-all shadow-sm shadow-emerald-950/60 animate-pulse cursor-pointer"
              title="Nueva actualización disponible. Clic para instalar en 1 clic."
            >
              <ArrowUpCircle className="w-3 h-3 text-emerald-400" />
              <span>Actualización v{updateInfo.targetVersion || updateInfo.version}</span>
            </button>
          )}

          {!isElectron && (
            <>
              <button
                data-device-audio
                onClick={handleDeviceAudio}
                className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
                  isMuted
                    ? 'bg-rose-950/60 border-rose-700/60 text-rose-300'
                    : !audioUnlocked
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200 animate-pulse'
                    : 'bg-cyan-950/60 border-cyan-500/40 text-cyan-200'
                }`}
                title={isMuted ? 'Activar sonido en este dispositivo' : !audioUnlocked ? 'Toca para activar el audio del navegador' : 'Sonido activo en este dispositivo (toca para silenciar)'}
              >
                {isMuted ? (
                  <VolumeX className="w-3 h-3 text-rose-400" />
                ) : (
                  <Volume2 className={`w-3 h-3 ${audioUnlocked ? 'text-cyan-400' : 'text-amber-300'}`} />
                )}
                <span>{isMuted || !audioUnlocked ? 'Activar sonido' : 'Silenciar'}</span>
              </button>

              {onToggleFullscreen && (
                <button
                  onClick={() => {
                    soundManager.playClick();
                    onToggleFullscreen();
                  }}
                  className="flex items-center gap-1 px-2 py-0.5 rounded border bg-slate-900/70 border-slate-700/70 hover:border-sky-500/60 text-slate-200 text-[10px] font-medium transition-colors cursor-pointer"
                  title="Pantalla completa"
                >
                  {isFullscreen ? <Minimize2 className="w-3 h-3 text-sky-400" /> : <Maximize2 className="w-3 h-3 text-sky-400" />}
                  <span className="hidden sm:inline">{isFullscreen ? 'Salir' : 'Pantalla completa'}</span>
                </button>
              )}
            </>
          )}

          <button
            onClick={() => {
              soundManager.playClick();
              setToolsOpen(v => !v);
            }}
            className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
              toolsOpen
                ? 'bg-sky-950/70 border-sky-500/50 text-sky-200'
                : 'bg-slate-900/60 border-slate-700/60 hover:border-slate-500 text-slate-300'
            }`}
            title="Mostrar u ocultar herramientas de ERTMS"
          >
            <span>Herramientas</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${toolsOpen ? 'rotate-180' : ''}`} />
          </button>

          {isElectron && onToggleFullscreen && (
            <button
              onClick={() => {
                soundManager.playClick();
                onToggleFullscreen();
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-all cursor-pointer active:scale-95 ${
                isFullscreen
                  ? 'bg-sky-950/70 border-sky-500/50 text-sky-200'
                  : 'bg-slate-900/60 border-slate-700/60 hover:border-slate-500 text-slate-300'
              }`}
              title={isFullscreen ? 'Salir de pantalla completa' : 'Poner DMI en pantalla completa'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-sky-400" /> : <Maximize2 className="w-3.5 h-3.5 text-sky-400" />}
              <span>{isFullscreen ? 'Salir completa' : 'Pantalla completa'}</span>
            </button>
          )}

          {isElectron && (
            <div className="flex items-center gap-0.5 pl-1 border-l border-slate-800/80">
              <button
                onClick={handleMinimize}
                className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
                title="Minimizar"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleMaximize}
                className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
                title="Maximizar / Restaurar"
              >
                <Square className="w-3 h-3" />
              </button>
              <button
                onClick={handleClose}
                className="w-6 h-6 flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-rose-600/90 transition-colors cursor-pointer"
                title="Cerrar aplicación"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Expandable toolbar row that fits inside the current window width */}
      {toolsOpen && (
        <div
          className="px-2.5 py-1.5 border-t border-slate-800/70 bg-[#05101e] flex flex-wrap items-center justify-end gap-2"
          style={{ WebkitAppRegion: 'no-drag' as any }}
        >
          {/* Audio Menu & Sound Tester */}
          <button type="button" onClick={() => { setToolsOpen(false); onOpenServicePlanner(); }}
            className="px-2 py-1 rounded border border-slate-700 text-slate-200 text-[11px] cursor-pointer">Planificar servicio</button>
          <button type="button" onClick={() => { setToolsOpen(false); onOpenAsfa(); }}
            className="px-2 py-1 rounded border border-slate-700 text-slate-200 text-[11px] cursor-pointer">ASFA Digital</button>
          <div className="relative">
            <button
              onClick={() => setIsAudioMenuOpen(v => !v)}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/60 border border-slate-700/60 hover:border-slate-500 text-slate-300 text-[11px] transition-all cursor-pointer active:scale-95"
              title="Panel de Audio Oficial ETCS (Probar sonidos)"
            >
              {isMuted ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
              )}
              <span className="text-[10px]">Sonidos ETCS</span>
              <ChevronDown className="w-2.5 h-2.5 text-slate-400" />
            </button>

            {isAudioMenuOpen && (
              <div
                className="absolute right-0 mt-1 w-56 bg-[#071322] border border-slate-700/80 rounded-xl shadow-2xl shadow-black/90 p-2 z-50 text-slate-200"
                onMouseLeave={() => setIsAudioMenuOpen(false)}
              >
                <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-800 text-[10px] text-slate-400 font-mono uppercase tracking-wider">
                  <span>Audio ERA / ETCS</span>
                  <button
                    onClick={handleToggleMute}
                    className={`text-[9px] px-1.5 py-0.5 rounded cursor-pointer ${
                      isMuted ? 'bg-rose-950 text-rose-300 border border-rose-700' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {isMuted
                      ? (isElectron && mobileConnected && mutePcOnMobile ? 'PC silenciado' : 'Silenciado')
                      : 'Activo'}
                  </button>
                </div>

                {isElectron && onToggleMutePcOnMobile && (
                  <label className="flex items-center justify-between gap-2 px-2 py-1 mb-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-[10px] text-slate-300 cursor-pointer select-none">
                    <span>Silenciar PC con móvil</span>
                    <input
                      type="checkbox"
                      checked={mutePcOnMobile}
                      onChange={(e) => onToggleMutePcOnMobile(e.target.checked)}
                      className="w-3.5 h-3.5 accent-sky-500 cursor-pointer"
                    />
                  </label>
                )}

                <div className="space-y-1">
                  <button
                    onClick={() => soundManager.playInfo()}
                    className="w-full text-left px-2 py-1.5 rounded-lg bg-slate-900/60 hover:bg-sky-950/80 border border-slate-800 hover:border-sky-500/40 text-[11px] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Play className="w-3 h-3 text-sky-400 fill-sky-400" />
                      <span>S_info (Anuncio / Baliza)</span>
                    </span>
                    <span className="text-[9px] font-mono text-slate-500">.wav</span>
                  </button>

                  <button
                    onClick={() => soundManager.playTooFast()}
                    className="w-full text-left px-2 py-1.5 rounded-lg bg-slate-900/60 hover:bg-amber-950/80 border border-slate-800 hover:border-amber-500/40 text-[11px] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Play className="w-3 h-3 text-amber-400 fill-amber-400" />
                      <span>S1_toofast (Exceso Vperm)</span>
                    </span>
                    <span className="text-[9px] font-mono text-slate-500">.wav</span>
                  </button>

                  <button
                    onClick={() => soundManager.startWarning()}
                    className="w-full text-left px-2 py-1.5 rounded-lg bg-slate-900/60 hover:bg-rose-950/80 border border-slate-800 hover:border-rose-500/40 text-[11px] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Play className="w-3 h-3 text-rose-400 fill-rose-400" />
                      <span>S2_warning (Alarma Intervención)</span>
                    </span>
                    <span className="text-[9px] font-mono text-rose-400">Loop</span>
                  </button>

                  <button
                    onClick={() => soundManager.stopWarning()}
                    className="w-full text-left px-2 py-1 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/40 text-[10px] text-rose-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <StopSquare className="w-3 h-3" />
                    <span>Detener Alarma S2</span>
                  </button>

                  <button
                    onClick={() => soundManager.playSchnarre()}
                    className="w-full text-left px-2 py-1.5 rounded-lg bg-slate-900/60 hover:bg-purple-950/80 border border-slate-800 hover:border-purple-500/40 text-[11px] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Play className="w-3 h-3 text-purple-400 fill-purple-400" />
                      <span>LZB_Schnarre (Hombre Muerto)</span>
                    </span>
                    <span className="text-[9px] font-mono text-slate-500">.wav</span>
                  </button>

                  <button
                    onClick={() => soundManager.playClick()}
                    className="w-full text-left px-2 py-1 rounded-lg bg-slate-900/40 hover:bg-slate-800/60 text-[10px] text-slate-400 flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span>click (Pulsación táctil pantalla)</span>
                    <span className="text-[9px] font-mono">.wav</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile / Tablet Pairing */}
          <button
            onClick={() => {
              soundManager.playClick();
              onOpenMobileQr();
            }}
            className="group relative flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-gradient-to-b from-sky-500/15 to-sky-600/10 hover:from-sky-500/25 hover:to-sky-600/20 border border-sky-500/30 hover:border-sky-400/50 text-sky-200 text-[11px] font-medium transition-all shadow-sm shadow-sky-950/50 cursor-pointer active:scale-95"
            title="Vincular teléfono móvil o tablet como pantalla física de cabina"
          >
            <Smartphone className="w-3.5 h-3.5 text-sky-400 group-hover:scale-110 transition-transform" />
            <span>{mobileConnected ? 'Móvil Activo' : 'Vincular Móvil'}</span>
            <span className={`flex h-1.5 w-1.5 rounded-full ${mobileConnected ? 'bg-emerald-400 animate-pulse' : 'bg-sky-400'}`} />
          </button>

          {onToggleFullscreen && (
            <button
              onClick={() => {
                soundManager.playClick();
                onToggleFullscreen();
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-all cursor-pointer active:scale-95 ${
                isFullscreen
                  ? 'bg-sky-950/70 border-sky-500/50 text-sky-200'
                  : 'bg-slate-900/60 border-slate-700/60 hover:border-slate-500 text-slate-300'
              }`}
              title={isFullscreen ? 'Salir de pantalla completa' : 'Poner DMI en pantalla completa'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-sky-400" /> : <Maximize2 className="w-3.5 h-3.5 text-sky-400" />}
              <span>{isFullscreen ? 'Salir completa' : 'Pantalla completa'}</span>
            </button>
          )}

          {isElectron && (
            <>
              <div className="h-3.5 w-px bg-slate-800/80 mx-0.5" />

              {/* Pin Toggle */}
              <button
                onClick={handleTogglePin}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-all cursor-pointer active:scale-95 ${
                  alwaysOnTop
                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 shadow-sm shadow-emerald-950/60'
                    : 'bg-slate-900/60 border-slate-700/60 text-slate-400 hover:text-slate-200 hover:border-slate-600'
                }`}
                title={alwaysOnTop ? "Ventana fijada siempre visible sobre el juego (Clic para desfijar)" : "Ventana libre"}
              >
                {alwaysOnTop ? (
                  <>
                    <Pin className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400/20" />
                    <span>Ventana Fijada</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  </>
                ) : (
                  <>
                    <PinOff className="w-3.5 h-3.5 text-slate-400" />
                    <span>Libre</span>
                  </>
                )}
              </button>

              {/* Opacity */}
              <div className="relative">
                <button
                  onClick={() => {
                    soundManager.playClick();
                    setIsOpacityOpen(v => !v);
                  }}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-900/60 border border-slate-700/60 hover:border-slate-600 text-slate-300 text-[11px] transition-all cursor-pointer active:scale-95"
                  title="Ajustar transparencia del overlay"
                >
                  <Eye className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-mono text-[10px]">{Math.round(opacity * 100)}%</span>
                  <ChevronDown className="w-2.5 h-2.5 text-slate-400" />
                </button>

                {isOpacityOpen && (
                  <div
                    className="absolute right-0 mt-1 w-28 bg-[#071322] border border-slate-700/80 rounded-lg shadow-xl shadow-black/80 py-1 z-50 overflow-hidden"
                    onMouseLeave={() => setIsOpacityOpen(false)}
                  >
                    <div className="px-2 py-1 text-[9px] text-slate-400 uppercase tracking-wider font-mono border-b border-slate-800">
                      Transparencia
                    </div>
                    {[
                      { label: '100% (Opaco)', val: 1.0 },
                      { label: '90% (Sutil)', val: 0.9 },
                      { label: '80% (Equilibrado)', val: 0.8 },
                      { label: '65% (Cristal)', val: 0.65 },
                      { label: '50% (Translúcido)', val: 0.5 },
                    ].map(opt => (
                      <button
                        key={opt.val}
                        onClick={() => handleSelectOpacity(opt.val)}
                        className={`w-full text-left px-2.5 py-1 text-[11px] flex items-center justify-between hover:bg-sky-950/60 transition-colors cursor-pointer ${
                          opacity === opt.val ? 'text-sky-300 font-semibold bg-sky-900/30' : 'text-slate-300'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {opacity === opt.val && <span className="text-sky-400 text-xs">✓</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Changelog Button */}
              {changelogEntries.length > 0 && (
                <button
                  onClick={() => {
                    soundManager.playClick();
                    setIsChangelogModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-900/60 border border-slate-700/60 hover:border-slate-500 text-slate-300 text-[11px] transition-all cursor-pointer active:scale-95"
                  title="Ver historial completo de novedades y versiones"
                >
                  <FileText className="w-3.5 h-3.5 text-amber-400" />
                  <span>Novedades</span>
                </button>
              )}

              {/* Updates Check Button */}
              <button
                onClick={handleManualCheckUpdates}
                disabled={isCheckingUpdate}
                className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-900/60 border border-slate-700/60 hover:border-slate-500 text-slate-300 text-[11px] transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                title="Comprobar si existen nuevas versiones de rutas o del sistema"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                <span>{isCheckingUpdate ? 'Buscando...' : `Actualizaciones (v${currentAppVersion})`}</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* ── Modal de Actualizaciones 1-Clic (Portal en document.body para no recortar) ── */}
      {isUpdateModalOpen && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3"
          style={{ WebkitAppRegion: 'no-drag' as any }}
        >
          <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-[#071526] border border-sky-500/30 shadow-2xl shadow-black/90 p-4 text-slate-200 font-sans">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-sky-400" />
                <h3 className="text-sm font-bold text-white tracking-wide">
                  Centro de Actualizaciones ERTMS
                </h3>
              </div>
              <button
                onClick={() => {
                  soundManager.playClick();
                  setIsUpdateModalOpen(false);
                }}
                disabled={
                  updateProgress?.status === 'downloading' ||
                  updateProgress?.status === 'verifying' ||
                  updateProgress?.status === 'extracting' ||
                  updateProgress?.status === 'installing'
                }
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-30"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-3 space-y-3 overflow-y-auto flex-1 min-h-0 pr-0.5">
              {updateInfo?.hasUpdate ? (
                <>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-sky-950/40 border border-sky-500/30">
                    <div>
                      <div className="text-[11px] text-sky-400 font-medium">Nueva versión disponible</div>
                      <div className="text-base font-bold text-white tracking-tight">
                        v{updateInfo.targetVersion || updateInfo.version}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Versión actual: v{currentAppVersion}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {updateInfo.updateType === 'dist' ? 'Ultraligera (1 Clic)' : 'Instalador Completo'}
                      </span>
                      {updateInfo.downloadSizeBytes ? (
                        <div className="text-[10px] font-mono text-slate-400 mt-1">
                          {(updateInfo.downloadSizeBytes / (1024 * 1024)).toFixed(1)} MB
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-semibold text-slate-300 mb-1">Novedades y mejoras:</div>
                    <div className="text-xs text-slate-300/90 bg-[#040c17] p-2.5 rounded-lg border border-slate-800/80 max-h-32 overflow-y-auto leading-relaxed whitespace-pre-line font-sans">
                      {updateInfo.changelog || 'Ajustes de curvas de frenado, corrección de coordenadas LAV y mejoras de rendimiento.'}
                    </div>
                  </div>

                  {updateProgress && (
                    <div className="p-3 rounded-xl bg-[#040c17] border border-slate-800 space-y-2">
                      <div className="flex justify-between gap-2 text-xs font-medium">
                        <span className="text-sky-300 break-all">{updateProgress.detail}</span>
                        <span className="text-sky-400 font-mono shrink-0">{updateProgress.percent}%</span>
                      </div>
                      <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-gradient-to-r from-sky-500 to-emerald-400 h-2 rounded-full transition-all duration-300 ease-out"
                          style={{ width: `${updateProgress.percent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {updateProgress?.status === 'error' && (
                    <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-800 text-rose-300 text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="break-all">{updateProgress.detail}</span>
                    </div>
                  )}

                  <div className="pt-1 flex items-center justify-end gap-2">
                    <button
                      onClick={() => setIsUpdateModalOpen(false)}
                      disabled={
                  updateProgress?.status === 'downloading' ||
                  updateProgress?.status === 'verifying' ||
                  updateProgress?.status === 'extracting' ||
                  updateProgress?.status === 'installing'
                }
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      Más tarde
                    </button>
                    <button
                      onClick={handleApplyUpdate}
                      disabled={
                        updateProgress?.status === 'downloading' ||
                        updateProgress?.status === 'verifying' ||
                        updateProgress?.status === 'extracting' ||
                        updateProgress?.status === 'installing' ||
                        updateProgress?.status === 'ready'
                      }
                      className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-sky-600 to-emerald-600 hover:from-sky-500 hover:to-emerald-500 border border-sky-400/40 shadow-lg shadow-sky-950/50 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {updateProgress?.status === 'downloading'
                          ? 'Descargando...'
                          : updateProgress?.status === 'verifying'
                          ? 'Verificando...'
                          : updateProgress?.status === 'installing'
                          ? 'Instalando y reiniciando...'
                          : updateProgress?.status === 'ready'
                          ? '¡Listo! Recargando...'
                          : 'Actualizar en 1 clic'}
                      </span>
                    </button>
                  </div>
                </>
              ) : updateInfo?.error ? (
                <div className="py-5 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">No se encontró actualización publicada</h4>
                    <p className="text-xs text-slate-400 mt-1 break-all">
                      Versión instalada: v{currentAppVersion}. El servidor devolvió: {updateInfo.error}
                    </p>
                  </div>
                  <div className="pt-2">
                    <button
                      onClick={() => setIsUpdateModalOpen(false)}
                      className="px-4 py-1.5 rounded-lg text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer"
                    >
                      Entendido
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-6 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">¡Estás al día!</h4>
                    <p className="text-xs text-slate-400 mt-1">
                      Tienes instalada la última versión disponible (v{currentAppVersion}) con todas las rutas y balizas actualizadas.
                    </p>
                  </div>
                  <div className="pt-2 flex items-center justify-center gap-2">
                    {changelogEntries.length > 0 && (
                      <button
                        onClick={() => {
                          setIsUpdateModalOpen(false);
                          setIsChangelogModalOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-sky-300 bg-sky-950/60 hover:bg-sky-900/60 border border-sky-700/60 transition-colors cursor-pointer"
                      >
                        Ver novedades v{currentAppVersion}
                      </button>
                    )}
                    <button
                      onClick={() => setIsUpdateModalOpen(false)}
                      className="px-4 py-1.5 rounded-lg text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer"
                    >
                      Entendido
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Modal Historial / Novedades por Versión (Portal en document.body) ── */}
      {isChangelogModalOpen && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm p-3"
          style={{ WebkitAppRegion: 'no-drag' as any }}
        >
          <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl bg-[#071526] border border-sky-500/30 shadow-2xl shadow-black/90 p-4 text-slate-200 font-sans">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold text-white tracking-wide">
                    Novedades de ERTMS v{currentAppVersion}
                  </h3>
                  <div className="text-[10px] text-slate-400">
                    Registro completo de cambios por versión{appChannel === 'beta' ? ' · Canal Beta' : ''}
                  </div>
                </div>
              </div>
              <button
                onClick={() => {
                  soundManager.playClick();
                  try { localStorage.setItem(SEEN_VERSION_STORAGE_KEY, currentAppVersion); } catch (_) {}
                  setIsChangelogModalOpen(false);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-3 space-y-3 flex-1 min-h-0 overflow-y-auto pr-1">
              {changelogEntries.map((rel, idx) => (
                <div
                  key={rel.version || idx}
                  className={`p-3 rounded-xl border ${
                    rel.version === currentAppVersion
                      ? 'bg-sky-950/35 border-sky-500/40'
                      : 'bg-[#040c17] border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="text-xs font-bold text-white">
                      v{rel.version}{rel.title ? ` · ${rel.title}` : ''}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      {rel.channel === 'beta' && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-semibold">
                          BETA
                        </span>
                      )}
                      {rel.date && <span className="text-slate-400 font-mono">{rel.date}</span>}
                    </div>
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-300/95 leading-relaxed list-disc pl-4">
                    {(rel.changes || rel.highlights || []).map((item, hIdx) => (
                      <li key={hIdx}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="pt-2 flex justify-end border-t border-slate-800">
              <button
                onClick={() => {
                  soundManager.playClick();
                  try { localStorage.setItem(SEEN_VERSION_STORAGE_KEY, currentAppVersion); } catch (_) {}
                  setIsChangelogModalOpen(false);
                }}
                className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-sky-600 to-emerald-600 hover:from-sky-500 hover:to-emerald-500 border border-sky-400/40 shadow-md cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </header>
  );
};
