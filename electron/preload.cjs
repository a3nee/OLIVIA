const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('olivia', {
  show: () => ipcRenderer.invoke('show-window'),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  voiceState: (state) => ipcRenderer.send('voice-state', state),
  theme: (light) => ipcRenderer.send('theme', light),
  onListen: (listener) => {
    const handler = () => listener()
    ipcRenderer.on('listen', handler)
    return () => ipcRenderer.off('listen', handler)
  },
  update: {
    status: () => ipcRenderer.invoke('update-status'),
    check: () => ipcRenderer.invoke('update-check'),
    install: () => ipcRenderer.invoke('update-install'),
    onStatus: (listener) => {
      const handler = (_event, status) => listener(status)
      ipcRenderer.on('update-status', handler)
      return () => ipcRenderer.off('update-status', handler)
    },
  },
})
