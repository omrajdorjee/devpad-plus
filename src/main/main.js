'use strict';

const path = require('node:path');
const fs = require('node:fs');
const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  clipboard,
  shell,
  net,
  screen,
} = require('electron');
const { autoUpdater } = require('electron-updater');
const { JsonStore } = require('./store');

const isDev = process.argv.includes('--dev');
const RENDERER_HTML = path.join(__dirname, '..', 'renderer', 'index.html');
const MAX_STATE_BYTES = 8 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
const MAX_OLLAMA_PROMPT_CHARS = 120000;
const MAX_OLLAMA_RESPONSE_BYTES = 5 * 1024 * 1024;
const OLLAMA_FORMAT_TIMEOUT_MS = 120000;
const OLLAMA_STATUS_TIMEOUT_MS = 5000;

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {Map<string, BrowserWindow>} */
const detachedWindows = new Map();
/** @type {Map<string, BrowserWindow>} */
const floatingWindows = new Map();
/** @type {JsonStore | null} */
let workspaceStore = null;
/** @type {JsonStore | null} */
let windowStore = null;

let updaterReady = false;

/** electron-builder sets these only for the portable target. */
function isPortableBuild() {
  return Boolean(process.env.PORTABLE_EXECUTABLE_DIR || process.env.PORTABLE_EXECUTABLE_FILE);
}

const PORTABLE_UPDATE_MESSAGE =
  'The portable build does not auto-update. Install the latest installer to update.';

// electron-updater cannot install updates over a .deb package on Linux.
const LINUX_DEB_UPDATE_MESSAGE =
  'The .deb build does not auto-update. Install the latest .deb from the releases page to update.';

let lastUpdateStatus = {
  state: 'idle',
  message: isPortableBuild()
    ? PORTABLE_UPDATE_MESSAGE
    : process.platform === 'linux' && process.env.APPIMAGE
      ? 'Updates are checked against the feed configured for this build.'
      : process.platform === 'linux' && app.isPackaged
        ? LINUX_DEB_UPDATE_MESSAGE
        : app.isPackaged
          ? 'Updates are checked against the feed configured for this build.'
          : 'Update checks are available in the installed desktop app.',
};

app.setAppUserModelId('com.devpadplus.app');

// Packaged apps can be launched without a console; ignore writes to a broken pipe.
process.stdout?.on('error', () => {});
process.stderr?.on('error', () => {});

function sendUpdateStatus(status) {
  lastUpdateStatus = { ...lastUpdateStatus, ...status };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:status', lastUpdateStatus);
  }
}

/** True when a real update feed is configured (env override or non-placeholder app-update.yml). */
function updaterConfigured() {
  if (process.env.DEV_PAD_UPDATE_URL) return true;
  try {
    const config = fs.readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf8');
    return !config.includes('updates.example.com');
  } catch {
    return false;
  }
}

function configureUpdater() {
  if (updaterReady) return;
  updaterReady = true;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  // Avoid console writes (a closed stdout pipe can crash the main process with EPIPE).
  autoUpdater.logger = { info() {}, warn() {}, error() {}, debug() {} };

  const feedUrl = process.env.DEV_PAD_UPDATE_URL;
  if (feedUrl && /^https?:\/\//i.test(feedUrl)) {
    // A runtime feed override also needs its own update config (portable/unpacked builds
    // may not ship resources/app-update.yml, and the downloader reads it for its cache dir).
    try {
      const configPath = path.join(app.getPath('userData'), 'devpad-update-feed.yml');
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(
        configPath,
        `provider: generic\nurl: ${feedUrl}\nupdaterCacheDirName: devpad-plus-updater\n`,
        'utf8'
      );
      autoUpdater.updateConfigPath = configPath;
    } catch {
      /* fall back to the packaged app-update.yml */
    }
    autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
  }

  autoUpdater.on('checking-for-update', () =>
    sendUpdateStatus({ state: 'checking', message: 'Checking for updates…' })
  );
  autoUpdater.on('update-available', (info) =>
    sendUpdateStatus({
      state: 'available',
      version: info.version,
      message: `Version ${info.version} is available.`,
    })
  );
  autoUpdater.on('update-not-available', () =>
    sendUpdateStatus({
      state: 'current',
      version: app.getVersion(),
      message: 'You are on the latest version.',
    })
  );
  autoUpdater.on('download-progress', (progress) => {
    const percent = Math.round(progress.percent || 0);
    sendUpdateStatus({ state: 'downloading', percent, message: `Downloading update… ${percent}%` });
  });
  autoUpdater.on('update-downloaded', (info) =>
    sendUpdateStatus({
      state: 'downloaded',
      version: info.version,
      message: `Version ${info.version} is ready to install.`,
    })
  );
  autoUpdater.on('error', (error) => {
    const message = error?.message ? `Update failed: ${error.message}` : 'Update failed';
    sendUpdateStatus({ state: 'error', message });
  });
}

