const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('olivia', {
  show: () => ipcRenderer.invoke('show-window'),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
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
