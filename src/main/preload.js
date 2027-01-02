'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  platform: process.platform,

  // Clipboard & links
  writeClipboard: (text) => ipcRenderer.invoke('clipboard:write', String(text ?? '')),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', String(url ?? '')),

  // Window chrome
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onMaximizeChange: (callback) => subscribe('window:maximized', callback),

  // Detached tabs & always-on-top floating section windows
  detachTab: (tabId) => ipcRenderer.invoke('window:detach-tab', String(tabId ?? '')),
  openFloatingSection: (sectionId, tabId) =>
    ipcRenderer.invoke('window:open-floating-section', String(sectionId ?? ''), String(tabId ?? '')),
  syncState: (state) => ipcRenderer.invoke('window:sync-state', state),
  onStateSync: (callback) => subscribe('window:state-sync', callback),
  onInitMode: (callback) => subscribe('window:init-mode', callback),
  onDetachedClosed: (callback) => subscribe('window:detached-closed', callback),
  onFloatingMode: (callback) => subscribe('window:floating-mode', callback),
  floatingMinimize: () => ipcRenderer.invoke('floating:minimize'),
  floatingRestore: () => ipcRenderer.invoke('floating:restore'),
  floatingPinEdge: (edge) => ipcRenderer.invoke('floating:pin-edge', String(edge ?? 'left')),
  floatingDragEnd: () => ipcRenderer.invoke('floating:drag-end'),
  floatingResizePanel: (w, h) => ipcRenderer.invoke('floating:resize-panel', Number(w), Number(h)),
  floatingClose: () => ipcRenderer.invoke('floating:close'),
  floatingSetBackground: (color) => ipcRenderer.invoke('floating:set-background', String(color ?? '')),

  // Workspace persistence
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (state) => ipcRenderer.invoke('state:save', state),

  // Native file save (exports)
  saveFile: (options) => ipcRenderer.invoke('file:save', options),
  pickFolder: (options) => ipcRenderer.invoke('dialog:pick-folder', options),
  pickFile: (options) => ipcRenderer.invoke('dialog:pick-file', options),
  readTextFile: (filePath) => ipcRenderer.invoke('file:read-text', String(filePath ?? '')),
  writeTextFile: (filePath, content) =>
    ipcRenderer.invoke('file:write-text', String(filePath ?? ''), String(content ?? '')),
  openPath: (target) => ipcRenderer.invoke('shell:open-path', String(target ?? '')),

  // API tester proxy (avoids CORS and keeps sockets in the main process)
  request: (options) => ipcRenderer.invoke('api:request', options),

  // Optional local AI formatting through Ollama
  ollamaStatus: (payload) => ipcRenderer.invoke('ollama:status', payload),
  ollamaFormat: (payload) => ipcRenderer.invoke('ollama:format', payload),

  // Application menu commands
  onMenuCommand: (callback) => subscribe('menu:command', callback),

  // Auto-update
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  updateStatus: () => ipcRenderer.invoke('update:current-status'),
  onUpdateStatus: (callback) => subscribe('update:status', callback),

  appInfo: () => ipcRenderer.invoke('app:info'),
});
