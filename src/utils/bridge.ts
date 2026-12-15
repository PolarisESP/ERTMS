// Electron can open the desktop DMI from disk if its local web server is unavailable.
export function telemetryUrl(path: '/data' | '/data/all'): string {
  if (window.location.protocol === 'file:') return `http://127.0.0.1:8085${path}`;
  const isElectron = Boolean((window as any).electronAPI?.isElectron);
  const client = isElectron ? 'desktop' : 'mobile';
  return path === '/data/all' ? `${path}?client=${client}&compact=1` : `${path}?client=${client}`;
}

export function isLocalDesktopOrigin(): boolean {
  const { protocol, hostname } = window.location;
  return protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

export async function selectSimulatorRoute(id: string): Promise<boolean> {
  try {
    return (await fetch(controlUrl('/control/route'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })).ok;
  } catch { return false; }
}

function controlUrl(path: '/control/route' | '/control/emergency' | '/control/sbi' | '/control/asfa' | '/control/radio'): string {
  return window.location.protocol === 'file:' ? `http://127.0.0.1:8085${path}` : path;
}

export function setSimulatorEmergencyBrake(active: boolean): void {
  if (window.location.protocol === 'file:' && !isLocalDesktopOrigin()) return;
  void fetch(controlUrl('/control/emergency'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active }),
  }).catch(() => {});
}

export function setSimulatorServiceBrake(active: boolean): void {
  if (window.location.protocol === 'file:' && !isLocalDesktopOrigin()) return;
  void fetch(controlUrl('/control/sbi'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active }),
  }).catch(() => {});
}

export function sendAsfaAction(action: 'rec' | 'rearme' | 'rebase' | 'aumento' | 'modo' | 'conex' | 'alarma', value = 1): void {
  if (window.location.protocol === 'file:' && !isLocalDesktopOrigin()) return;
  void fetch(controlUrl('/control/asfa'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, value }),
  }).catch(() => {});
}

export async function acknowledgeAsfaEvent(eventId: string, key: string): Promise<boolean> {
  try {
    const response = await fetch(controlUrl('/control/asfa'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ack_event', eventId, key }),
    });
    return response.ok;
  } catch { return false; }
}

export async function requestRadioPass(reverse = false): Promise<{ ok: boolean; message?: string; outcome?: 'granted' | 'denied' | 'sent' | 'error' }> {
  if (window.location.protocol === 'file:' && !isLocalDesktopOrigin()) {
    return { ok: false, message: 'Origen local no disponible', outcome: 'error' };
  }
  try {
    const res = await fetch(controlUrl('/control/radio'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reverse }),
    });
    if (!res.ok) return { ok: false, message: `HTTP ${res.status}`, outcome: 'error' };
    const data = await res.json();
    return { ok: Boolean(data?.ok), message: data?.message, outcome: data?.outcome };
  } catch {
    return { ok: false, message: 'Puente RailDriver no disponible', outcome: 'error' };
  }
}
