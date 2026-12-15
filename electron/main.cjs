const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');
const { serveTelemetry } = require('./telemetry.cjs');
const { ErtmsUpdater, getEffectiveVersionInfo, compareSemver } = require('./updater.cjs');

// Permitir reproducción de audio inmediata en Electron sin requerir clic previo
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Evitar congelación cuando la ventana pierde el foco (p. ej. Train Simulator en primer plano)
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
if (process.platform === 'win32') {
  app.setAppUserModelId('ertms.dmi.desktop');
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.bmp': 'image/bmp',
  '.woff2': 'font/woff2',
};

let mainWindow = null;
let pythonProcess = null;
let httpServer = null;
let isAlwaysOnTop = true;
const updater = new ErtmsUpdater();

function getEffectiveDistPath() {
  try {
    const { distOverrideVersion, pkgVersion } = getEffectiveVersionInfo();
    if (distOverrideVersion && compareSemver(distOverrideVersion, pkgVersion) > 0) {
      const overridePath = path.join(app.getPath('userData'), 'dist-override');
      if (fs.existsSync(overridePath)) {
        return overridePath;
      }
    }
  } catch (_) {}
  return path.resolve(__dirname, '..', 'dist');
}

// Helper to find local LAN IP addresses (Wi-Fi, Ethernet), deprioritizing virtual/VPN adapters
function getLocalIps() {
  const interfaces = os.networkInterfaces();
  const results = [];
  const virtualMacPrefixes = ['0a:00:27', '00:50:56', '00:0c:29', '00:15:5d', '02:50:14'];
  const virtualNameRe = /virtual|vmware|vbox|vethernet|hyper-v|wsl|radmin|hamachi|zerotier|tailscale|wireguard|tun|tap|loopback/i;
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name]) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        const mac = (net.mac || '').toLowerCase();
        const isVirtual = virtualNameRe.test(name) ||
          virtualMacPrefixes.some(p => mac.startsWith(p)) ||
          net.address.startsWith('192.168.56.');
        const isWifi = /wi-?fi|wlan/i.test(name);
        const isEth = /ethernet/i.test(name);
        const isCommonLan = net.address.startsWith('192.168.') || net.address.startsWith('10.');
        let priority = 3;
        if (!isVirtual && isCommonLan) {
          priority = isWifi ? 0 : (isEth ? 1 : 2);
        } else if (!isVirtual) {
          priority = 2;
        } else if (isCommonLan) {
          priority = 4;
        }
        results.push({
          address: net.address,
          name: name,
          priority
        });
      }
    }
  }
  results.sort((a, b) => a.priority - b.priority);
  return results.map(r => ({ address: r.address, name: r.name }));
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
    res.end(content);
  });
}

// Start local static HTTP server if Vite isn't serving dist
function startLocalServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (serveTelemetry(req, res, { changelogPath: path.join(getEffectiveDistPath(), 'changelog.json') })) return;
      const reqUrl = (req.url || '/').split('?')[0];
      if (reqUrl === '/api/lan-info') {
        const body = JSON.stringify({ ips: getLocalIps(), port: 3000 });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(body);
        return;
      }

      const distPath = getEffectiveDistPath();
      const distPrefix = distPath + path.sep;
      const indexPath = path.join(distPath, 'index.html');

      let safeRel = '/';
      try {
        safeRel = decodeURIComponent(reqUrl);
      } catch (_) {}
      const relClean = safeRel.replace(/^\/+/, '');
      const candidate = relClean ? path.resolve(distPath, relClean) : indexPath;
      const inDist = candidate === distPath || candidate.startsWith(distPrefix);

      if (inDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        sendFile(res, candidate);
      } else {
        sendFile(res, indexPath);
      }
    });

    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log('Port 3000 already in use (dev or previous instance). Using existing server.');
      } else {
        console.error('HTTP server error:', err);
      }
      resolve(false);
    });

    server.once('listening', () => {
      httpServer = server;
      console.log('Static server running on port 3000 for LAN / Mobile');
      resolve(true);
    });

    try {
      server.listen(3000, '0.0.0.0');
    } catch (e) {
      console.log('Port 3000 listen exception:', e.message);
      resolve(false);
    }
  });
}

