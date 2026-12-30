// One screen: the 3D stage, the speech bubble, the text field and the settings.
// Used by both the card and the full page.
import { Debug } from "./debug.js";
import { texts } from "./texts.js";
import { Deaf, Ear, Speaker, voices } from "./voice.js";

const DOMAIN = "home_mascotte";

const icon = (d) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  svg.append(path);
  return svg;
};
export const ICONS = {
  send: "M3 20.5v-7l9-1.5-9-1.5v-7L22 12z",
  look: "M12 3a9 9 0 0 0 0 18c1.3 0 2-.9 2-1.900 0-1.300-1-1.600-1-2.600 0-.800.700-1.500 1.600-1.500H17a4 4 0 0 0 4-4c0-4.400-4-8-9-8zM6.500 12a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm3-4a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm5 0a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm3 4a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3z",
  full: "M4 9V4h5v2H6v3zm11-5h5v5h-2V6h-3zM4 15h2v3h3v5-3H4zm14 0h2v5h-5v-2h3z",
  menu: "M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z",
  mic: "M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3zm7 9c0 3.530-2.610 6.440-6 6.930V21h-2v-3.070c-3.390-.490-6-3.400-6-6.930h2a5 5 0 0 0 10 0z",
  ear: "M17 20c-.290 0-.560-.060-.760-.150-.710-.370-1.210-.880-1.710-2.380-.530-1.560-1.470-2.290-2.390-3-.790-.610-1.610-1.240-2.320-2.530C9.290 11 9 9.930 9 9c0-2.800 2.200-5 5-5s5 2.200 5 5h2c0-3.930-3.070-7-7-7S7 5.070 7 9c0 1.260.380 2.650 1.070 3.900.930 1.650 1.980 2.480 2.850 3.150.810.620 1.390 1.070 1.710 2.050.600 1.820 1.370 2.840 2.730 3.550.510.230 1.070.350 1.640.350a4 4 0 0 0 4-4h-2a2 2 0 0 1-2 2zM7.640 2.640 6.220 1.220A10.900 10.900 0 0 0 3 9c0 3.040 1.230 5.790 3.220 7.780l1.410-1.410A8.980 8.980 0 0 1 5 9c0-2.500 1-4.740 2.640-6.360zM11.500 9a2.500 2.500 0 0 0 5 0 2.500 2.500 0 0 0-5 0z",
  close: "M18.300 5.700 12 12l6.300 6.300-1.400 1.400L10.600 13.400 4.300 19.700 2.900 18.300 9.200 12 2.900 5.700 4.300 4.300l6.300 6.300 6.300-6.300z",
};

export const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
export const button = (label, path, onclick) => {
  const node = el("button", { type: "button", title: label, onclick }, icon(path));
  node.setAttribute("aria-label", label);
  return node;
};