function trusted(event) {
  const win = BrowserWindow.fromWebContents(event.sender);
  return Boolean(win && !win.isDestroyed() && event.sender === win.webContents);
}

function windowFor(event) {
  return BrowserWindow.fromWebContents(event.sender) || mainWindow;
}

function broadcastState(state, exceptWin = null) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win === exceptWin) continue;
    win.webContents.send('window:state-sync', state);
  }
}

const RENDERER_PRELOAD = path.join(__dirname, 'preload.js');

function createSecondaryWindow({ mode, id, tabId, sectionId, width, height, extra = {} }) {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : { x: 80, y: 80 };
  const offset = (detachedWindows.size + floatingWindows.size) * 28;
  const params = { mode };
  if (tabId) params.tabId = String(tabId);
  if (sectionId) params.sectionId = String(sectionId);

  const win = new BrowserWindow({
    width,
    height,
    x: parent.x + 40 + offset,
    y: parent.y + 40 + offset,
    minWidth: extra.minWidth ?? 360,
    minHeight: extra.minHeight ?? 240,
    show: false,
    frame: false,
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    backgroundColor: '#2A282F',
    title: 'DevPad++',
    autoHideMenuBar: true,
    ...extra,
    webPreferences: {
      preload: RENDERER_PRELOAD,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile(RENDERER_HTML, { query: params });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  win.once('did-finish-load', () => {
    if (win.isDestroyed()) return;
    win.webContents.send('window:init-mode', {
      mode,
      id,
      tabId: tabId || null,
      sectionId: sectionId || null,
      state: workspaceStore ? workspaceStore.read() : {},
    });
  });
  return win;
}

function nearestEdge(bounds) {
  const display = screen.getDisplayMatching(bounds);
  const area = display.workArea;
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const distances = {
    left: centerX - area.x,
    right: area.x + area.width - centerX,
    top: centerY - area.y,
    bottom: area.y + area.height - centerY,
  };
  return Object.entries(distances).sort((a, b) => a[1] - b[1])[0][0];
}

function pinnedBounds(edge) {
  const cursor = screen.getCursorScreenPoint();
  const area = screen.getDisplayMatching({ x: cursor.x, y: cursor.y, width: 1, height: 1 }).workArea;
  const size = 44;
  const gap = 8;
  switch (edge) {
    case 'right':
      return { x: area.x + area.width - size - gap, y: Math.round(area.y + area.height / 2), width: size, height: size };
    case 'top':
      return { x: Math.round(area.x + area.width / 2), y: area.y + gap, width: size, height: size };
    case 'bottom':
      return { x: Math.round(area.x + area.width / 2), y: area.y + area.height - size - gap, width: size, height: size };
    case 'left':
    default:
      return { x: area.x + gap, y: Math.round(area.y + area.height / 2), width: size, height: size };
  }
}

function ollamaUrl(base, endpoint) {
  const url = new URL(String(base || 'http://127.0.0.1:11434').trim());
  if (!/^https?:$/.test(url.protocol)) throw new Error('Ollama URL must use http or https');
  const pathname = url.pathname.replace(/\/+$/, '').replace(/\/api$/, '');
  url.pathname = `${pathname}${endpoint}`;
  url.search = '';
  url.hash = '';
  return url.toString();
}

async function ollamaRequest(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await net.fetch(url, { ...options, signal: controller.signal });
    const body = await response.text();
    if (body.length > MAX_OLLAMA_RESPONSE_BYTES) {
      throw new Error('Ollama response is too large');
    }
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      throw new Error(`Ollama returned invalid JSON (HTTP ${response.status})`);
    }
    if (!response.ok) {
      throw new Error(data?.error || `Ollama returned HTTP ${response.status}`);
    }
    return data;
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(`Ollama request timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function buildMenu() {
  const send = (command) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('menu:command', command);
    }
  };

  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'New note', accelerator: 'CmdOrCtrl+N', click: () => send('new-note') },
        { label: 'Save workspace', accelerator: 'CmdOrCtrl+S', click: () => send('save-workspace') },
        {
          label: 'Close window',
          accelerator: 'CmdOrCtrl+W',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
          },
        },
        { type: 'separator' },
        { label: 'Export current note…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('export-note') },
        { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: () => send('open-settings') },
        {
          label: 'Export .env…',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => send('export-env'),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Quit DevPad++' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle raw notepad', accelerator: 'CmdOrCtrl+E', click: () => send('toggle-raw') },
        { label: 'Focus search', accelerator: 'CmdOrCtrl+K', click: () => send('focus-search') },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        {
          label: 'Maximize / Restore',
          click: () => {
            if (!mainWindow) return;
            if (mainWindow.isMaximized()) mainWindow.unmaximize();
            else mainWindow.maximize();
          },
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Check for updates…', click: () => send('check-updates') },
        { type: 'separator' },
        {
          label: 'About DevPad++',
          click: () => {
            const options = {
              type: 'info',
              title: 'About DevPad++',
              message: 'DevPad++',
              detail:
                `Version ${app.getVersion()}\n` +
                'Smart notes for developer projects: credentials, links, commands, env vars, snippets and API tests.\n\n' +
                `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}`,
              buttons: ['OK'],
            };
            if (mainWindow) dialog.showMessageBox(mainWindow, options);
            else dialog.showMessageBox(options);
          },
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function resolveWindowBounds(saved) {
  const fallback = { width: 1440, height: 900 };
  const bounds = {
    width: Number.isFinite(saved.width) ? saved.width : fallback.width,
    height: Number.isFinite(saved.height) ? saved.height : fallback.height,
  };

  if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    const visible = screen.getAllDisplays().some((display) => {
      const area = display.workArea;
      return (
        saved.x < area.x + area.width - 80 &&
        saved.x + bounds.width > area.x + 80 &&
        saved.y < area.y + area.height - 40 &&
        saved.y + 80 > area.y
      );
    });
    if (visible) {
      bounds.x = saved.x;
      bounds.y = saved.y;
    }
  }
  return bounds;
}

function persistWindowState() {
  if (!mainWindow || mainWindow.isDestroyed() || !windowStore) return;
  const isMaximized = mainWindow.isMaximized();
  const normal = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
  windowStore.write({ ...normal, maximized: isMaximized });
}

function createWindow() {
  const saved = windowStore.read();
  const bounds = resolveWindowBounds(saved);

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    frame: false,
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    backgroundColor: '#FAF8FF',
    title: 'DevPad++',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(RENDERER_HTML);

  mainWindow.once('ready-to-show', () => {
    if (saved.maximized) mainWindow.maximize();
    mainWindow.show();
    if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });

  const pushMaximized = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized', mainWindow.isMaximized());
    }
  };
  mainWindow.on('maximize', pushMaximized);
  mainWindow.on('unmaximize', pushMaximized);
  mainWindow.on('close', persistWindowState);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Keep the shell a single-page app: links leave through the OS browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow.webContents.getURL();
    if (url !== current) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
}

function registerIpc() {
  ipcMain.handle('clipboard:write', (event, text) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    clipboard.writeText(String(text ?? ''));
    return true;
  });

  ipcMain.handle('shell:open-external', async (event, url) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const value = String(url ?? '');
    if (!/^(https?:|mailto:)/i.test(value)) throw new Error('Blocked URL scheme');
    await shell.openExternal(value);
    return true;
  });

  ipcMain.handle('window:minimize', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    windowFor(event).minimize();
  });

  ipcMain.handle('window:toggle-maximize', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const win = windowFor(event);
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });

  ipcMain.handle('window:close', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    windowFor(event).close();
  });

  ipcMain.handle('window:is-maximized', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    return windowFor(event).isMaximized();
  });

  ipcMain.handle('window:detach-tab', (event, tabId) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const id = String(tabId || '');
    if (!id) throw new Error('Missing tab id');
    const existing = detachedWindows.get(id);
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore();
      existing.focus();
      return true;
    }
    const win = createSecondaryWindow({
      mode: 'tab',
      id,
      tabId: id,
      width: 1100,
      height: 780,
      extra: { minWidth: 420, minHeight: 360 },
    });
    detachedWindows.set(id, win);
    win.on('close', () => {
      detachedWindows.delete(id);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('window:detached-closed', id);
    });
    win.on('closed', () => detachedWindows.delete(id));
    return true;
  });

  ipcMain.handle('window:open-floating-section', (event, sectionId, tabId) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const id = String(sectionId || '');
    if (!id) throw new Error('Missing section id');
    const existing = floatingWindows.get(id);
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore();
      existing.focus();
      return true;
    }
    const win = createSecondaryWindow({
      mode: 'floating',
      id,
      sectionId: id,
      tabId: String(tabId || ''),
      width: 340,
      height: 460,
      extra: {
        minWidth: 200,
        minHeight: 160,
        alwaysOnTop: true,
        skipTaskbar: true,
        fullscreenable: false,
      },
    });
    win.__normalBounds = { x: win.getBounds().x, y: win.getBounds().y, width: 340, height: 460 };
    win.__minimized = false;
    floatingWindows.set(id, win);
    win.on('closed', () => floatingWindows.delete(id));
    return true;
  });

  ipcMain.handle('floating:minimize', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const win = windowFor(event);
    if (!win.__minimized) win.__normalBounds = win.getBounds();
    win.__minimized = true;
    win.setResizable(false);
    win.setBounds(pinnedBounds(nearestEdge(win.getBounds())));
    win.setAlwaysOnTop(true);
    win.webContents.send('window:floating-mode', 'pinned');
    return true;
  });

  ipcMain.handle('floating:restore', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const win = windowFor(event);
    win.__minimized = false;
    win.setResizable(true);
    const bounds = win.__normalBounds || { width: 340, height: 460 };
    win.setBounds(bounds);
    win.webContents.send('window:floating-mode', 'panel');
    return true;
  });

  ipcMain.handle('floating:pin-edge', (event, edge) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const win = windowFor(event);
    const valid = ['left', 'right', 'top', 'bottom'].includes(edge) ? edge : 'left';
    if (!win.__minimized) win.__normalBounds = win.getBounds();
    win.__minimized = true;
    win.setResizable(false);
    win.setBounds(pinnedBounds(valid));
    win.setAlwaysOnTop(true);
    win.webContents.send('window:floating-mode', 'pinned');
    return valid;
  });

  ipcMain.handle('floating:drag-end', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const win = windowFor(event);
    if (!win.__minimized) return false;
    const cursor = screen.getCursorScreenPoint();
    win.setBounds(pinnedBounds(nearestEdge({ x: cursor.x, y: cursor.y, width: 1, height: 1 })));
    return true;
  });

  ipcMain.handle('floating:resize-panel', (event, width, height) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const win = windowFor(event);
    const w = Math.min(640, Math.max(240, Number(width) || 340));
    const h = Math.min(900, Math.max(200, Number(height) || 460));
    if (!win.__minimized) {
      win.__normalBounds = { ...(win.__normalBounds || win.getBounds()), width: w, height: h };
      win.setSize(w, h);
    }
    return true;
  });

  ipcMain.handle('floating:close', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    windowFor(event).close();
  });

  ipcMain.handle('floating:set-background', (event, color) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const hex = String(color || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) windowFor(event).setBackgroundColor(hex);
    return true;
  });

  ipcMain.handle('window:sync-state', (event, state) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Invalid workspace state');
    const serialized = JSON.stringify(state);
    if (serialized.length > MAX_STATE_BYTES) throw new Error('Workspace state too large');
    workspaceStore.write(state);
    broadcastState(state, windowFor(event));
    return true;
  });

  ipcMain.handle('state:load', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    return workspaceStore.read();
  });

  ipcMain.handle('state:save', (event, state) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      throw new Error('Invalid workspace state');
    }
    const serialized = JSON.stringify(state);
    if (serialized.length > MAX_STATE_BYTES) throw new Error('Workspace state too large');
    workspaceStore.write(state);
    broadcastState(state, windowFor(event));
    return true;
  });

  ipcMain.handle('dialog:pick-folder', async (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose default save folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true, path: null };
    return { canceled: false, path: result.filePaths[0] };
  });

  ipcMain.handle('dialog:pick-file', async (event, options) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const result = await dialog.showOpenDialog(mainWindow, {
      title: options?.title || 'Choose environment file',
      defaultPath: typeof options?.defaultPath === 'string' ? options.defaultPath : undefined,
      properties: ['openFile'],
      filters:
        Array.isArray(options?.filters) && options.filters.length
          ? options.filters
          : [
              { name: 'Environment files', extensions: ['env', 'local', 'txt'] },
              { name: 'All files', extensions: ['*'] },
            ],
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true, path: null };
    return { canceled: false, path: result.filePaths[0] };
  });

  ipcMain.handle('file:read-text', async (event, target) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const filePath = String(target ?? '');
    if (!path.isAbsolute(filePath)) throw new Error('Blocked path');
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) throw new Error('Not a file');
    if (stat.size > MAX_TEXT_FILE_BYTES) throw new Error('File too large');
    const content = await fs.promises.readFile(filePath, 'utf8');
    return { path: filePath, content, size: stat.size, mtimeMs: stat.mtimeMs };
  });

  ipcMain.handle('file:write-text', async (event, target, content) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const filePath = String(target ?? '');
    if (!path.isAbsolute(filePath)) throw new Error('Blocked path');
    const value = String(content ?? '');
    if (Buffer.byteLength(value, 'utf8') > MAX_TEXT_FILE_BYTES) throw new Error('File too large');
    if (!fs.existsSync(path.dirname(filePath))) throw new Error('Folder does not exist');
    await fs.promises.writeFile(filePath, value, 'utf8');
    return { path: filePath, size: Buffer.byteLength(value, 'utf8') };
  });

  ipcMain.handle('shell:open-path', async (event, target) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const value = String(target ?? '');
    if (!path.isAbsolute(value)) throw new Error('Blocked path');
    return shell.openPath(value);
  });

  ipcMain.handle('file:save', async (event, options) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const content = String(options?.content ?? '');
    if (content.length > MAX_STATE_BYTES) throw new Error('File too large');

    const fileName = String(options?.fileName || options?.defaultPath || 'notes.txt').replace(/[\\/:*?"<>|]/g, '-');
    const defaultDir = typeof options?.defaultDir === 'string' ? options.defaultDir : '';
    const hasUsableDir = defaultDir && path.isAbsolute(defaultDir) && fs.existsSync(defaultDir);
    const defaultPath = hasUsableDir ? path.join(defaultDir, fileName) : fileName;

    const result = await dialog.showSaveDialog(mainWindow, {
      title: options?.title ?? 'Save file',
      defaultPath,
      filters: Array.isArray(options?.filters) ? options.filters : [{ name: 'All files', extensions: ['*'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };

    const { writeFile } = require('node:fs/promises');
    await writeFile(result.filePath, content, 'utf8');
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle('ollama:status', async (event, payload) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    try {
      const data = await ollamaRequest(
        ollamaUrl(payload?.url, '/api/tags'),
        { method: 'GET' },
        OLLAMA_STATUS_TIMEOUT_MS
      );
      const models = (Array.isArray(data?.models) ? data.models : [])
        .map((model) => String(model?.name || '').trim())
        .filter(Boolean);
      return { ok: true, models };
    } catch (error) {
      return { ok: false, error: error?.message || 'Could not reach Ollama' };
    }
  });

  ipcMain.handle('ollama:format', async (event, payload) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    const prompt = String(payload?.prompt || '');
    const model = String(payload?.model || '').trim();
    if (!model) return { ok: false, error: 'Choose an Ollama model in Settings' };
    if (!prompt.trim()) return { ok: false, error: 'Nothing to format' };
    if (prompt.length > MAX_OLLAMA_PROMPT_CHARS) {
      return { ok: false, error: 'Note is too large for local AI formatting' };
    }

    const started = performance.now();
    try {
      const data = await ollamaRequest(
        ollamaUrl(payload?.url, '/api/generate'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            prompt,
            stream: false,
            options: { temperature: 0.2 },
          }),
        },
        OLLAMA_FORMAT_TIMEOUT_MS
      );
      const text = String(data?.response || '').trim();
      if (!text) return { ok: false, error: 'Ollama returned an empty response' };
      return {
        ok: true,
        text,
        model,
        timeMs: Math.round(performance.now() - started),
      };
    } catch (error) {
      return { ok: false, error: error?.message || 'Ollama formatting failed' };
    }
  });

  ipcMain.handle('api:request', async (event, options) => {
    if (!trusted(event)) throw new Error('Untrusted sender');

    const method = String(options?.method ?? 'GET').toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(method)) {
      throw new Error('Unsupported HTTP method');
    }

    let url;
    try {
      url = new URL(String(options?.url ?? ''));
    } catch {
      return { error: 'Invalid URL' };
    }
    if (!/^https?:$/.test(url.protocol)) return { error: 'Only http(s) URLs are supported' };

    const headers = {};
    if (options?.headers && typeof options.headers === 'object') {
      for (const [key, value] of Object.entries(options.headers)) {
        if (key && value !== undefined && value !== null) headers[String(key)] = String(value);
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    const started = performance.now();

    try {
      const response = await net.fetch(url.toString(), {
        method,
        headers,
        body: method === 'GET' || method === 'HEAD' ? undefined : (options?.body ?? undefined),
        redirect: 'follow',
        signal: controller.signal,
      });

      const reader = response.body?.getReader();
      const chunks = [];
      let received = 0;
      let truncated = false;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const remaining = MAX_RESPONSE_BYTES - received;
          if (value.byteLength > remaining) {
            chunks.push(value.subarray(0, remaining));
            received = MAX_RESPONSE_BYTES;
            truncated = true;
            await reader.cancel().catch(() => {});
            break;
          }
          chunks.push(value);
          received += value.byteLength;
        }
      }

      const body = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
      return {
        status: response.status,
        statusText: response.statusText,
        ok: response.ok,
        headers: Object.fromEntries(response.headers.entries()),
        body,
        truncated,
        sizeBytes: received,
        timeMs: Math.round(performance.now() - started),
      };
    } catch (error) {
      const aborted = error?.name === 'AbortError';
      return {
        error: aborted ? 'Request timed out after 20s' : (error?.message ?? 'Request failed'),
        timeMs: Math.round(performance.now() - started),
      };
    } finally {
      clearTimeout(timer);
    }
  });

  ipcMain.handle('update:check', async (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    if (isPortableBuild()) {
      sendUpdateStatus({ state: 'portable', message: PORTABLE_UPDATE_MESSAGE });
      return { state: 'portable', message: PORTABLE_UPDATE_MESSAGE };
    }
    if (!app.isPackaged) {
      const message = 'Update checks are available in the installed desktop app.';
      sendUpdateStatus({ state: 'dev', message });
      return { state: 'dev', message };
    }
    if (!updaterConfigured()) {
      const message = 'No update feed is configured. Set build.publish in package.json or DEV_PAD_UPDATE_URL.';
      sendUpdateStatus({ state: 'error', message });
      return { state: 'error', message };
    }
    configureUpdater();
    try {
      await autoUpdater.checkForUpdates();
      return { state: 'checking' };
    } catch (error) {
      const message = error?.message || 'Update check failed';
      sendUpdateStatus({ state: 'error', message });
      return { state: 'error', message };
    }
  });

  ipcMain.handle('update:download', async (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    if (isPortableBuild()) {
      sendUpdateStatus({ state: 'portable', message: PORTABLE_UPDATE_MESSAGE });
      return { state: 'portable', message: PORTABLE_UPDATE_MESSAGE };
    }
    if (process.platform === 'linux' && !process.env.APPIMAGE) {
      sendUpdateStatus({ state: 'error', message: LINUX_DEB_UPDATE_MESSAGE });
      return { state: 'error', message: LINUX_DEB_UPDATE_MESSAGE };
    }
    if (!app.isPackaged) return { state: 'dev', message: 'Updates are available in the installed app.' };
    configureUpdater();
    try {
      await autoUpdater.downloadUpdate();
      return { state: 'downloading' };
    } catch (error) {
      const message = error?.message || 'Update download failed';
      sendUpdateStatus({ state: 'error', message });
      return { state: 'error', message };
    }
  });

  ipcMain.handle('update:install', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    if (isPortableBuild()) {
      sendUpdateStatus({ state: 'portable', message: PORTABLE_UPDATE_MESSAGE });
      return { state: 'portable', message: PORTABLE_UPDATE_MESSAGE };
    }
    if (process.platform === 'linux' && !process.env.APPIMAGE) {
      sendUpdateStatus({ state: 'error', message: LINUX_DEB_UPDATE_MESSAGE });
      return { state: 'error', message: LINUX_DEB_UPDATE_MESSAGE };
    }
    if (!app.isPackaged) return { state: 'dev', message: 'Updates are available in the installed app.' };
    configureUpdater();
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
    return { state: 'installing' };
  });

  ipcMain.handle('update:current-status', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    return {
      ...lastUpdateStatus,
      packaged: app.isPackaged,
      portable: isPortableBuild(),
      configured: updaterConfigured(),
    };
  });

  ipcMain.handle('app:info', (event) => {
    if (!trusted(event)) throw new Error('Untrusted sender');
    return {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      userData: app.getPath('userData'),
    };
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const userData = app.getPath('userData');
    workspaceStore = new JsonStore(path.join(userData, 'workspace.json'), {});
    windowStore = new JsonStore(path.join(userData, 'window-state.json'), {
      width: 1440,
      height: 900,
      maximized: false,
    });

    registerIpc();
    buildMenu();
    configureUpdater();
    createWindow();

    // Only poll automatically when a real feed is configured; manual checks always work.
    // Linux .deb builds cannot self-update (electron-updater limitation).
    const linuxDeb = process.platform === 'linux' && !process.env.APPIMAGE && app.isPackaged;
    if (app.isPackaged && !isPortableBuild() && !linuxDeb && updaterConfigured()) {
      setTimeout(() => {
        autoUpdater.checkForUpdates().catch(() => {
          /* surfaced through the update:error event */
        });
      }, 30000);
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
