'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('meshdeck', {
  platform: process.platform,
  auth: {
    status: () => invoke('auth:status'),
    login: (identifier) => invoke('auth:login', identifier),
    resend: () => invoke('auth:resend'),
    verify: (code, remember) => invoke('auth:verify', code, remember),
    logout: () => invoke('auth:logout'),
    amazon: (remember) => invoke('auth:amazon', remember),
    eeroWebsite: (remember) => invoke('auth:eeroWebsite', remember),
  },
  request: (method, path, body, opts) => invoke('eero:request', { method, path, body, opts }),
  apiLog: () => invoke('eero:log'),
  clearApiLog: () => invoke('eero:clearLog'),
  app: {
    info: () => invoke('app:info'),
    getPrefs: () => invoke('app:getPrefs'),
    setPrefs: (patch) => invoke('app:setPrefs', patch),
    openDataFolder: () => invoke('app:openData'),
    openExternal: (url) => invoke('app:openExternal', url),
    relaunch: () => invoke('app:relaunch'),
    netcheck: () => invoke('app:netcheck'),
    copy: (text) => invoke('app:copy', text),
    fetchPublic: (url) => invoke('app:fetchPublic', url),
    testNotification: () => invoke('app:testNotification'),
    checkNow: () => invoke('app:checkNow'),
    saveFile: (name, content, kind) => invoke('app:saveFile', name, content, kind),
    openFile: () => invoke('app:openFile'),
    setTitleBar: (color, symbol) => invoke('app:setTitleBar', color, symbol),
    wake: (mac) => invoke('app:wake', mac),
    outages: () => invoke('app:outages'),
    clearOutages: () => invoke('app:clearOutages'),
    localCheck: () => invoke('app:localCheck'),
    importLocal: (data) => invoke('app:importLocal', data),
    clearLocalData: () => invoke('app:clearLocalData'),
    speedLog: () => invoke('app:speedLog'),
    timeline: () => invoke('app:timeline'),
    weeklySummary: () => invoke('app:weeklySummary'),
    notes: () => invoke('app:notes'),
    setNote: (mac, text) => invoke('app:setNote', mac, text),
    logError: (entry) => invoke('app:logError', entry),
    errorLog: () => invoke('app:errorLog'),
    onPrefsChanged: (cb) => {
      const handler = (_e, prefs) => cb(prefs);
      ipcRenderer.on('app:prefsChanged', handler);
      return () => ipcRenderer.removeListener('app:prefsChanged', handler);
    },
    onNavigate: (cb) => {
      const handler = (_e, page) => cb(page);
      ipcRenderer.on('app:navigate', handler);
      return () => ipcRenderer.removeListener('app:navigate', handler);
    },
    onNetworkChanged: (cb) => {
      const handler = () => cb();
      ipcRenderer.on('app:networkChanged', handler);
      return () => ipcRenderer.removeListener('app:networkChanged', handler);
    },
  },
  // Tests only: these channels exist only in test copies (their own ZEROPLUS_DATA_DIR).
  test: {
    notifications: () => invoke('test:notifications'),
    pressButton: (i, b) => invoke('test:pressButton', i, b),
    restartAt: (ms) => invoke('test:restartAt', ms),
    flushCoverage: () => invoke('test:flushCoverage'),
    heapSnapshot: () => invoke('test:heapSnapshot'),
  },
  restart: {
    status: () => invoke('restart:status'),
    skipNext: (on) => invoke('restart:skipNext', on),
    onChange: (cb) => {
      const handler = (_e, status) => cb(status);
      ipcRenderer.on('restart:changed', handler);
      return () => ipcRenderer.removeListener('restart:changed', handler);
    },
  },
  pause: {
    list: () => invoke('pause:list'),
    set: (timer) => invoke('pause:set', timer),
    cancel: (key) => invoke('pause:cancel', key),
    onChange: (cb) => {
      const handler = (_e, list) => cb(list);
      ipcRenderer.on('pause:changed', handler);
      return () => ipcRenderer.removeListener('pause:changed', handler);
    },
  },
  updateRun: {
    get: () => invoke('updaterun:get'),
    begin: (nid) => invoke('updaterun:begin', nid),
    dismiss: () => invoke('updaterun:dismiss'),
    onChange: (cb) => {
      const handler = (_e, state) => cb(state);
      ipcRenderer.on('updaterun:changed', handler);
      return () => ipcRenderer.removeListener('updaterun:changed', handler);
    },
  },
  alerts: {
    list: () => invoke('alerts:list'),
    seen: () => invoke('alerts:seen'),
    clear: () => invoke('alerts:clear'),
    onChange: (cb) => {
      const handler = (_e, state) => cb(state);
      ipcRenderer.on('alerts:changed', handler);
      return () => ipcRenderer.removeListener('alerts:changed', handler);
    },
  },
  quick: {
    openMain: (page) => invoke('quick:openMain', page),
    close: () => invoke('quick:close'),
    open: (demo) => invoke('quick:open', demo),
    onShown: (cb) => {
      const handler = () => cb();
      ipcRenderer.on('quick:shown', handler);
      return () => ipcRenderer.removeListener('quick:shown', handler);
    },
  },
  updater: {
    state: () => invoke('updater:state'),
    check: () => invoke('updater:check'),
    download: () => invoke('updater:download'),
    install: () => invoke('updater:install'),
    onEvent: (cb) => {
      const handler = (_e, data) => cb(data);
      ipcRenderer.on('updater:event', handler);
      return () => ipcRenderer.removeListener('updater:event', handler);
    },
  },
});
