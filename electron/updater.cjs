const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const { pipeline } = require('node:stream/promises');

function getUpdateChannelConfig() {
  let updateRepo = 'PolarisESP/ERTMS';
  let channel = 'beta';
  try {
    const pkgPath = path.resolve(__dirname, '..', 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      if (pkg?.ertmsConfig?.updateRepo) updateRepo = pkg.ertmsConfig.updateRepo;
      if (pkg?.ertmsConfig?.channel) channel = pkg.ertmsConfig.channel;
    }
  } catch (_) {}
  const manifestUrl = process.env.ERTMS_UPDATE_URL ||
    `https://github.com/${updateRepo}/releases/latest/download/update-manifest.json`;
  return { updateRepo, channel, manifestUrl };
}

function getEffectiveVersionInfo() {
  let pkgVersion = '1.0.0';
  try {
    const pkgPath = path.resolve(__dirname, '..', 'package.json');
    if (fs.existsSync(pkgPath)) {
      pkgVersion = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).version || '1.0.0';
    }
  } catch (_) {}

  // Check if dist-override has a different version
  let distOverrideVersion = null;
  const overrideVersionFile = path.join(app.getPath('userData'), 'dist-override', 'version.json');
  if (fs.existsSync(overrideVersionFile)) {
    try {
      const vData = JSON.parse(fs.readFileSync(overrideVersionFile, 'utf-8'));
      // Only load overlays created after the 1.x numbering reset.
      if (vData?.series === 'external-beta' && vData.version) {
        distOverrideVersion = vData.version;
      }
    } catch (_) {}
  }

  const activeVersion = distOverrideVersion && compareSemver(distOverrideVersion, pkgVersion) > 0
    ? distOverrideVersion
    : pkgVersion;
  const { updateRepo, channel } = getUpdateChannelConfig();

  return {
    pkgVersion,
    distOverrideVersion,
    activeVersion,
    updateRepo,
    channel,
  };
}

function compareSemver(v1, v2) {
  const p1 = (v1 || '0.0.0').replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const p2 = (v2 || '0.0.0').replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
    const num1 = p1[i] || 0;
    const num2 = p2[i] || 0;
    if (num1 > num2) return 1;
    if (num1 < num2) return -1;
  }
  const pre1 = v1?.includes('-beta') || false;
  const pre2 = v2?.includes('-beta') || false;
  return Number(pre2) - Number(pre1);
}

function fetchUrl(targetUrl, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    // If it's a local file path
    if (targetUrl.startsWith('file://') || targetUrl.startsWith('/') || /^[a-zA-Z]:\\/.test(targetUrl)) {
      const filePath = targetUrl.replace(/^file:\/\//, '');
      fs.readFile(filePath, (err, data) => {
        if (err) reject(err);
        else resolve(data);
      });
      return;
    }

    const client = targetUrl.startsWith('https://') ? https : http;
    const req = client.get(targetUrl, { headers: { 'User-Agent': 'ERTMS-Updater/1.0' } }, (res) => {
      // Follow redirects (301, 302, 307, 308)
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let redirectUrl = res.headers.location;
        if (!redirectUrl.startsWith('http://') && !redirectUrl.startsWith('https://')) {
          redirectUrl = new URL(redirectUrl, targetUrl).toString();
        }
        res.resume();
        fetchUrl(redirectUrl, timeoutMs).then(resolve).catch(reject);
        return;
      }

      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode} al descargar ${targetUrl}`));
        return;
      }

      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('error', reject);
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Timeout de red conectando con ${targetUrl}`));
    });

    req.on('error', reject);
  });
}

function downloadToFile(targetUrl, destPath, onProgress, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    // Local copy support for testing
    if (targetUrl.startsWith('file://') || targetUrl.startsWith('/') || /^[a-zA-Z]:\\/.test(targetUrl)) {
      const srcPath = targetUrl.replace(/^file:\/\//, '');
      try {
        const stat = fs.statSync(srcPath);
        fs.copyFileSync(srcPath, destPath);
        if (onProgress) onProgress({ percent: 100, downloaded: stat.size, total: stat.size });
        resolve(destPath);
      } catch (e) {
        reject(e);
      }
      return;
    }

    const client = targetUrl.startsWith('https://') ? https : http;
    const req = client.get(targetUrl, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let redirectUrl = res.headers.location;
        if (!redirectUrl.startsWith('http://') && !redirectUrl.startsWith('https://')) {
          redirectUrl = new URL(redirectUrl, targetUrl).toString();
        }
        res.resume();
        downloadToFile(redirectUrl, destPath, onProgress, timeoutMs).then(resolve).catch(reject);
        return;
      }

      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode} al descargar ${targetUrl}`));
        return;
      }

      const total = parseInt(res.headers['content-length'] || '0', 10);
      let downloaded = 0;

      res.on('data', (chunk) => {
        downloaded += chunk.length;
        if (onProgress && total > 0) {
          const percent = Math.min(100, Math.round((downloaded / total) * 100));
          onProgress({ percent, downloaded, total });
        }
      });

      pipeline(res, fs.createWriteStream(destPath)).then(() => resolve(destPath)).catch(err => {
        try { fs.unlinkSync(destPath); } catch (_) {}
        reject(err);
      });
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Timeout durante la descarga de ${targetUrl}`));
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