export const STYLE = `
:host{display:block;position:relative;--ink:#2a1b2e;--paper:#fff8ec;--warm:#f2573a}
*{box-sizing:border-box}[hidden]{display:none!important}
.stage{position:absolute;inset:0;overflow:hidden;background:#e8d3b5;color:var(--ink);font:500 16px/1.4 var(--ha-font-family-body,Roboto,system-ui,sans-serif)}
canvas{display:block;width:100%;height:100%;cursor:pointer;touch-action:manipulation}
.bubble{position:absolute;left:50%;top:max(14px,4%);transform:translateX(-50%);max-width:min(86%,560px);width:max-content;background:var(--paper);border-radius:22px;padding:11px 20px;font-size:clamp(16px,2.300vmin + 6px,26px);font-weight:600;line-height:1.300;text-align:center;box-shadow:0 5px 0 #0002;overflow-wrap:anywhere}
.compact .bubble{font-size:16px;padding:8px 15px;border-radius:17px;top:10px}
form{position:absolute;left:50%;bottom:max(16px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(560px,calc(100% - 28px));display:flex;gap:6px;background:var(--paper);border-radius:28px;padding:5px;box-shadow:0 5px 0 #0002}
.compact form{bottom:10px;width:calc(100% - 20px)}
input{flex:1;min-width:0;border:0;background:none;color:var(--ink);font:inherit;padding:0 8px 0 16px;outline:none}
input::placeholder{color:#7b6a74}form:focus-within{outline:3px solid var(--warm)}
button{border:0;cursor:pointer;font:inherit;color:var(--ink);background:var(--paper);border-radius:999px;min-width:44px;height:44px;display:grid;place-items:center;padding:0}
button svg{width:22px;height:22px;fill:currentColor}button:focus-visible{outline:3px solid var(--warm);outline-offset:2px}
form button{background:var(--warm);color:#2a1b2e;flex:none}
form button.ear{background:none;color:#7b6a74}form button.ear[aria-pressed=true]{background:#f1e2cb;color:var(--ink)}
form button.mic[aria-pressed=true]{background:var(--ink);color:#fff;box-shadow:0 0 0 calc(var(--level,0)*12px) #f2573a88}
select{width:100%;height:44px;border:0;border-radius:14px;padding:0 12px;background:#f1e2cb;color:var(--ink);font:inherit;font-weight:600}select:focus-visible{outline:3px solid var(--warm)}
.tools{position:absolute;top:max(12px,env(safe-area-inset-top));right:12px;display:flex;gap:8px}
.tools.left{right:auto;left:12px}
.tools button{box-shadow:0 3px 0 #0002}
.compact .tools{display:none}
.call{position:absolute;left:50%;top:max(14px,4%);transform:translateX(-50%);padding:0 20px;font-weight:600;box-shadow:0 4px 0 #0002;max-width:calc(100% - 24px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.stage:not(.compact) .call{max-width:calc(100% - 260px)}
.panel{position:absolute;right:12px;top:68px;width:min(300px,calc(100% - 24px));max-height:calc(100% - 90px);overflow:auto;background:var(--paper);border-radius:20px;padding:18px;box-shadow:0 6px 0 #0002;display:grid;gap:8px}
.panel h2{font-size:15px;margin:8px 0 2px}.panel h2:first-child{margin-top:0}
.panel.debug{right:auto;left:12px;width:min(290px,calc(100% - 24px))}.panel.debug .choices{gap:6px}.panel.debug .choices button{height:38px;min-width:38px;padding:0 13px;font-size:14px}.panel.debug p{margin:0;font-size:14px}
.panel .wide{width:100%;background:var(--warm);font-weight:700}
@media(max-width:700px){.panel.debug{top:auto;bottom:12px;width:calc(100% - 24px);max-height:42%}}
.choices{display:flex;flex-wrap:wrap;gap:8px}
.choices button{padding:0 16px;background:#f1e2cb;font-weight:600}.choices button[aria-pressed=true]{background:var(--ink);color:#fff}
.note{position:absolute;inset:0;display:grid;place-content:center;gap:16px;text-align:center;padding:24px;font-size:20px;font-weight:600}
.note .choices{justify-content:center}.note .choices button{background:var(--paper);height:52px;padding:0 24px}
`;

export class Stage {
  constructor(root, { compact, onArea, tools = [] }) {
    this.root = root;
    this.compact = compact;
    this.onArea = onArea;
    this.tools = tools;
    this.showInput = true;
    this.speaker = new Speaker();
    this.ear = new Ear({
      onblocked: () => this.tell(this.t.touch),
      onlevel: (level) => this.mic?.style.setProperty("--level", level.toFixed(2)),
    });
  }

  get t() {
    return texts(this.hass?.language);
  }

  setHass(hass) {
    const old = this.hass?.connection;
    this.hass = hass;
    if (hass.connection === old) return;
    // After a cut or a restart, ask for the whole situation again.
    this.again ??= () => this.connect();
    old?.removeEventListener("ready", this.again);
    hass.connection.addEventListener("ready", this.again);
    this.connect();
  }

  setArea(areaId) {
    if (areaId === this.areaId && this.unsubscribe) return;
    if (this.debug) this.toggleDebug();
    this.areaId = areaId;
    this.connect();
  }

  // Whether this screen may be woken by voice. Chosen on the screen itself: it keeps
  // its microphone open.
  get wakeable() {
    return Boolean(this.areaId) && localStorage.getItem(`${DOMAIN}.wake.${this.areaId}`) === "1";
  }

  set wakeable(on) {
    const key = `${DOMAIN}.wake.${this.areaId}`;
    if (on) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
    this.showEars();
  }

