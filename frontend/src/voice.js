// The microphone and the loudspeaker of this screen. What is said is understood by
// Assist, and the voice comes from it too: nothing here knows any language.

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One audio context for the page. Browsers keep it silent until someone touches it.
let context;
const gestures = ["pointerdown", "keydown"];
const wakeUp = () => context?.resume().catch(() => {});
function audio() {
  if (!context) {
    context = new AudioContext();
    for (const type of gestures) document.addEventListener(type, wakeUp, true);
  }
  wakeUp();
  return context;
}
// Prepare the sound as soon as someone touches the page.
for (const type of gestures) document.addEventListener(type, audio, { capture: true, once: true });

const running = () =>
  new Promise((resolve) => {
    const check = () => {
      if (context.state !== "running") return;
      context.removeEventListener("statechange", check);
      resolve(true);
    };
    context.addEventListener("statechange", check);
    check();
  });
const soon = () => Promise.race([running(), pause(400).then(() => false)]);

const loudness = (samples, scale) => {
  let sum = 0;
  for (const s of samples) sum += (s / scale) ** 2;
  return Math.sqrt(sum / samples.length);
};

export class Speaker {
  // True once everything was said, false when this screen cannot make a sound.
  // Never settles after stop(): there is nothing to report.
  async say(url) {
    this.stop();
    const turn = this.turn;
    try {
      const sound = audio();
      if (!(await soon())) return false;
      const answer = await fetch(url);
      if (!answer.ok) throw new Error(`Voice: ${answer.status}`);
      const buffer = await sound.decodeAudioData(await answer.arrayBuffer());
      if (turn !== this.turn) return new Promise(() => {});
      const source = new AudioBufferSourceNode(sound, { buffer });
      this.meter = new AnalyserNode(sound, { fftSize: 1024 });
      source.connect(this.meter).connect(sound.destination);
      this.source = source;
      return await new Promise((resolve) => {
        source.onended = () => {
          if (turn !== this.turn) return;
          this.source = this.meter = null;
          resolve(true);
        };
        source.start();
      });
    } catch (err) {
      console.error("home-mascotte", err);
      return turn === this.turn ? false : new Promise(() => {});
    }
  }

  stop() {
    this.turn = (this.turn ?? 0) + 1;
    this.source?.stop();
    this.source = this.meter = null;
  }

  // How wide the mouth is open, from 0 to 1. Null when no sound comes out.
  get level() {
    if (!this.meter) return null;
    this.samples ??= new Float32Array(1024);
    this.meter.getFloatTimeDomainData(this.samples);
    return Math.min(1, loudness(this.samples, 1) * 5);
  }
}

// Why this screen cannot listen, as a code that the texts explain.
export class Deaf extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export class Ear {
  constructor({ onblocked, onlevel }) {
    this.onblocked = onblocked;
    this.onlevel = onlevel;
  }

  async open() {
    if (this.stream) return;
    // Browsers only lend the microphone to pages with a secure address.
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Deaf("insecure");
    const turn = (this.turn = (this.turn ?? 0) + 1);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err) {
      throw new Deaf(err.name === "NotAllowedError" ? "denied" : "nomic");
    }
    if (turn !== this.turn) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    this.stream = stream;
    // An unplugged microphone is asked for again.
    stream.getTracks()[0].onended = () => this.close();
    const sound = audio();
    if (!(await soon())) {
      this.onblocked();
      await running();
    }
    recorder ??= sound.audioWorklet.addModule(new URL(`./recorder.js?v=${VERSION}`, import.meta.url));
    await recorder.catch((err) => {
      recorder = null;
      throw err;
    });
    if (this.stream !== stream) return;
    this.source = new MediaStreamAudioSourceNode(sound, { mediaStream: stream });
    this.node = new AudioWorkletNode(sound, "home-mascotte-recorder");
    this.node.port.onmessage = ({ data }) => this.hear(data);
    this.source.connect(this.node);
  }

  hear(samples) {
    if (!this.send) return;
    this.onlevel(Math.min(1, loudness(samples, 32768) * 6));
    this.send(samples);
  }

  // Listen until one request is over. Gives what the server says of it, or null if stopped.
  async listen(connection, request, onevent) {
    this.stop();
    let finish;
    const end = new Promise((resolve) => (finish = resolve));
    this.finish = finish;
    await this.open();
    if (this.finish !== finish) return null;
    const stop = await connection.subscribeMessage(
      (event) => {
        if (this.finish !== finish) return;
        if (event.type === "ready") {
          this.send = (samples) => {
            const { socket } = connection;
            if (socket?.readyState !== WebSocket.OPEN) return;
            const packet = new Uint8Array(1 + samples.byteLength);
            packet[0] = event.handler;
            packet.set(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength), 1);
            socket.send(packet);
          };
        }
        if (event.type === "heard") this.send = null;
        if (event.type === "end") finish(event);
        else onevent(event);
      },
      { ...request, sample_rate: context.sampleRate },
      { resubscribe: false },
    );
    const result = await end;
    if (this.finish === finish) this.send = this.finish = null;
    Promise.resolve(stop()).catch(() => {});
    return result;
  }

  stop() {
    this.send = null;
    this.finish?.(null);
    this.finish = null;
  }

  // Give the microphone back: the browser stops showing that it is in use.
  close() {
    this.stop();
    this.turn = (this.turn ?? 0) + 1;
    this.source?.disconnect();
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = this.source = this.node = null;
  }
}
let recorder;

// The voices of Home Assistant that speak a language, by engine.
export async function voices(hass) {
  const ask = (type, data) => hass.connection.sendMessagePromise({ type, ...data });
  const { language, country } = hass.config;
  const names = new Intl.DisplayNames([hass.language], { type: "language" });
  const { providers } = await ask("tts/engine/list", { language, ...(country && { country }) });
  const engines = await Promise.all(
    providers
      .filter((p) => !p.deprecated && p.supported_languages?.length)
      .map(async ({ engine_id: engine, name, supported_languages: languages }) => {
        const lists = await Promise.all(
          languages.map(async (lang) => {
            const { voices: list } = await ask("tts/engine/voices", { engine_id: engine, language: lang });
            const suffix = languages.length > 1 ? ` (${names.of(lang)})` : "";
            if (!list?.length) return [{ name: names.of(lang), voice: { engine, language: lang } }];
            return list.map((v) => ({ name: v.name + suffix, voice: { engine, language: lang, voice: v.voice_id } }));
          }),
        );
        return { name: name ?? hass.states[engine]?.attributes.friendly_name ?? engine, voices: lists.flat() };
      }),
  );
  return engines.filter((e) => e.voices.length);
}
