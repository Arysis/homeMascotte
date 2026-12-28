// Entry point: the card for dashboards, and the full page.
import { button, ICONS, Stage, STYLE } from "./stage.js";
import { texts } from "./texts.js";

class HomeMascotteCard extends HTMLElement {
  static getConfigForm() {
    const t = texts(document.documentElement.lang);
    return {
      schema: [
        { name: "area", required: true, selector: { area: {} } },
        { name: "height", selector: { number: { min: 200, max: 900, step: 10, mode: "box" } } },
        { name: "input", selector: { boolean: {} } },
      ],
      computeLabel: (field) => ({ area: t.room, height: t.height, input: t.input })[field.name],
    };
  }

  static getStubConfig(hass) {
    return { area: Object.keys(hass.areas ?? {})[0] ?? "", height: 340, input: true };
  }

  setConfig(config) {
    this.config = { height: 340, input: true, ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = `<style>${STYLE}ha-card{position:relative;overflow:hidden;display:block}</style><ha-card></ha-card>`;
    }
    this.card = this.shadowRoot.querySelector("ha-card");
    this.card.style.height = `${this.config.height}px`;
    this.apply();
  }

  set hass(hass) {
    this._hass = hass;
    this.apply();
  }

  connectedCallback() {
    this.apply();
  }

  disconnectedCallback() {
    this.stage?.destroy();
    this.stage = null;
  }

  apply() {
    if (!this.config || !this._hass || !this.isConnected) return;
    if (!this.stage) this.stage = new Stage(this.card, { compact: true });
    this.stage.showInput = this.config.input;
    this.stage.areaId ??= this.config.area;
    this.stage.setHass(this._hass);
    if (this.stage.areaId !== this.config.area) this.stage.setArea(this.config.area);
    this.stage.refresh();
  }

  getCardSize() {
    return Math.ceil((this.config?.height ?? 340) / 50);
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }
}

class HomeMascottePanel extends HTMLElement {
  set hass(hass) {
    this._hass = hass;
    this.apply();
  }

  set route(route) {
    this._route = route;
    this.apply();
  }

  set narrow(narrow) {
    this._narrow = narrow;
    if (this.menu) this.menu.hidden = !narrow;
  }

  connectedCallback() {
    this.apply();
  }

  disconnectedCallback() {
    this.stage?.destroy();
    this.stage = null;
    this.shadowRoot?.replaceChildren();
  }

  apply() {
    if (!this._hass || !this.isConnected) return;
    if (!this.stage) {
      const t = texts(this._hass.language);
      if (!this.shadowRoot) this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = `${STYLE}:host{height:100vh;height:100dvh}`;
      this.shadowRoot.append(style);
      const full = button(t.full, ICONS.full, () =>
        document.fullscreenElement ? document.exitFullscreen() : this.requestFullscreen?.());
      this.stage = new Stage(this.shadowRoot, { compact: false, tools: [full], onArea: (id) => this.go(id) });
      this.stage.areaId = this.areaInUrl();
      this.stage.setHass(this._hass);
      this.menu = button(t.menu, ICONS.menu, () =>
        this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true })));
      this.menu.hidden = !this._narrow;
      const left = document.createElement("div");
      left.className = "tools left";
      left.append(this.menu);
      this.stage.box.append(left);
      return;
    }
    this.stage.setHass(this._hass);
    const area = this.areaInUrl();
    if (area !== this.stage.areaId) this.stage.setArea(area);
  }

  // /mascotte/<area>: each screen can bookmark its own room.
  areaInUrl() {
    const path = this._route?.path ?? "";
    return decodeURIComponent(path.replace(/^\/+/, "").split("/")[0]) || null;
  }

  go(areaId) {
    const base = this._route?.prefix || "/mascotte";
    history.replaceState(history.state, "", `${base}/${encodeURIComponent(areaId)}`);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: true } }));
  }
}

if (!customElements.get("home-mascotte-card")) {
  customElements.define("home-mascotte-card", HomeMascotteCard);
  customElements.define("home-mascotte-panel", HomeMascottePanel);
  window.customCards = window.customCards ?? [];
  window.customCards.push({
    type: "home-mascotte-card",
    name: "Home Mascotte",
    description: "The mascot of the house, in 3D.",
    preview: false,
    documentationURL: "https://github.com/Arysis/homeMascotte",
  });
}
