'use strict';

const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

const { app, BrowserWindow, ipcMain, globalShortcut, screen, session, shell, systemPreferences } = require('electron');
const { transcribe, testApiKey } = require('./transcribe');
const { injectText } = require('./inject');
const { startForegroundWatcher } = require('./foreground');
const config = require('./config');

/** @type {import('child_process').ChildProcess | null} */
let fgWatcher = null;

/** @type {BrowserWindow | null} */
let settingsWin = null;

// Carga el .env desde la primera ubicacion que exista: en desarrollo (raiz del
// proyecto) o, ya empaquetado, junto al ejecutable / en los recursos / userData.
// Asi la API key nunca se incrusta en el binario y el usuario la deja en su .env.
function loadEnv() {
  const candidates = [
    path.join(__dirname, '..', '.env'),
    path.join(path.dirname(app.getPath('exe')), '.env'),
    process.resourcesPath ? path.join(process.resourcesPath, '.env') : null,
    path.join(app.getPath('userData'), '.env')
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      dotenv.config({ path: p });
      return p;
    }
  }
  return null;
}

const WIDTH = 250;
const HEIGHT = 64;
const COLLAPSED_W = 96; // micro + boton de expandir

/** @type {BrowserWindow | null} */
let win = null;

// Ancho objetivo actual (constante por estado). Nunca se lee de getBounds para
// evitar la acumulacion de redondeo DIP/pixel en pantallas con escala fraccional.
let viewWidth = WIDTH;

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const x = Math.round(workArea.x + (workArea.width - WIDTH) / 2);
  const y = Math.round(workArea.y + workArea.height - HEIGHT - 48);

  const isMac = process.platform === 'darwin';

  win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    minWidth: WIDTH,
    maxWidth: WIDTH,
    minHeight: HEIGHT,
    maxHeight: HEIGHT,
    x,
    y,
    frame: false,
    transparent: true, // sin acrylic: el cristal es CSS, asi la forma de pildora queda limpia
    backgroundColor: '#00000000',
    roundedCorners: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false, // clave: no roba el foco del campo de destino
    hasShadow: false,
    alwaysOnTop: true,
    // macOS: desenfoque real del fondo (equivalente al acrylic de Win11).
    ...(isMac ? { vibrancy: 'hud', visualEffectState: 'active' } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // Bloquea cualquier zoom de contenido (evita que "crezca" al presionar).
  win.webContents.on('did-finish-load', () => {
    win.webContents.setZoomFactor(1);
    win.webContents.setVisualZoomLevelLimits(1, 1);
  });
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 420,
    height: 430,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: 'Ajustes — Whisper Global',
    backgroundColor: '#1b1d25',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'settings-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  settingsWin.setMenuBarVisibility(false);
  settingsWin.loadFile(path.join(__dirname, '..', 'renderer', 'settings.html'));
  settingsWin.on('closed', () => { settingsWin = null; });
}

function registerShortcuts() {
  // Atajo global para grabar/parar sin tocar el mouse.
  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    if (win) win.webContents.send('toggle-record');
  });
}

function grantMediaPermissions() {
  const s = session.defaultSession;
  s.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(permission === 'media' || permission === 'audioCapture');
  });
  s.setPermissionCheckHandler((_wc, permission) => {
    return permission === 'media' || permission === 'audioCapture';
  });
}

async function ensureMicrophoneAccess() {
  if (process.platform !== 'darwin') {
    return { ok: true, status: 'granted' };
  }

  let status = systemPreferences.getMediaAccessStatus('microphone');
  if (status === 'granted') {
    return { ok: true, status };
  }
  if (status === 'denied' || status === 'restricted') {
    return { ok: false, status };
  }

  try {
    const granted = await systemPreferences.askForMediaAccess('microphone');
    status = systemPreferences.getMediaAccessStatus('microphone');
    return { ok: granted && status === 'granted', status };
  } catch (err) {
    return { ok: false, status, error: String(err && err.message ? err.message : err) };
  }
}

app.whenReady().then(() => {
  loadEnv();

  // macOS: app accesoria (sin icono en el Dock) para que la ventana flotante
  // no robe el foco de la app donde se escribe.
  if (process.platform === 'darwin' && app.dock) app.dock.hide();

  grantMediaPermissions();
  createWindow();
  registerShortcuts();
  fgWatcher = startForegroundWatcher(() => win); // detecta a donde se escribira

  // Primer arranque sin key configurada -> abre Ajustes.
  if (!config.load().apiKey) openSettings();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (fgWatcher) { try { fgWatcher.kill(); } catch { /* noop */ } }
});
app.on('window-all-closed', () => app.quit());

// ---- IPC ----

// Recibe el audio grabado, transcribe e inyecta el texto en el campo activo.
ipcMain.handle('transcribe-and-inject', async (_e, audioBytes) => {
  try {
    const buffer = Buffer.from(audioBytes);
    const text = (await transcribe(buffer)).trim();
    if (text) await injectText(text);
    return { ok: true, text };
  } catch (err) {
    console.error('[whisper-global]', err);
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});

ipcMain.handle('microphone:ensure-access', ensureMicrophoneAccess);

// Arrastre manual de la ventana (no-activable: no podemos usar -webkit-app-region).
ipcMain.handle('drag-start', () => (win ? win.getPosition() : [0, 0]));
ipcMain.on('set-position', (_e, x, y) => {
  // Aplica SIEMPRE el ancho objetivo constante (no se lee de la ventana) ->
  // sin acumulacion de redondeo en pantallas con escala fraccional (125/150%).
  if (win) win.setBounds({ x: Math.round(x), y: Math.round(y), width: viewWidth, height: HEIGHT });
});

// Modo acordeon: encoge la ventana a solo el circulo (anclado en su posicion).
ipcMain.on('set-collapsed', (_e, collapsed) => {
  if (!win) return;
  viewWidth = collapsed ? COLLAPSED_W : WIDTH;
  const [x, y] = win.getPosition();
  win.setMinimumSize(viewWidth, HEIGHT);
  win.setMaximumSize(viewWidth, HEIGHT);
  win.setBounds({ x, y, width: viewWidth, height: HEIGHT });
});

// ---- Ajustes ----
ipcMain.on('open-settings', openSettings);
ipcMain.handle('settings:get', () => config.load());
ipcMain.handle('settings:save', (_e, data) => {
  config.save(data || {});
  return { ok: true };
});
ipcMain.handle('settings:test', (_e, data) => testApiKey((data && data.apiKey || '').trim()));
ipcMain.on('settings:close', () => {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.close();
});
ipcMain.on('open-external', (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) shell.openExternal(url);
});

ipcMain.on('quit', () => app.quit());
