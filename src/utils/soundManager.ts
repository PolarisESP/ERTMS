/**
 * soundManager.ts
 * ───────────────
 * Gestor acústico oficial ERTMS/ETCS y STM (ASFA/LZB) según especificación ERA DMI (Subset-026).
 * Utiliza Web Audio API con decodificación en memoria para latencia < 5ms y reproducción no bloqueante.
 */

type SoundName =
  | 'click'
  | 'info'
  | 'toofast'
  | 'warning'
  | 'schnarre'
  | 'asfa_corto'
  | 'asfa_rec'
  | 'lzb_auto'
  | 'lzb_emergency';

class SoundManager {
  private ctx: AudioContext | null = null;
  private buffers: Map<SoundName, AudioBuffer> = new Map();
  private warningSource: AudioBufferSourceNode | null = null;
  private warningGain: GainNode | null = null;
  private isWarningPlaying: boolean = false;
  private overspeedSource: AudioBufferSourceNode | null = null;
  private overspeedAudio: HTMLAudioElement | null = null;
  private isOverspeedPlaying: boolean = false;
  private lastInfoTime: number = 0;
  private lastTooFastTime: number = 0;
  private muted: boolean = false;
  private masterVolume: number = 0.85; // Volumen calibrado claro y audible sobre el motor
  private initialized: boolean = false;
  private unlockListeners: Set<(unlocked: boolean) => void> = new Set();
  private muteListeners: Set<(muted: boolean) => void> = new Set();

