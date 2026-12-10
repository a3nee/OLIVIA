// Entrega o som do microfone à app, bloco a bloco.
registerProcessor(
  'mic',
  class extends AudioWorkletProcessor {
    process(inputs) {
      const channel = inputs[0][0]
      if (channel) this.port.postMessage(channel.slice())
      return true
    }
  },
)
