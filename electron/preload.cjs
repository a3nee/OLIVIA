const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('olivia', {
  show: () => ipcRenderer.invoke('show-window'),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  voiceState: (state, heard) => ipcRenderer.send('voice-state', state, heard),
  voiceLevel: (level) => ipcRenderer.send('voice-level', level),
  onOpenToday: (listener) => {
    const handler = () => listener()
    ipcRenderer.on('open-today', handler)
    return () => ipcRenderer.off('open-today', handler)
  },
  overlay: {
    size: (height) => ipcRenderer.send('overlay-size', height),
    bubbleClick: () => ipcRenderer.send('bubble-click'),
    closeBriefing: () => ipcRenderer.send('briefing-close'),
    cardsSize: (height) => ipcRenderer.send('cards-size', height),
    onGlow: (listener) => {
      const handler = (_event, on) => listener(on)
      ipcRenderer.on('glow', handler)
      return () => ipcRenderer.off('glow', handler)
    },
    openMain: () => ipcRenderer.send('cards-open'),
    onCard: (listener) => {
      const handler = (_event, card) => listener(card)
      ipcRenderer.on('card', handler)
      return () => ipcRenderer.off('card', handler)
    },
    openToday: () => ipcRenderer.send('briefing-open'),
    onBubble: (listener) => {
      const handler = (_event, payload) => listener(payload)
      ipcRenderer.on('bubble', handler)
      return () => ipcRenderer.off('bubble', handler)
    },
    onLevel: (listener) => {
      const handler = (_event, level) => listener(level)
      ipcRenderer.on('bubble-level', handler)
      return () => ipcRenderer.off('bubble-level', handler)
    },
    onReload: (listener) => {
      const handler = () => listener()
      ipcRenderer.on('briefing-reload', handler)
      return () => ipcRenderer.off('briefing-reload', handler)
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
