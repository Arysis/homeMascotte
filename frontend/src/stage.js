// One screen: the 3D stage, the speech bubble, the text field and the settings.
// Used by both the card and the full page.
import { texts } from "./texts.js";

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
form button{background:var(--warm);color:#2a1b2e}
.tools{position:absolute;top:max(12px,env(safe-area-inset-top));right:12px;display:flex;gap:8px}
.tools.left{right:auto;left:12px}
.tools button{box-shadow:0 3px 0 #0002}
.compact .tools{display:none}
.call{position:absolute;left:50%;top:max(14px,4%);transform:translateX(-50%);padding:0 20px;font-weight:600;box-shadow:0 4px 0 #0002;max-width:calc(100% - 24px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.stage:not(.compact) .call{max-width:calc(100% - 260px)}
.panel{position:absolute;right:12px;top:68px;width:min(300px,calc(100% - 24px));max-height:calc(100% - 90px);overflow:auto;background:var(--paper);border-radius:20px;padding:18px;box-shadow:0 6px 0 #0002;display:grid;gap:8px}
.panel h2{font-size:15px;margin:8px 0 2px}.panel h2:first-child{margin-top:0}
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
    this.areaId = areaId;
    this.connect();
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
    this.attend = attend;
    this.form = el("form", { onsubmit: (e) => this.ask(e) }, this.input, Object.assign(button(t.send, ICONS.send), { type: "submit", onclick: null }));
    this.callButton = el("button", { type: "button", className: "call", hidden: true, textContent: t.call, onclick: () => this.call() });
    this.panel = el("div", { className: "panel", hidden: true });
    this.bar = el("div", { className: "tools" });
    if (this.hass.user?.is_admin)
      this.bar.append(button(t.settings, ICONS.look, () => this.togglePanel()));
    this.bar.append(...this.tools);
    this.note = el("div", { className: "note", hidden: true });
    this.box = el("div", { className: `stage${this.compact ? " compact" : ""}` }, this.canvas, this.bubble, this.callButton, this.form, this.bar, this.panel, this.note);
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
      if (turn === this.turn) this.unsubscribe = unsubscribe;
      else unsubscribe();
    } catch (err) {
      if (turn !== this.turn) return;
      this.say(this.t.notready);
      this.retry = setTimeout(() => this.connect(), 5000);
      console.error("home-mascotte", err);
    }
  }

  disconnect() {
    this.turn = (this.turn ?? 0) + 1;
    clearTimeout(this.retry);
    // The connection may already be gone, and the subscription with it.
    Promise.resolve(this.unsubscribe?.()).catch(() => {});
    this.unsubscribe = null;
  }

  destroy() {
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
      if (this.size) this.player.resize(this.size.width, this.size.height);
    }
    const { player } = this;
    const results = await Promise.allSettled([player.setRoom(this.area.room.url), player.setMascot(this.house.mascot.url)]);
    for (const r of results) if (r.status === "rejected") console.error("home-mascotte", r.reason);
    if (this.box) player.start();
  }

  refresh() {
    if (!this.box || !this.house) return;
    const { area, t, scene } = this;
    this.note.hidden = Boolean(area);
    this.form.hidden = !area || !this.showInput;
    if (!area) {
      this.askArea();
      return;
    }
    this.player?.setInset(this.showInput ? 64 : 0);
    this.player?.setDecor(this.decor[this.areaId] ?? { light: false, night: false });
    this.player?.setOutside(this.outside);
    this.player?.play({ ...scene, side: this.side() }, this.here);
    this.callButton.hidden = this.here;
    const there = this.house.areas.find((a) => a.id === scene.area_id)?.name;
    this.callButton.textContent = this.main ? (there ? t.where(there) : t.call) : t.second;
    this.callButton.disabled = !this.main;
    const failed = scene.gesture?.step === "fail";
    this.say(this.here ? (failed ? (scene.gesture.type === "crank" ? t.stuck : t.failed) : scene.mood === "sleep" ? "Zzz…" : scene.text) : "");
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
    try {
      await this.send("ask", { text, area_id: this.areaId });
    } catch (err) {
      console.error("home-mascotte", err);
      this.input.value = text;
      this.say(this.t.error);
    }
  }

  call() {
    if (this.area && this.main) this.send("call", { area_id: this.areaId }).catch((err) => console.error("home-mascotte", err));
  }

  togglePanel() {
    this.panel.hidden = !this.panel.hidden;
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
    // With one weather entity there is nothing to choose.
    if (house.weathers.length > 1)
      this.panel.append(
        el("h2", { textContent: t.weather }),
        choices([{ id: "", name: t.auto }, ...house.weathers], house.weather, (weather) => choose({ weather })),
      );
    if (this.onArea && house.areas.length)
      this.panel.append(el("h2", { textContent: t.room }), choices(house.areas, area?.id, (id) => this.onArea(id)));
  }
}