  build() {
    if (this.box) return;
    const { t } = this;
    this.canvas = el("canvas");
    this.bubble = el("div", { className: "bubble", hidden: true });
    this.bubble.setAttribute("role", "status");
    this.input = el("input", { placeholder: t.ask, autocomplete: "off", maxLength: 500, enterKeyHint: "send" });
    this.input.setAttribute("aria-label", t.ask);
    const attend = () => this.player?.attend(this.input.value !== "" && this.root.activeElement === this.input);
    for (const type of ["input", "focus", "blur"]) this.input.addEventListener(type, attend);
    this.input.addEventListener("input", () => this.showEars());
    this.attend = attend;
    this.form = el("form", { onsubmit: (e) => this.ask(e) }, this.input);
    this.earButton = Object.assign(button(t.wake, ICONS.ear, () => this.toggleWake()), { className: "ear" });
    this.mic = Object.assign(button(t.speak, ICONS.mic, () => this.toggleMic()), { className: "mic" });
    this.sendButton = Object.assign(button(t.send, ICONS.send), { type: "submit", onclick: null });
    this.form.append(this.earButton, this.mic, this.sendButton);
    this.showEars();
    this.callButton = el("button", { type: "button", className: "call", hidden: true, textContent: t.call, onclick: () => this.call() });
    this.panel = el("div", { className: "panel", hidden: true });
    this.debugPanel = el("div", { className: "panel debug", hidden: true });
    this.bar = el("div", { className: "tools" });
    if (this.hass.user?.is_admin)
      this.bar.append(button(t.settings, ICONS.look, () => this.togglePanel()));
    this.bar.append(...this.tools);
    this.note = el("div", { className: "note", hidden: true });
    this.box = el("div", { className: `stage${this.compact ? " compact" : ""}` }, this.canvas, this.bubble, this.callButton, this.form, this.bar, this.panel, this.debugPanel, this.note);
    this.root.append(this.box);
    this.canvas.onclick = () => (this.here ? null : this.call());
    this.observer = new ResizeObserver(([entry]) => {
      this.size = entry.contentRect;
      this.player?.resize(this.size.width, this.size.height);
    });
    this.observer.observe(this.box);
    this.seen = new IntersectionObserver(([entry]) => {
      if (this.player) this.player.visible = entry.isIntersecting;
    });
    this.seen.observe(this.box);
    // The mascot must not walk into a window that nobody can see.
    this.watch = () => (document.hidden ? this.disconnect() : this.connect());
    document.addEventListener("visibilitychange", this.watch);
  }

  async connect() {
    this.disconnect();
    if (document.hidden && this.box) return;
    if (!this.hass || !this.root.isConnected && !this.root.host?.isConnected) return;
    this.build();
    const turn = (this.turn = (this.turn ?? 0) + 1);
    try {
      const unsubscribe = await this.hass.connection.subscribeMessage(
        (message) => turn === this.turn && this.receive(message),
        { type: `${DOMAIN}/subscribe`, area_id: this.areaId ?? null },
        { resubscribe: false },
      );
      if (turn === this.turn) {
        this.unsubscribe = unsubscribe;
        if (this.wakeable && !this.debug) this.listen();
      } else unsubscribe();
    } catch (err) {
      if (turn !== this.turn) return;
      this.say(this.t.notready);
      this.retry = setTimeout(() => this.connect(), 5000);
      console.error("home-mascotte", err);
    }
  }

  // Try everything on this screen, without any order to the house.
  toggleDebug() {
    this.debug?.stop();
    this.debug = this.debug ? null : new Debug(this, this.decor[this.areaId] ?? {});
    this.panel.hidden = true;
    if (this.debug) {
      // A request would reach the real devices.
      this.deafen();
      if (!this.here) this.call();
      this.fillDebug();
    } else if (this.wakeable) this.listen();
    this.debugPanel.hidden = !this.debug;
    this.refresh();
  }

  fillDebug() {
    const { t, debug } = this;
    const { scrollTop } = this.debugPanel;
    this.debugPanel.replaceChildren(
      el("button", { type: "button", className: "wide", textContent: t.quit, onclick: () => this.toggleDebug() }),
      el("p", { textContent: t.debugging.note }),
      ...debug.groups().flatMap(([title, items]) => [
        ...(title ? [el("h2", { textContent: title })] : []),
        el("div", { className: "choices" }, ...items.map(([name, onclick, pressed]) => {
          const b = el("button", { type: "button", textContent: name, onclick });
          if (pressed !== undefined) b.setAttribute("aria-pressed", pressed);
          return b;
        })),
      ]),
    );
    this.debugPanel.scrollTop = scrollTop;
  }

