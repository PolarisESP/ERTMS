export interface MirrorEnvelope {
  seq: number;
  updatedAt: number;
  sourceId: string | null;
  state: any | null;
  mobileConnected?: boolean;
  mobileCount?: number;
}

type TelemetryListener = (payload: any) => void;
type MirrorListener = (envelope: MirrorEnvelope) => void;

class TelemetryStreamClient {
  private es: EventSource | null = null;
  private telemetryListeners = new Set<TelemetryListener>();
  private mirrorListeners = new Set<MirrorListener>();
  private lastMirror: MirrorEnvelope | null = null;
  private lastTelemetryAt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  public get clientRole(): 'desktop' | 'mobile' {
    if (typeof window === 'undefined') return 'desktop';
    return (window as any).electronAPI?.isElectron ? 'desktop' : 'mobile';
  }

  public canUseSse(): boolean {
    return typeof window !== 'undefined'
      && window.location.protocol !== 'file:'
      && typeof EventSource !== 'undefined';
  }

  public hasRecentTelemetry(maxAgeMs = 1500): boolean {
    return this.lastTelemetryAt > 0 && (Date.now() - this.lastTelemetryAt) <= maxAgeMs;
  }

  public getLatestMirror(): MirrorEnvelope | null {
    return this.lastMirror;
  }

  private ensureConnected(): void {
    if (!this.canUseSse() || this.es) return;
    const url = `/api/stream?client=${this.clientRole}`;
    try {
      const es = new EventSource(url);
      this.es = es;

      es.addEventListener('telemetry', (evt: MessageEvent) => {
        try {
          const parsed = JSON.parse(evt.data);
          this.lastTelemetryAt = Date.now();
          for (const cb of this.telemetryListeners) cb(parsed);
        } catch (_) {}
      });

      es.addEventListener('mirror', (evt: MessageEvent) => {
        try {
          const parsed: MirrorEnvelope = JSON.parse(evt.data);
          this.lastMirror = parsed;
          for (const cb of this.mirrorListeners) cb(parsed);
        } catch (_) {}
      });

      es.onerror = () => {
        if (es.readyState === EventSource.CLOSED) {
          this.closeStream();
          this.scheduleReconnect();
        }
      };
    } catch (_) {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || (this.telemetryListeners.size === 0 && this.mirrorListeners.size === 0)) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.telemetryListeners.size > 0 || this.mirrorListeners.size > 0) {
        this.ensureConnected();
      }
    }, 1000);
  }

  private closeStream(): void {
    if (this.es) {
      try { this.es.close(); } catch (_) {}
      this.es = null;
    }
  }

  private maybeTeardown(): void {
    if (this.telemetryListeners.size === 0 && this.mirrorListeners.size === 0) {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.closeStream();
    }
  }

  public subscribeTelemetry(cb: TelemetryListener): () => void {
    this.telemetryListeners.add(cb);
    this.ensureConnected();
    return () => {
      this.telemetryListeners.delete(cb);
      this.maybeTeardown();
    };
  }

  public subscribeMirror(cb: MirrorListener): () => void {
    this.mirrorListeners.add(cb);
    this.ensureConnected();
    if (this.lastMirror) cb(this.lastMirror);
    return () => {
      this.mirrorListeners.delete(cb);
      this.maybeTeardown();
    };
  }
}

export const telemetryStream = new TelemetryStreamClient();
