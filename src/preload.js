'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Envia el audio (Uint8Array) al proceso principal; devuelve {ok, text} o {ok:false, error}.
  transcribeAndInject: (bytes) => ipcRenderer.invoke('transcribe-and-inject', bytes),

  // macOS: pide/consulta el permiso nativo de microfono antes de getUserMedia.
  ensureMicrophoneAccess: () => ipcRenderer.invoke('microphone:ensure-access'),

  // Atajo global -> alterna grabacion en el renderer.
  onToggleRecord: (cb) => ipcRenderer.on('toggle-record', () => cb()),

  // App en primer plano (a donde se escribira): { name, title, icon }.
  onForeground: (cb) => ipcRenderer.on('foreground', (_e, info) => cb(info)),

  // Arrastre manual de la ventana.
  dragStart: () => ipcRenderer.invoke('drag-start'),
  setPosition: (x, y) => ipcRenderer.send('set-position', x, y),

  // Modo acordeon.
  setCollapsed: (collapsed) => ipcRenderer.send('set-collapsed', collapsed),

  // Abre la ventana de ajustes.
  openSettings: () => ipcRenderer.send('open-settings'),

  quit: () => ipcRenderer.send('quit')
});