  // The real voice, that only the server can make.
  trySpeech() {
    this.debug.mood("talk");
    this.debug.after(6000, () => (this.debug.scene = this.debug.quiet()));
    this.send("choose", { voice: this.house.voice, sample: this.t.sample }).catch((err) => console.error("home-mascotte", err));
  }

  disconnect() {
    this.turn = (this.turn ?? 0) + 1;
    clearTimeout(this.retry);
    this.deafen();
    this.speaker.stop();
    this.quiet?.();
    this.speech = null;
    // The connection may already be gone, and the subscription with it.
    Promise.resolve(this.unsubscribe?.()).catch(() => {});
    this.unsubscribe = null;
  }

  destroy() {
    this.debug?.stop();
    this.debug = null;
    this.disconnect();
    this.hass?.connection.removeEventListener("ready", this.again);
    this.hass = null;
    this.player?.dispose();
    this.player = null;
    this.observer?.disconnect();
    this.seen?.disconnect();
    if (this.watch) document.removeEventListener("visibilitychange", this.watch);
    this.box?.remove();
    this.box = null;
  }

  async receive(message) {
    if (message.type === "stopped") {
      this.retry = setTimeout(() => this.connect(), 1500);
      return;
    }
    if (message.type === "snapshot" && this.outdated(message.version)) return;
    this.main = message.main;
    if (message.type === "snapshot") {
      this.house = message;
      this.scene = null;
    }
    if (message.outside) this.outside = message.outside;
    if (message.decor) this.decor = message.decor;
    if (message.scene && (!this.scene || message.scene.n >= this.scene.n)) this.scene = message.scene;
    if (message.type === "snapshot") {
      this.fillPanel();
      await this.dress();
    }
    this.refresh();
  }

  // A wall screen has nobody to reload it after an update. Once per version, in
  // case the browser keeps serving the old file.
  outdated(version) {
    if (!version || version === VERSION || sessionStorage.getItem(DOMAIN) === version) return false;
    sessionStorage.setItem(DOMAIN, version);
    location.reload();
    return true;
  }

  get area() {
    return this.house?.areas.find((a) => a.id === this.areaId);
  }

  get here() {
    return Boolean(this.main && this.area && this.scene?.area_id === this.areaId);
  }

  async dress() {
    if (!this.area) return;
    if (!this.player) {
      // Three.js is only downloaded by pages that show the mascot.
      const { Player } = await import("./player.js");
      if (!this.box || this.player) return;
      try {
        this.player = new Player(this.canvas, { compact: this.compact });
      } catch (err) {
        console.error("home-mascotte", err);
        this.say(this.t.webgl);
        return;
      }
      this.player.speaker = this.speaker;
      if (this.size) this.player.resize(this.size.width, this.size.height);
    }
    const { player } = this;
    const results = await Promise.allSettled([player.setRoom(this.area.room.url), player.setMascot(this.house.mascot.url)]);
    for (const r of results) if (r.status === "rejected") console.error("home-mascotte", r.reason);
    if (this.box) player.start();
  }

  refresh() {
    if (!this.box || !this.house) return;
    const { area, t, debug } = this;
    const scene = debug?.scene ?? this.scene;
    const here = debug ? debug.here : this.here;
    this.note.hidden = Boolean(area);
    this.form.hidden = !area || !this.showInput || Boolean(debug);
    if (!area) {
      this.askArea();
      return;
    }
    const narrow = this.size?.width <= 700;
    if (debug) this.player?.setInset(narrow ? this.size.height * 0.42 : 0, narrow ? 0 : 300);
    else this.player?.setInset(this.showInput ? 64 : 0);
    this.player?.setDecor(debug?.decor ?? this.decor[this.areaId] ?? { light: false, night: false });
    this.player?.setOutside(debug?.outside ?? this.outside);
    const waiting = Boolean(scene.gesture?.rooms?.includes(this.areaId));
    this.player?.play({ ...scene, waiting, side: this.side() }, here);
    this.callButton.hidden = this.here || Boolean(debug);
    const there = this.house.areas.find((a) => a.id === this.scene.area_id)?.name;
    this.callButton.textContent = this.main ? (there ? t.where(there) : t.call) : t.second;
    this.callButton.disabled = !this.main;
    this.speak(this.here ? this.scene.speech : null);
    this.say(this.notice || (here ? this.caption(scene) : ""));
  }