async function publishedManifest(config, read = fetchUrl) {
  const { updateRepo, channel } = config;
  // La API de GitHub tiene límites de uso y puede responder 403 sin que exista
  // un problema con la actualización. El manifiesto publicado en el repositorio
  // es la vía principal y permite que el actualizador siga funcionando.
  const [owner, repo] = updateRepo.split('/');
  const branchManifest = channel === 'beta'
    ? `https://raw.githubusercontent.com/${owner}/${repo}/main/beta-update.json`
    : `https://raw.githubusercontent.com/${owner}/${repo}/main/update-manifest.json`;
  try {
    const manifest = JSON.parse(await read(branchManifest, 15000));
    if ((manifest.channel || 'stable') === channel) return manifest;
  } catch (_) {}
  const api = `https://api.github.com/repos/${updateRepo}/releases`;
  // GitHub's latest endpoint omits prereleases. Match the manifest channel even
  // for older beta builds published as ordinary releases with arbitrary tags.
  for (let page = 1; ; page++) {
    const releases = JSON.parse(await read(`${api}?per_page=30&page=${page}`, 15000));
    for (const release of releases) {
      if (release.draft || (channel === 'stable' && release.prerelease)) continue;
      const assets = release.assets || [];
      const meta = assets.find(a => a.name === 'update-manifest.json');
      if (!meta) continue;
      const manifest = JSON.parse(await read(meta.browser_download_url, 15000));
      if ((manifest.channel || 'stable') !== channel) continue;
      for (const part of ['dist', 'installer']) {
        if (!manifest[part]) continue;
        const asset = assets.find(a => a.name === manifest[part].filename);
        if (!asset) throw new Error(`Falta ${manifest[part].filename} en la publicación ${release.tag_name}.`);
        manifest[part].url = asset.browser_download_url;
      }
      return manifest;
    }
    if (releases.length < 30) throw new Error(`No hay una publicación con manifiesto para el canal ${channel} en ${updateRepo}.`);
  }
}

function computeSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (d) => hash.update(d));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

class ErtmsUpdater {
  constructor() {
    this.cachedManifest = null;
    this.isChecking = false;
    this.isDownloading = false;
  }

  async checkForUpdates(customUrl) {
    if (this.isChecking) return { checking: true };
    this.isChecking = true;

    try {
      this.cachedManifest = null;
      const manifestUrl = customUrl || process.env.ERTMS_UPDATE_URL;
      const manifest = manifestUrl ? JSON.parse(await fetchUrl(manifestUrl, 15000))
        : await publishedManifest(getUpdateChannelConfig());
      this.cachedManifest = manifest;

      const { activeVersion, pkgVersion } = getEffectiveVersionInfo();
      const targetVersion = manifest.version || manifest.distVersion;
      if (!targetVersion) throw new Error('Manifiesto sin versión');

      const hasUpdate = compareSemver(targetVersion, activeVersion) > 0;
      
      // Determine if a hot dist update is sufficient or full installer is required
      let updateType = 'dist';
      if (manifest.installer && manifest.installer.version) {
        if (compareSemver(manifest.installer.version, pkgVersion) > 0 && manifest.requireFullInstaller) {
          updateType = 'full';
        }
      }

      return {
        hasUpdate,
        currentVersion: activeVersion,
        targetVersion,
        updateType,
        releaseDate: manifest.releaseDate || 'Reciente',
        changelog: manifest.changelog || manifest.notes || 'Mejoras y correcciones generales',
        downloadSizeBytes: updateType === 'dist'
          ? (manifest.dist?.sizeBytes || 0)
          : (manifest.installer?.sizeBytes || 0),
        dist: manifest.dist,
        installer: manifest.installer,
      };
    } catch (err) {
      console.log('Update check info/silent-bypass:', err.message);
      return {
        hasUpdate: false,
        error: err.message,
      };
    } finally {
      this.isChecking = false;
    }
  }

