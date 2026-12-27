const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('olivia', {
  show: () => ipcRenderer.invoke('show-window'),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  voiceState: (state, heard) => ipcRenderer.send('voice-state', state, heard),
  voiceLevel: (level) => ipcRenderer.send('voice-level', level),
  voiceCaption: (text) => ipcRenderer.send('voice-caption', text),
  openIsland: () => ipcRenderer.send('open-island'),
  onOpenToday: (listener) => {
    const handler = () => listener()
    ipcRenderer.on('open-today', handler)
    return () => ipcRenderer.off('open-today', handler)
  },
  // A ilha do topo e o contorno do ecrã (electron/overlay.ts).
  overlay: {
    visible: (visible, resting) => ipcRenderer.send('island-visible', visible, resting),
    area: (area) => ipcRenderer.send('island-area', area),
    open: (conversationId) => ipcRenderer.send('island-open', conversationId),
    openToday: () => ipcRenderer.send('island-today'),
    focus: (on) => ipcRenderer.send('island-focus', on),
    listen: () => ipcRenderer.send('island-listen'),
    ask: () => ipcRenderer.send('island-ask'),
    setup: (setup) => ipcRenderer.send('island-setup', setup),
    onPeek: (listener) => {
      const handler = () => listener()
      ipcRenderer.on('island-peek', handler)
      return () => ipcRenderer.off('island-peek', handler)
    },
    onOver: (listener) => {
      const handler = (_event, payload) => listener(payload)
      ipcRenderer.on('island-over', handler)
      return () => ipcRenderer.off('island-over', handler)
    },
    onVoice: (listener) => {
      const handler = (_event, payload) => listener(payload)
      ipcRenderer.on('island-voice', handler)
      return () => ipcRenderer.off('island-voice', handler)
    },
    onLevel: (listener) => {
      const handler = (_event, payload) => listener(payload)
      ipcRenderer.on('island-level', handler)
      return () => ipcRenderer.off('island-level', handler)
    },
    onCaption: (listener) => {
      const handler = (_event, payload) => listener(payload)
      ipcRenderer.on('island-caption', handler)
      return () => ipcRenderer.off('island-caption', handler)
    },
    onCard: (listener) => {
      const handler = (_event, payload) => listener(payload)
      ipcRenderer.on('card', handler)
      return () => ipcRenderer.off('card', handler)
    },
    onGlow: (listener) => {
      const handler = (_event, payload) => listener(payload)
      ipcRenderer.on('glow', handler)
      return () => ipcRenderer.off('glow', handler)
    },
  },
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