  caption(scene) {
    const { t } = this;
    if (scene.gesture?.step === "fail")
      return { crank: t.stuck, dim: t.unlit, paint: t.unlit, stove: t.cold, music: t.mute, remote: t.dark, scene: t.error }[scene.gesture.type] ?? t.failed;
    if (scene.problem) return t[scene.problem] ?? t.error;
    if (scene.mood === "sleep") return "Zzz…";
    if (scene.mood === "listen" && this.hearing) return t.listening;
    return scene.text;
  }

  // 1 when the mascot goes to a room further in the list, -1 when it comes back.
  side() {
    const place = (id) => this.house.areas.findIndex((a) => a.id === id);
    return place(this.scene.area_id) >= place(this.scene.from) ? 1 : -1;
  }

  say(text) {
    this.bubble.hidden = !text;
    this.bubble.textContent = text ?? "";
  }

  // A word from the screen itself, over what the mascot says.
  tell(text) {
    clearTimeout(this.noticeTimer);
    this.notice = text;
    this.noticeTimer = setTimeout(() => {
      this.notice = null;
      this.refresh();
    }, Math.max(5000, text.length * 75));
    this.refresh();
  }

  // Say the text aloud, then tell the server that it is over.
  speak(speech) {
    if ((speech?.id ?? null) === (this.speech ?? null)) return;
    this.speech = speech?.id ?? null;
    this.speaker.stop();
    this.quiet?.();
    this.silence = null;
    if (!speech) return;
    this.silence = new Promise((resolve) => (this.quiet = resolve));
    this.speaker.say(speech.url).then(async (heard) => {
      // Without sound, leave the time to read.
      if (!heard) await new Promise((r) => setTimeout(r, Math.max(3000, (this.scene?.text?.length ?? 0) * 75)));
      if (this.speech !== speech.id) return;
      this.quiet();
      if (this.hass) this.send("spoken", { speech_id: speech.id }).catch(() => {});
    });
  }

  showEars() {
    if (!this.form) return;
    const typing = this.input.value !== "";
    this.mic.hidden = typing;
    this.sendButton.hidden = !typing;
    this.mic.setAttribute("aria-pressed", Boolean(this.hearing));
    this.earButton.setAttribute("aria-pressed", this.wakeable);
  }

  hear(hearing) {
    this.hearing = hearing;
    this.mic?.style.setProperty("--level", 0);
    this.showEars();
    this.refresh();
  }

  toggleMic() {
    if (!this.hearing && !this.asked) this.listen({ now: true });
    else {
      this.deafen();
      if (this.wakeable) this.listen();
    }
  }

  toggleWake() {
    this.wakeable = !this.wakeable;
    this.deafen();
    if (this.wakeable) this.listen({ first: true });
    else this.tell(this.t.asleep);
  }

  deafen() {
    this.earTurn = (this.earTurn ?? 0) + 1;
    this.asked = false;
    this.ear.close();
    if (this.hearing) this.hear(false);
  }

  // Take one request right away, then wait for the wake word if this screen may.
  async listen({ now = false, first = false } = {}) {
    this.deafen();
    const turn = this.earTurn;
    const over = () => turn !== this.earTurn;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    let conversation = null;
    this.asked = now;
    while (now || this.wakeable) {
      const started = performance.now();
      let end;
      try {
        end = await this.ear.listen(
          this.hass.connection,
          { type: `${DOMAIN}/listen`, area_id: this.areaId, wake: !now, conversation_id: conversation },
          (event) => {
            if (event.type === "ready" && first) this.tell(this.t.awake(event.phrase));
            if (event.type === "ready") first = false;
            if (event.type === "listening") this.notice = null;
            if (event.type !== "ready") this.hear(event.type === "listening");
          },
        );
        if (over()) return;
      } catch (err) {
        if (over()) return;
        if (!err.code) console.error("home-mascotte", err);
        const mine = err instanceof Deaf;
        if (now || first || mine) this.tell(this.t[err.code] ?? this.t.error);
        // Assist may still be starting; the browser will not change its mind.
        if (mine || first) this.wakeable = false;
        if (mine || !this.wakeable) break;
        now = this.asked = false;
        await wait(20000);
        if (over()) return;
        continue;
      }
      this.hear(false);
      this.asked = false;
      if (now && end?.error === "failed") this.tell(this.t.error);
      // Wait for the end of the speech, not to hear itself.
      await this.silence;
      if (over()) return;
      now = Boolean(end?.again);
      conversation = now ? end.conversation_id : null;
      if (!now && performance.now() - started < 1500) await wait(3000);
      if (over()) return;
    }
    if (!over()) this.deafen();
  }

