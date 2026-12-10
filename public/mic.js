// Entrega o som do microfone à app, em blocos de 512 amostras (o que o detetor de voz pede).
registerProcessor(
  'mic',
  class extends AudioWorkletProcessor {
    block = new Float32Array(512)
    filled = 0

    process(inputs) {
      const channel = inputs[0][0]
      if (!channel) return true
      for (const sample of channel) {
        this.block[this.filled++] = sample
        if (this.filled === this.block.length) {
          this.port.postMessage(this.block.slice())
          this.filled = 0
        }
      }
      return true
    }
  },
)
