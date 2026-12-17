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
  onOpenConversation: (listener) => {
    const handler = (_event, id) => listener(id)
    ipcRenderer.on('open-conversation', handler)
    return () => ipcRenderer.off('open-conversation', handler)
  },
  quick: {
    hide: () => ipcRenderer.send('quick-hide'),
    open: (id) => ipcRenderer.send('quick-open', id),
    replace: (text) => ipcRenderer.invoke('quick-replace', text),
    onShow: (listener) => {
      const handler = (_event, payload) => listener(payload)
      ipcRenderer.on('quick-show', handler)
      return () => ipcRenderer.off('quick-show', handler)
    },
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