  askArea() {
    const { t } = this;
    const areas = this.house.areas;
    this.note.replaceChildren(
      el("div", { textContent: areas.length ? t.choose : t.none }),
      el("div", { className: "choices" }, ...areas.map((a) => el("button", { type: "button", textContent: a.name, onclick: () => this.onArea(a.id) }))),
    );
  }

  send(command, data = {}) {
    return this.hass.connection.sendMessagePromise({ type: `${DOMAIN}/${command}`, ...data });
  }

  async ask(event) {
    event.preventDefault();
    const text = this.input.value.trim();
    if (!text) return;
    this.input.value = "";
    this.attend();
    this.showEars();
    try {
      await this.send("ask", { text, area_id: this.areaId });
    } catch (err) {
      console.error("home-mascotte", err);
      this.input.value = text;
      this.showEars();
      this.say(this.t.error);
    }
  }

  call() {
    if (this.area && this.main) this.send("call", { area_id: this.areaId }).catch((err) => console.error("home-mascotte", err));
  }

  togglePanel() {
    this.panel.hidden = !this.panel.hidden;
    if (!this.panel.hidden) this.findVoices();
  }

  async findVoices() {
    try {
      this.voices = await voices(this.hass);
    } catch (err) {
      // No text-to-speech at all.
      console.debug("home-mascotte", err);
      this.voices = [];
    }
    if (this.box) this.fillPanel();
  }

  fillPanel() {
    const { t, house, area } = this;
    const choices = (list, current, pick) =>
      el("div", { className: "choices" }, ...list.map((m) => {
        const b = el("button", { type: "button", textContent: m.name, onclick: () => pick(m.id) });
        b.setAttribute("aria-pressed", m.id === current);
        return b;
      }));
    const choose = (data) => this.send("choose", data).catch((err) => console.error("home-mascotte", err));
    this.panel.replaceChildren(el("h2", { textContent: t.mascot }), choices(house.mascots, house.mascot.id, (mascot) => choose({ mascot })));
    if (area)
      this.panel.append(
        el("h2", { textContent: t.decor }),
        choices([{ id: "", name: t.auto }, ...house.rooms], area.custom ? area.room.id : "", (room) => choose({ area_id: area.id, room })),
      );
    this.panel.append(
      el("h2", { textContent: t.wander }),
      choices([{ id: true, name: t.yes }, { id: false, name: t.no }], house.wander, (wander) => choose({ wander })),
    );
    if (this.voices?.length) {
      // Each choice carries its voice; the one in use may have disappeared.
      const same = (a, b) => ["engine", "language", "voice"].every((k) => a[k] === b[k]);
      const option = (name, voice) => el("option", { textContent: name, value: JSON.stringify(voice), selected: same(voice, house.voice) });
      const select = el("select", {
        onchange: () => choose({ voice: JSON.parse(select.value), sample: t.sample }),
      }, option(t.assist, {}), option(t.silent, { engine: "none" }), ...this.voices.map((e) => {
        const group = el("optgroup", {}, ...e.voices.map((v) => option(v.name, v.voice)));
        group.label = e.name;
        return group;
      }));
      select.setAttribute("aria-label", t.voice);
      this.panel.append(el("h2", { textContent: t.voice }), select);
    }
    // With one weather entity there is nothing to choose.
    if (house.weathers.length > 1)
      this.panel.append(
        el("h2", { textContent: t.weather }),
        choices([{ id: "", name: t.auto }, ...house.weathers], house.weather, (weather) => choose({ weather })),
      );
    if (area && !this.compact)
      this.panel.append(el("h2", { textContent: t.debug }), el("div", { className: "choices" }, el("button", { type: "button", textContent: t.start, onclick: () => this.toggleDebug() })));
    if (this.onArea && house.areas.length)
      this.panel.append(el("h2", { textContent: t.room }), choices(house.areas, area?.id, (id) => this.onArea(id)));
  }
}