  async applyUpdate(senderWebContents, explicitType) {
    if (this.isDownloading) throw new Error('Ya se está descargando una actualización.');
    if (!this.cachedManifest) {
      const checkRes = await this.checkForUpdates();
      if (!checkRes.hasUpdate) {
        throw new Error('No hay actualizaciones pendientes disponibles.');
      }
    }

    const manifest = this.cachedManifest;
    const { pkgVersion } = getEffectiveVersionInfo();
    const useFull = explicitType === 'full' || (
      manifest.installer?.version &&
      compareSemver(manifest.installer.version, pkgVersion) > 0 &&
      manifest.requireFullInstaller
    );

    this.isDownloading = true;

    const sendStatus = (status, percent = 0, detail = '') => {
      if (senderWebContents && !senderWebContents.isDestroyed()) {
        senderWebContents.send('update-status', { status, percent, detail });
      }
    };

    try {
      if (!useFull && manifest.dist) {
        // Hot-reload dist update
        sendStatus('downloading', 0, 'Descargando actualización ultraligera...');
        const tempZip = path.join(app.getPath('temp'), `ertms_dist_${Date.now()}.zip`);

        await downloadToFile(manifest.dist.url, tempZip, ({ percent }) => {
          sendStatus('downloading', percent, `Descargando: ${percent}%`);
        });

        sendStatus('verifying', 100, 'Verificando integridad SHA-256...');
        if (manifest.dist.sha256) {
          const hash = await computeSha256(tempZip);
          if (hash.toLowerCase() !== manifest.dist.sha256.toLowerCase()) {
            throw new Error(`Verificación SHA-256 fallida. Esperado: ${manifest.dist.sha256}, Obtenido: ${hash}`);
          }
        }

        sendStatus('extracting', 100, 'Aplicando actualización en dist-override...');
        const overrideDir = path.join(app.getPath('userData'), 'dist-override');
        fs.mkdirSync(overrideDir, { recursive: true });

        // Extract with Windows native tar.exe
        const extractCmd = `tar.exe -xf "${tempZip}" -C "${overrideDir}"`;
        execSync(extractCmd, { windowsHide: true });

        // Write version metadata
        const versionMeta = {
          series: 'external-beta',
          version: manifest.dist.version || manifest.version,
          updatedAt: new Date().toISOString(),
          distSha256: manifest.dist.sha256,
        };
        fs.writeFileSync(
          path.join(overrideDir, 'version.json'),
          JSON.stringify(versionMeta, null, 2),
          'utf-8'
        );

        try { fs.unlinkSync(tempZip); } catch (_) {}

        sendStatus('ready', 100, '¡Actualización completada! Recargando ERTMS...');

        // Reload all browser windows after a brief delay
        setTimeout(() => {
          const windows = BrowserWindow.getAllWindows();
          for (const win of windows) {
            win.webContents.reload();
          }
        }, 1200);

        return { success: true, type: 'dist', version: versionMeta.version };

      } else if (manifest.installer) {
        // Full binary update
        const tmpDir = app.getPath('temp');
        const tempSetupName = `ERTMS_Setup_Update_${Date.now()}.exe`;
        const tempSetup = path.join(tmpDir, tempSetupName);

        // Cleanup older temporary setup downloads (excluding current target)
        try {
          for (const fname of fs.readdirSync(tmpDir)) {
            if (fname !== tempSetupName && /^ERTMS_Setup_Update_\d+\.exe$/i.test(fname)) {
              try { fs.unlinkSync(path.join(tmpDir, fname)); } catch (_) {}
            }
          }
        } catch (_) {}

        sendStatus('downloading', 0, 'Descargando instalador completo ERTMS...');
        await downloadToFile(manifest.installer.url, tempSetup, ({ percent }) => {
          sendStatus('downloading', percent, `Descargando instalador: ${percent}%`);
        });

        sendStatus('verifying', 100, 'Verificando integridad del instalador...');
        if (manifest.installer.sha256) {
          const hash = await computeSha256(tempSetup);
          if (hash.toLowerCase() !== manifest.installer.sha256.toLowerCase()) {
            throw new Error(`Verificación SHA-256 fallida en instalador. Esperado: ${manifest.installer.sha256}, Obtenido: ${hash}`);
          }
        }
        if (!fs.existsSync(tempSetup)) {
          throw new Error(`No se encontró el instalador descargado en ${tempSetup}`);
        }

        sendStatus('installing', 100, 'Lanzando actualización silenciosa y reiniciando...');

        const installDir = path.dirname(process.execPath);
        const args = [
          '--silent',
          '--dir', installDir,
          '--no-shortcuts',
          '--relaunch',
        ];

        // Wait for actual spawn before exiting Electron so missing/blocked EXEs report cleanly
        await new Promise((resolve, reject) => {
          const installerProc = spawn(tempSetup, args, {
            detached: true,
            stdio: 'ignore',
            windowsHide: false,
          });
          installerProc.once('error', (err) => reject(err));
          installerProc.once('spawn', () => {
            installerProc.unref();
            setTimeout(() => {
              app.quit();
            }, 250);
            resolve();
          });
        });

        return { success: true, type: 'full', version: manifest.version };
      } else {
        throw new Error('El manifiesto de actualización no contiene ni "dist" ni "installer".');
      }

    } catch (err) {
      sendStatus('error', 0, err.message);
      throw err;
    } finally {
      this.isDownloading = false;
    }
  }
}

module.exports = {
  ErtmsUpdater,
  getEffectiveVersionInfo,
  compareSemver,
  publishedManifest,
};
