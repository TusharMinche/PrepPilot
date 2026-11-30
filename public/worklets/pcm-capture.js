/**
 * AudioWorklet: converts mic audio to 16-bit PCM and posts ~100 ms chunks
 * (as transferable ArrayBuffers) to the main thread. Runs at the
 * AudioContext's native sample rate; the main thread tells Gemini the rate.
 */
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunk = new Int16Array(Math.round(sampleRate / 10));
    this.len = 0;
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        const s = Math.max(-1, Math.min(1, ch[i]));
        this.chunk[this.len++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.len === this.chunk.length) {
          const out = this.chunk.slice(0);
          this.port.postMessage(out.buffer, [out.buffer]);
          this.len = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor("pcm-capture", PcmCapture);