  private soundUrls: Record<SoundName, string> = {
    click: './sounds/click.wav',
    info: './sounds/S_info.wav',
    toofast: './sounds/S1_toofast.wav',
    warning: './sounds/S2_warning.wav',
    schnarre: './sounds/LZB_Schnarre.wav',
    asfa_corto: './sounds/ASFA_corto.wav',
    asfa_rec: './sounds/ASFA_REC.wav',
    lzb_auto: './sounds/LZB_Conduccion_Automatica.wav',
    lzb_emergency: './sounds/LZB_Freno_Emergencia.wav',
  };

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockOnGesture = (event: Event) => {
        if (event.target instanceof Element && event.target.closest('[data-device-audio]')) return;
        void this.unlock().then((ok) => {
          if (ok) {
            window.removeEventListener('pointerdown', unlockOnGesture);
            window.removeEventListener('touchstart', unlockOnGesture);
            window.removeEventListener('click', unlockOnGesture);
            window.removeEventListener('keydown', unlockOnGesture);
          }
        });
      };
      window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
      window.addEventListener('touchstart', unlockOnGesture, { passive: true });
      window.addEventListener('click', unlockOnGesture, { passive: true });
      window.addEventListener('keydown', unlockOnGesture, { passive: true });
    }
  }

  private notifyUnlock(): void {
    const unlocked = this.isUnlocked();
    this.unlockListeners.forEach((fn) => {
      try { fn(unlocked); } catch (_) {}
    });
  }

  public isUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public subscribeUnlock(fn: (unlocked: boolean) => void): () => void {
    this.unlockListeners.add(fn);
    return () => { this.unlockListeners.delete(fn); };
  }

  public subscribeMute(fn: (muted: boolean) => void): () => void {
    this.muteListeners.add(fn);
    return () => { this.muteListeners.delete(fn); };
  }

  public async unlock(): Promise<boolean> {
    const loading = this.init();
    if (!this.ctx) return false;
    if (this.ctx.state !== 'running') {
      try {
        await this.ctx.resume();
      } catch (_) {}
    }
    await loading;
    if (this.ctx.state === 'running') {
      // Pulso silencioso de 1 muestra para desbloquear salida de hardware en iOS/Android
      try {
        const silent = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.ctx.destination);
        src.start(0);
      } catch (_) {}
    }
    this.notifyUnlock();
    return this.ctx.state === 'running';
  }

  public async init(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.ctx.onstatechange = () => this.notifyUnlock();
      this.initialized = true;
      this.notifyUnlock();

      // Pre-cargar todos los sonidos en memoria
      const loadPromises = Object.entries(this.soundUrls).map(async ([name, url]) => {
        try {
          const res = await fetch(url);
          const arrayBuffer = await res.arrayBuffer();
          if (this.ctx) {
            const audioBuffer = await this.ctx.decodeAudioData(arrayBuffer);
            this.buffers.set(name as SoundName, audioBuffer);
          }
        } catch (e) {
          console.warn(`[SoundManager] No se pudo cargar el sonido ${name}:`, e);
        }
      });

      await Promise.all(loadPromises);
    } catch (err) {
      console.error('[SoundManager] Error inicializando Web Audio Context:', err);
    }
  }

  private playBuffer(name: SoundName, volume: number = 1.0): void {
    if (this.muted) return;
    if (!this.ctx || !this.initialized) {
      this.init().then(() => { if (this.ctx) this.playBuffer(name, volume); });
      return;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
      // Fallback instantáneo si el AudioContext está en suspensión por política de navegador
      try {
        const audio = new Audio(this.soundUrls[name]);
        audio.volume = Math.max(0, Math.min(1.0, volume * this.masterVolume));
        audio.play().catch(() => {});
      } catch (_) {}
      return;
    }

    const buffer = this.buffers.get(name);
    if (!buffer) {
      // Fallback HTML5 Audio instantáneo si el buffer Web Audio aún no está cargado
      try {
        const audio = new Audio(this.soundUrls[name]);
        audio.volume = Math.max(0, Math.min(1.0, volume * this.masterVolume));
        audio.play().catch(() => {});
      } catch (_) {}
      return;
    }

    try {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;

      const gain = this.ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1.0, volume * this.masterVolume));

      source.connect(gain);
      gain.connect(this.ctx.destination);

      source.start(0);
    } catch (e) {
      console.warn(`[SoundManager] Error al reproducir ${name}, intentando fallback:`, e);
      try {
        const audio = new Audio(this.soundUrls[name]);
        audio.volume = Math.max(0, Math.min(1.0, volume * this.masterVolume));
        audio.play().catch(() => {});
      } catch (_) {}
    }
  }

  /**
   * Clic acústico de pulsación de tecla o botón táctil DMI
   * (ÉSTE es el único sonido que debe sonar mientras se escribe maquinista, tren, etc.)
   */
  public playClick(): void {
    this.playBuffer('click', 0.7);
  }

  /**
   * Tono S_info (chime de confirmación de inicio de misión o anuncio de baliza)
   * NUNCA debe sonar al rellenar campos de texto o avanzar menús intermedios.
   */
  public playInfo(): void {
    const now = Date.now();
    if (now - this.lastInfoTime < 300) return;
    this.lastInfoTime = now;
    this.playBuffer('info', 0.9);
  }

  /**
   * Alarma S1_toofast (rebase de velocidad permitida)
   */
  public playTooFast(): void {
    if (this.muted || this.isWarningPlaying) return;
    const now = Date.now();
    if (this.overspeedSource || now - this.lastTooFastTime < 2000) return;

    const buf = this.buffers.get('toofast');
    if (buf && this.ctx && this.ctx.state === 'running') {
      try {
        this.lastTooFastTime = now;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const gain = this.ctx.createGain();
        gain.gain.value = this.masterVolume;
        src.connect(gain);
        gain.connect(this.ctx.destination);
        this.overspeedSource = src;
        src.onended = () => {
          if (this.overspeedSource === src) this.overspeedSource = null;
        };
        src.start(0);
        return;
      } catch (_) {}
    }

    const audio = this.overspeedAudio ??= new Audio('./sounds/S1_toofast.wav');
    if (!audio.paused) return;
    this.lastTooFastTime = now;
    audio.currentTime = 0;
    audio.volume = this.masterVolume;
    audio.play().catch(() => {});
  }

  public startOverspeed(): void {
    if (this.isOverspeedPlaying || this.muted) return;
    this.isOverspeedPlaying = true;
    this.playTooFast();
  }

  public stopOverspeed(): void {
    this.isOverspeedPlaying = false;
    if (this.overspeedSource) {
      try {
        this.overspeedSource.stop();
        this.overspeedSource.disconnect();
      } catch (_) {}
      this.overspeedSource = null;
    }
    this.overspeedAudio?.pause();
  }

  /**
   * Alarma S2_warning continua en bucle (curva de frenado o pre-intervención)
   */
  public startWarning(): void {
    if (this.isWarningPlaying || this.muted) return;
    if (!this.ctx || !this.initialized) {
      this.init().then(() => { if (this.ctx) this.startWarning(); });
      return;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const buffer = this.buffers.get('warning');
    if (!buffer) return;

    try {
      this.warningSource = this.ctx.createBufferSource();
      this.warningSource.buffer = buffer;
      this.warningSource.loop = true;

      this.warningGain = this.ctx.createGain();
      this.warningGain.gain.value = 0.35 * this.masterVolume;

      this.warningSource.connect(this.warningGain);
      this.warningGain.connect(this.ctx.destination);

      this.warningSource.start(0);
      this.isWarningPlaying = true;
    } catch (e) {
      console.warn('[SoundManager] Error al iniciar S2_warning loop:', e);
    }
  }

  public stopWarning(): void {
    if (!this.isWarningPlaying || !this.warningSource) return;

    try {
      this.warningSource.stop();
      this.warningSource.disconnect();
      this.warningSource = null;
      this.isWarningPlaying = false;
    } catch (e) {
      console.warn('[SoundManager] Error al detener S2_warning loop:', e);
    }
  }

  public playSchnarre(): void {
    this.playBuffer('schnarre', 0.7);
  }

  public playAsfaCorto(): void {
    this.playBuffer('asfa_corto', 0.8);
  }

  public playAsfaRec(): void {
    this.playBuffer('asfa_rec', 0.8);
  }

  public playEmergencyBrake(): void {
    this.playBuffer('lzb_emergency', 1.0);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopWarning();
      this.stopOverspeed();
    }
    this.muteListeners.forEach((fn) => {
      try { fn(muted); } catch (_) {}
    });
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1.0, volume));
    if (this.overspeedAudio) this.overspeedAudio.volume = this.masterVolume;
    if (this.warningGain) {
      this.warningGain.gain.value = 0.35 * this.masterVolume;
    }
  }

  public getVolume(): number {
    return this.masterVolume;
  }
}

export const soundManager = new SoundManager();
