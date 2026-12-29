// Runs in the audio thread: hands over the sound of the microphone, 16 bits, by small packets.
class Recorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.packet = new Int16Array(2048);
    this.filled = 0;
  }

  process([input]) {
    for (const sample of input[0] ?? []) {
      this.packet[this.filled++] = Math.max(-1, Math.min(1, sample)) * 32767;
      if (this.filled < this.packet.length) continue;
      this.port.postMessage(this.packet);
      this.filled = 0;
    }
    return true;
  }
}
registerProcessor("home-mascotte-recorder", Recorder);