function findPackagedBridge() {
  const candidates = [];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'bridge', 'ERTMS-Bridge.exe'));
  }
  candidates.push(path.join(__dirname, '..', 'bridge', 'ERTMS-Bridge.exe'));
  return candidates.find((p) => fs.existsSync(p)) || null;
}

// Check and spawn RailDriver bridge (packaged EXE first, then py -3.11 in dev)
function ensurePythonBridge() {
  let settled = false;
  const startBridge = () => {
    if (settled) return;
    settled = true;
    const bridgeExe = findPackagedBridge();
    if (bridgeExe) {
      console.log('Starting packaged ERTMS-Bridge.exe...');
      pythonProcess = spawn(bridgeExe, [], {
        cwd: path.dirname(bridgeExe),
        windowsHide: true,
        stdio: 'ignore',
      });
    } else {
      console.log('Python bridge not detected, starting server/connecterandsender.py...');
      const pythonScript = path.join(__dirname, '..', 'server', 'connecterandsender.py');
      pythonProcess = spawn('py', ['-3.11', pythonScript], {
        cwd: path.join(__dirname, '..', 'server'),
        windowsHide: true,
        stdio: 'ignore',
      });
    }
    pythonProcess.on('error', (err) => {
      console.error('Failed to spawn bridge process:', err);
    });
  };

  const req = http.get('http://127.0.0.1:8085/data/all', (res) => {
    res.resume();
    if (!settled) {
      settled = true;
      console.log('Bridge is already running on port 8085.');
    }
  });
  req.setTimeout(500, () => {
    req.destroy(new Error('timeout'));
  });
  req.on('error', startBridge);
}

function resolveWindowIcon() {
  const distPath = getEffectiveDistPath();
  const candidates = [
    path.join(__dirname, 'ertms.ico'),
    path.join(distPath, 'symbols', 'Mode', 'MO_03.png'),
    path.join(__dirname, '..', 'dist', 'symbols', 'Mode', 'MO_03.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    minWidth: 640,
    minHeight: 520,
    title: 'ERTMS',
    icon: resolveWindowIcon(),
    frame: false,
    transparent: false,
    alwaysOnTop: isAlwaysOnTop,
    backgroundColor: '#031122',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false
    }
  });

  // Always on top level for games
  mainWindow.setAlwaysOnTop(isAlwaysOnTop, 'screen-saver');

  // Load via localhost:3000 HTTP server so /symbols/* and mobile LAN routing match identically
  const devUrl = 'http://localhost:3000';
  mainWindow.loadURL(devUrl).catch(() => {
    const indexPath = path.join(getEffectiveDistPath(), 'index.html');
    mainWindow.loadFile(indexPath);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers
ipcMain.handle('get-lan-ips', () => {
  return getLocalIps();
});

ipcMain.handle('toggle-always-on-top', (_event, enable) => {
  if (mainWindow) {
    isAlwaysOnTop = typeof enable === 'boolean' ? enable : !isAlwaysOnTop;
    mainWindow.setAlwaysOnTop(isAlwaysOnTop, 'screen-saver');
    mainWindow.webContents.send('always-on-top-changed', isAlwaysOnTop);
    return isAlwaysOnTop;
  }
  return false;
});

ipcMain.handle('set-opacity', (_event, opacity) => {
  if (mainWindow) {
    const val = Math.max(0.2, Math.min(1.0, opacity));
    mainWindow.setOpacity(val);
    return val;
  }
  return 1.0;
});

ipcMain.handle('get-app-version', () => {
  return getEffectiveVersionInfo();
});

ipcMain.handle('check-for-updates', async (_event, customUrl) => {
  return await updater.checkForUpdates(customUrl);
});

ipcMain.handle('apply-update', async (event, explicitType) => {
  return await updater.applyUpdate(event.sender, explicitType);
});

ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow) mainWindow.close();
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
}

app.whenReady().then(async () => {
  if (!app.hasSingleInstanceLock()) return;
  ensurePythonBridge();
  await startLocalServer();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  if (pythonProcess && pythonProcess.pid) {
    try {
      if (process.platform === 'win32') {
        const { execSync } = require('child_process');
        execSync(`taskkill /pid ${pythonProcess.pid} /T /F`, { stdio: 'ignore' });
      } else {
        pythonProcess.kill();
      }
    } catch (e) {}
  }
  if (httpServer) {
    try {
      httpServer.close();
    } catch (e) {}
  }
});
