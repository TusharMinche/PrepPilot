/**
 * Browser audio for live voice calls.
 *
 *   MicCapture — mic → PCM16 chunks (base64) at the device's native rate.
 *   PcmPlayer  — base64 PCM16 @ 24 kHz from Gemini → gapless playback,
 *                with `stop()` for barge-in.
 *
 * Both expose an AnalyserNode-backed `level()` (0..1) for the visualiser.
 */

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function fromBase64(b64: string): Int16Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, bytes.length >> 1);
}

function meter(analyser: AnalyserNode) {
  const data = new Uint8Array(analyser.fftSize);
  return () => {
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i]! - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / data.length) * 4);
  };
}

export class MicCapture {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  muted = false;
  level: () => number = () => 0;

  /** Must be called from a user gesture (click) so the AudioContext can start. */
  async start(onChunk: (base64: string, mimeType: string) => void) {
    // Browsers only expose the mic on https:// or localhost.
    if (!window.isSecureContext || !navigator.mediaDevices) {
      throw new Error(
        `The microphone is blocked on ${location.origin} because it isn't HTTPS. Open the app on localhost or an https:// link, or allow this address in chrome://flags/#unsafely-treat-insecure-origin-as-secure.`,
      );
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    this.ctx = new AudioContext();
    await this.ctx.audioWorklet.addModule("/worklets/pcm-capture.js");
    const source = this.ctx.createMediaStreamSource(this.stream);
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    this.level = meter(analyser);

    this.node = new AudioWorkletNode(this.ctx, "pcm-capture");
    const mimeType = `audio/pcm;rate=${this.ctx.sampleRate}`;
    this.node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (!this.muted) onChunk(toBase64(e.data), mimeType);
    };
    source.connect(this.node);
    // Keep the worklet in the rendered graph (some browsers skip nodes that
    // don't reach the destination) without playing the mic back.
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(this.ctx.destination);
  }

  stop() {
    this.node?.port.close();
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    this.ctx = this.stream = this.node = null;
    this.level = () => 0;
  }
}

export class PcmPlayer {
  private ctx: AudioContext;
  private analyser: AnalyserNode;
  private nextTime = 0;
  private sources = new Set<AudioBufferSourceNode>();
  level: () => number;

  constructor(sampleRate = 24_000) {
    this.ctx = new AudioContext({ sampleRate });
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.connect(this.ctx.destination);
    this.level = meter(this.analyser);
  }

  /** Call from a user gesture once, so playback isn't blocked by autoplay rules. */
  resume() {
    return this.ctx.resume();
  }

  play(base64: string) {
    const pcm = fromBase64(base64);
    if (!pcm.length) return;
    const buffer = this.ctx.createBuffer(1, pcm.length, this.ctx.sampleRate);
    const ch = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i]! / 0x8000;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.analyser);
    // Small lead so the first chunk doesn't underrun.
    const at = Math.max(this.nextTime, this.ctx.currentTime + 0.05);
    src.start(at);
    this.nextTime = at + buffer.duration;
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
  }

  /** True while queued audio is still playing. */
  get speaking() {
    return this.nextTime > this.ctx.currentTime;
  }

  /** Barge-in: drop everything queued. */
  stop() {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {}
    }
    this.sources.clear();
    this.nextTime = 0;
  }

  close() {
    this.stop();
    void this.ctx.close().catch(() => {});
  }
}
