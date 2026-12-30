// The 3D stage: one room, and the mascot when the server gave it to this screen.
import {
  ACESFilmicToneMapping, AmbientLight, Box2, Box3, CatmullRomCurve3, Color, DirectionalLight,
  Group, HemisphereLight, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PointLight,
  Quaternion, Scene, SphereGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Floor, Radio, Stove, Television, warm } from "./furniture.js";
import { Life } from "./life.js";
import { Outside } from "./outside.js";
import { MOOD_POSE, PARTS, POSES } from "./poses.js";
import { Shutter } from "./shutter.js";
import { Sparks, Tools } from "./tools.js";

const loader = new GLTFLoader();
const files = new Map();
const load = (url) => {
  if (!files.has(url)) {
    const file = loader.loadAsync(url);
    file.catch(() => files.delete(url));
    files.set(url, file);
  }
  return files.get(url).then((gltf) => {
    // Materials are cloned: each stage lights its own room.
    const scene = gltf.scene.clone(true);
    const copies = new Map();
    scene.traverse((o) => {
      if (!o.isMesh) return;
      if (!copies.has(o.material)) copies.set(o.material, o.material.clone());
      o.material = copies.get(o.material);
    });
    return scene;
  });
};

const damp = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

// Seconds of each step of the gesture.
const GRAB = 0.2;
const PULL = 0.16;
const RELEASE = 0.22;
const HAPPY = 1.1;
const TURN = 1.3; // at least

// The other gestures: how long each one takes, and when the house is seen to obey.
const ACT = { dim: 0.9, paint: 1.6, stove: 0.8, remote: 0.5, music: 0.5, scene: 1.3 };
const CLICK = { dim: 0, paint: 0.2, stove: 0.45, remote: 0.12, music: 0.2, scene: 0.55 };
// What each one changes in the room. Until then, the room stays as it was.
const LAMP = ["light", "lamp"];
const CHANGES = { cord: LAMP, dim: LAMP, paint: LAMP, stove: ["stove"], remote: ["tv"], music: ["music"], scene: [...LAMP, "cover", "stove", "tv", "music"] };
const CORDS = ["cord", "dim"];

// Units per second.
const STROLL = 1.15;
const TRIP = 2.6;
const RUN = 7;
const HURRY = 3.6;

export class Player {
  constructor(canvas, { compact = false } = {}) {
    this.canvas = canvas;
    this.compact = compact;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.ratio = Math.min(devicePixelRatio || 1, 1.75);

    // Two pictures in one: the world outside, then the room over it. Whatever the room
    // leaves open shows the outside.
    this.renderer.autoClear = false;
    this.outside = new Outside();

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(30, 1, 0.1, 40);
    this.sky = new HemisphereLight("#ffffff", "#c99a78", 1);
    this.ambient = new AmbientLight("#ffffff", 0.3);
    this.sun = new DirectionalLight("#fff2dc", 2);
    this.sun.position.set(3.2, 5.5, 5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.radius = 4;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -2, near: 1, far: 14 });
    this.bulb = new PointLight("#ffc56e", 0, 9, 1.6);
    this.scene.add(this.sky, this.ambient, this.sun, this.bulb);

    this.cord = new Group();
    this.rope = new Mesh(undefined, new MeshStandardMaterial({ color: "#fff3df", roughness: 0.8 }));
    this.knob = new Mesh(new SphereGeometry(0.055, 18, 12), new MeshStandardMaterial({ color: "#ff6142", roughness: 0.45 }));
    this.rope.castShadow = this.knob.castShadow = true;
    this.cord.add(this.rope, this.knob);
    this.scene.add(this.cord);
    this.swing = 0;
    this.shutter = new Shutter(this.scene);
    this.furniture = { stove: new Stove(this.scene), tv: new Television(this.scene), music: new Radio(this.scene) };
    // Where each gesture is played, when it is not under the lamp.
    this.stations = { crank: this.shutter, stove: this.furniture.stove, remote: this.furniture.tv, music: this.furniture.music };
    this.view = this.shutter;
    this.tools = new Tools(this.scene);
    this.sparks = new Sparks(this.scene);
    this.focus = 0;

    this.actor = new Group();
    this.actor.visible = false;
    this.scene.add(this.actor);
    this.parts = {};
    this.offsets = {};
    this.mood = "idle";
    this.action = null;
    this.walk = null;
    this.present = false;
    this.decor = { light: false, night: false };
    this.lit = 0;
    this.tint = warm.clone();
    this.time = 0;
    this.anchor = { mascot: V(0, 0, 0.35), cord: V(0.52, 2.07, 0.45), lamp: V(0.52, 2, 0.45) };
    this.frames = { count: 0, since: 0 };
    this.visible = true;
    this.place = this.anchor.mascot.clone();
    this.places = [];
    this.panes = [];
    this.life = new Life(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this.request = requestAnimationFrame(loop);
      if (!this.visible || document.hidden) return;
      // Resting, 30 images a second are enough: tablets stay cool.
      if (!this.action && !this.walk && now - this.last < 30) return;
      const dt = Math.max(0, now - this.last) / 1000;
      this.last = now;
      this.step(Math.min(dt, 0.1));
      this.watchSpeed(dt);
    };
    this.request = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.request);
  }

  dispose() {
    this.stop();
    this.disposed = true;
    for (const root of [this.room, this.actor, this.cord]) this.free(root);
    this.shutter.dispose();
    for (const f of Object.values(this.furniture)) f.dispose();
    this.tools.dispose();
    this.sparks.dispose();
    this.outside.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  free(root) {
    // Geometries are shared through the file cache; materials are ours.
    root?.traverse((o) => o.material?.dispose());
  }

  // A slow device loses sharpness first, then shadows.
  watchSpeed(dt) {
    const f = this.frames;
    if (dt > 0.5) return;
    f.count += 1;
    f.since += dt;
    if (f.since < 3) return;
    if (f.count / f.since < 18) {
      if (this.ratio > 1) this.ratio = 1;
      else if (this.renderer.shadowMap.enabled) {
        this.renderer.shadowMap.enabled = false;
        this.sun.castShadow = false;
      } else this.ratio = Math.max(0.6, this.ratio - 0.2);
      this.resize();
    }
    f.count = f.since = 0;
  }

  resize(width = this.width, height = this.height) {
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.aim();
  }

  aim() {
    const { width, height } = this;
    const aspect = width / height;
    // Keep the mascot and its cord in view, whatever the shape of the screen.
    const target = this.anchor.mascot.clone().add(this.compact ? V(0.2, 0.93, 0) : V(0.2, 1.08, 0));
    const tall = this.compact ? 2.35 : 2.75;
    const wide = this.compact ? 1.9 : 2.3;
    const half = Math.tan((this.camera.fov * Math.PI) / 360);
    // The text field covers the bottom: frame the picture above it.
    const inset = this.inset ?? 0;
    const away = (w, h) => Math.max((h / 2 / half) * (height / Math.max(80, height - inset)), w / 2 / half / aspect);
    let distance = away(wide, tall);
    this.edge = Math.min(3.4, distance * half * aspect + 0.7);
    let slant = 0.2;
    if (this.focus > 0) {
      // Glide to where it acts: on a narrow screen it would be out of the picture.
      const { stand, boxes } = this.view;
      const seen = new Box3().setFromPoints([stand, this.view.crank ?? this.view.at]).expandByVector(V(0.45, 0, 0));
      seen.max.y += 1.9;
      if (boxes[0]) seen.union(boxes[0]);
      const size = seen.getSize(V());
      const k = this.focus * this.focus * (3 - 2 * this.focus);
      target.lerp(seen.getCenter(V()).setZ(stand.z), k);
      distance += (away(size.x + 0.6, size.y + 0.3) - distance) * k;
      // From the side where the cord of the lamp does not cross its face.
      const cord = this.anchor.cord.clone().sub(stand);
      const aside = boxes[0] && boxes[0].max.x - boxes[0].min.x < boxes[0].max.z - boxes[0].min.z;
      // A window on a side wall is only seen from the other side.
      if (this.view.at) slant += ((this.view.side > 0 ? 0.14 : -0.15) - slant) * k;
      else if (aside) slant += (Math.sign(stand.x - boxes[0].max.x) * 0.45 - slant) * k;
      else if (Math.abs(cord.x - 0.2 * cord.z) < Math.abs(cord.x + 0.3 * cord.z)) slant -= 0.5 * k;
    }
    this.camera.position.copy(target).add(V(slant, 0.15, 1).normalize().multiplyScalar(distance));
    this.camera.lookAt(target);
    this.camera.setViewOffset(width, height, -(this.left ?? 0) / 2, inset / 2, width, height);
    this.frameWindow();
  }

  moveCamera(dt) {
    const { station } = this;
    if (station && this.focus === 0) this.view = station;
    // From one place to another, it first comes back to the middle.
    const want = station && station === this.view ? 1 : 0;
    if (this.focus === want) return;
    const step = dt / 0.9;
    this.focus = still() ? want : want > this.focus ? Math.min(1, this.focus + step) : Math.max(0, this.focus - step);
    this.aim();
  }

  // Tell the outside where the windows are in the picture, from -1 to 1.
  frameWindow() {
    this.camera.updateMatrixWorld(true);
    const seen = new Box2();
    for (const pane of this.panes) {
      const { min, max } = new Box3().setFromObject(pane);
      for (let i = 0; i < 8; i++) {
        const p = V(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).project(this.camera);
        seen.expandByPoint(new Vector2(p.x, p.y));
      }
    }
    seen.intersect(new Box2(new Vector2(-1, -1), new Vector2(1, 1)));
    this.outside.frame(this.camera, seen.isEmpty() ? null : seen);
  }

  // What the panels hide, at the bottom and on the left.
  setInset(inset, left = 0) {
    if (inset === this.inset && left === this.left) return;
    this.inset = inset;
    this.left = left;
    this.resize();
  }

  async setRoom(url) {
    if (url === this.roomUrl) return;
    this.roomUrl = url;
    const room = await load(url);
    if (this.disposed || url !== this.roomUrl) return;
    if (this.room) {
      this.scene.remove(this.room);
      this.free(this.room);
    }
    this.room = room;
    this.glow = [];
    this.panes = [];
    room.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      const name = o.material.name;
      if (name.startsWith("lamp")) {
        this.glow.push(o.material);
        o.castShadow = false;
      }
      if (name.startsWith("sky")) {
        // A hole in the wall: drawn first, it hides the wall and shows the outside.
        this.panes.push(o);
        o.material.colorWrite = false;
        o.renderOrder = -1;
        o.castShadow = o.receiveShadow = false;
      }
    });
    this.scene.add(room);
    room.updateMatrixWorld(true);
    const at = (name, fallback) => room.getObjectByName(name)?.getWorldPosition(V()) ?? fallback;
    this.outside.house(new Box3().setFromObject(room));
    this.anchor.mascot = at("anchor_mascot", V(0, 0, 0.35));
    this.anchor.cord = at("anchor_cord", this.anchor.mascot.clone().add(V(0.52, 2.07, 0.1)));
    this.anchor.lamp = at("anchor_lamp", this.anchor.cord);
    this.bulb.position.copy(this.anchor.lamp);
    this.places = [];
    room.traverse((o) => {
      if (o.name.startsWith("spot_")) this.places.push({ name: o.name, at: o.getWorldPosition(V()) });
    });
    if (!this.places.length)
      this.places = [-0.9, 0.95].map((x, i) => ({ name: `spot_${i + 1}`, at: this.home().add(V(x, 0, 0.2)) }));
    let windows = this.panes.map((pane) => new Box3().setFromObject(pane));
    if (!windows.length) {
      // A real opening: the node named "window" is its frame.
      const frame = new Box3();
      room.getObjectByName("window")?.traverse((o) => o.isMesh && frame.expandByObject(o));
      if (!frame.isEmpty()) windows = [frame];
    }
    this.shutter.fit({
      boxes: windows,
      anchor: at("anchor_crank", null),
      spot: this.places.find((s) => s.name === "spot_window")?.at,
      home: this.home(),
    });
    this.furnish(at);
    if (!this.walk) this.place.copy(this.home());
    this.life.rest();
    this.resize();
  }

  // Put the stove, the television and the radio where the model says, or where it is free.
  furnish(at) {
    const home = this.home();
    const { stove, tv, music } = this.furniture;
    const floor = new Floor(this.room, home);
    floor.take(home, 0.6);
    floor.take(this.shutter.crank, 0.2);
    floor.take(this.shutter.stand, 0.25);
    for (const { at: spot } of this.places) if (Math.abs(spot.y - home.y) < 0.1) floor.take(spot, 0.15);
    for (const [name, thing, wanted, radius] of [
      ["anchor_tv", tv, V(2.1, 0, -0.75), 0.5],
      ["anchor_stove", stove, V(-2.3, 0, -0.35), 0.4],
      ["anchor_radio", music, V(2.55, 0, 0.7), 0.32],
    ]) {
      const place = at(name, null) ?? floor.find(V(home.x, home.y, home.z - 0.35).add(wanted), radius);
      thing.place(place, home);
      thing.placed = true;
      floor.take(place, radius);
      floor.take(thing.stand, 0.15);
    }
  }

  async setMascot(url) {
    if (url === this.mascotUrl) return;
    this.mascotUrl = url;
    const model = await load(url);
    if (this.disposed || url !== this.mascotUrl) return;
    this.tools.cap.removeFromParent();
    this.free(this.actor);
    this.actor.clear();
    // Any file is brought to 1 unit tall, feet on the floor.
    const size = new Box3().setFromObject(model);
    const scale = 1 / (size.max.y - size.min.y || 1);
    model.scale.multiplyScalar(scale);
    model.position.y -= size.min.y * scale;
    model.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    this.actor.add(model);
    this.unit = 1 / scale;
    this.parts = {};
    for (const name of [...PARTS, "hand_l", "hand_r", "mouth_smile", "mouth_open"]) {
      const part = model.getObjectByName(name);
      if (part)
        this.parts[name] = { node: part, p: part.position.clone(), q: part.quaternion.clone(), s: part.scale.clone() };
    }
    this.offsets = {};
    this.tools.wear(this.actor, this.parts.body, this.unit);
    this.actor.updateMatrixWorld(true);
  }

  // Orders coming from the server

  setDecor(decor) {
    this.decor = decor;
  }

  setOutside(outside) {
    this.outside.set({ ...outside, night: this.decor.night });
  }

  play(scene, present) {
    if (present !== this.present) {
      const first = this.present === false && !this.actor.visible && this.time < 0.5;
      this.present = present;
      if (first || still()) {
        this.actor.visible = present;
        this.walk = null;
        this.place.copy(this.home());
      } else this.travel(present, scene);
      this.life.rest();
    }
    if (scene.mood !== this.mood) this.life.rest();
    this.mood = scene.mood;
    if (["idle", "listen"].includes(scene.mood)) this.bedtime = false;
    const g = scene.gesture;
    const before = this.frozen ?? this.decor;
    // Good night: a room waits for the mascot to put its light out.
    this.frozen = scene.waiting ? before : null;
    if (!present) {
      this.action = null;
      return;
    }
    // Forgotten by the server, after a restart for example: let go.
    if (!g && this.action && [undefined, "turn"].includes(this.action.verdict)) this.action = null;
    if (g) {
      if (this.action?.id !== g.id && this.done !== g.id)
        this.action = { id: g.id, type: g.type, step: "grab", t: 0, on: g.on, night: g.night, act: g.act, before, from: this.shutter.open, color: g.color && new Color().setRGB(...g.color.map((c) => c / 255), "srgb") };
      if (this.action?.id === g.id && g.step !== "grab") this.action.verdict = g.step;
    }
  }

  home() {
    return this.anchor.mascot.clone();
  }

  get cranking() {
    return this.action?.type === "crank";
  }

  get station() {
    return this.stations[this.action?.type];
  }

  // Where the mascot must be to answer or to act.
  post() {
    return this.station?.stand.clone() ?? this.home();
  }

  // The room as it is to be shown: what a gesture changes waits for that gesture.
  get seen() {
    const a = this.action;
    const now = this.frozen ?? this.decor;
    if (!a || a.clicked || a.type === "crank" || ["tug", "broken"].includes(a.step)) return now;
    return { ...now, ...Object.fromEntries((CHANGES[a.type] ?? []).map((key) => [key, a.before[key]])) };
  }

  // What there is to enjoy in the room, when nothing is asked.
  company() {
    const { stove, tv, music } = this.furniture;
    const { decor } = this;
    const facing = (f) => Math.max(-1.3, Math.min(1.3, Math.atan2(f.at.x - f.stand.x, f.at.z - f.stand.z)));
    const found = [];
    if (decor.music?.playing) found.push({ at: music.stand, pose: "dance", facing: 0, weight: 9 });
    if (decor.tv?.on) found.push({ at: tv.stand, pose: "gaze", facing: facing(tv), weight: 5 });
    if (decor.stove?.fire > 50) found.push({ at: stove.stand, pose: "warm", facing: facing(stove), weight: 4 });
    return found.filter(({ at }) => this.inPicture(at));
  }

  inPicture(at) {
    const side = (x) => Math.abs(at.clone().add(V(x, 0.5, 0)).project(this.camera).x) < 1;
    return side(-0.4) && side(0.4);
  }

  // Places of the room that this screen can show.
  spots() {
    return this.places.filter(({ at }) => this.inPicture(at) && at.distanceTo(this.place) > 0.3);
  }

  // Direction of the window, seen from a place.
  towardsWindow(from) {
    const pane = this.room?.getObjectByName("window")?.getWorldPosition(V());
    return pane ? Math.atan2(pane.x - from.x, pane.z - from.z) : Math.PI;
  }

  // Someone is typing: come closer and listen.
  attend(attentive) {
    if (attentive !== this.attentive) this.life.rest();
    this.attentive = attentive;
  }

  get busy() {
    return Boolean(this.action || this.attentive || this.mood !== "idle");
  }

  go(to, { speed = STROLL, then, delay = 0, leaving = false, trip = false } = {}) {
    this.walk = { from: this.place.clone(), to: to.clone(), speed, then, delay, leaving, trip, done: 0 };
  }

  // Leave by one side, come in by the other: the order of the rooms is kept.
  travel(coming, { rush, side = 1 }) {
    const speed = rush ? RUN : TRIP;
    const out = (sign) => this.home().add(V(sign * this.edge, 0, 0));
    if (coming) {
      this.place.copy(out(-side));
      this.actor.visible = false;
      // Wait until it has left the other screen: there is only one mascot.
      this.go(this.home(), { speed, trip: true, delay: this.exitTime(rush) });
    } else this.go(out(side), { speed, trip: true, leaving: true });
  }

  exitTime(rush) {
    return rush ? 0.45 : 1.5;
  }

  // One image

  step(dt) {
    if (!this.width) return;
    this.time += dt;
    this.moveCamera(dt);
    this.moveActor(dt);
    this.playAction(dt);
    const { seen } = this;
    this.shutter.update(dt, seen.cover, this.cranking ? this.action : null);
    for (const [key, thing] of Object.entries(this.furniture)) thing.update(dt, seen[key], thing === this.station);
    this.pose(dt);
    this.tools.update(dt, this.tool(), this.mood === "sleep" || this.bedtime);
    this.playNotes(dt, seen);
    this.sparks.update(dt);
    this.hangCord(dt);
    this.shutter.detach(this.cranking && this.action.step === "broken" ? this.held : null);
    this.outside.update(dt);
    this.light(dt, seen);
    const { renderer } = this;
    renderer.clear();
    this.outside.draw(renderer, dt);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }

  moveActor(dt) {
    let heading = 0;
    if (this.present && !this.walk?.trip) {
      const far = this.place.distanceTo(this.post()) > 0.02;
      if (this.mood === "sleep") {
        const bed = this.spots().find((s) => s.name === "spot_sleep");
        if (bed && !this.walk && this.life.pose !== "sleep")
          this.go(bed.at, { then: () => (this.life.pose = "sleep") });
      } else if (this.busy && far && !(this.walk?.back && this.walk.to.distanceTo(this.post()) < 0.02)) {
        this.go(this.post(), { speed: this.station ? HURRY : RUN });
        this.walk.back = true;
      } else if (!this.busy && !still()) this.life.update(dt);
    }
    const w = this.walk;
    if (w) {
      if (w.delay > 0) w.delay -= dt;
      else {
        this.actor.visible = true;
        const path = w.to.clone().sub(w.from).setY(0);
        const length = path.length();
        // An exit must be over before the other screen lets it in.
        const speed = w.leaving ? Math.max(w.speed, length / (w.speed === RUN ? 0.4 : 1.4)) : w.speed;
        w.done = Math.min(length, w.done + speed * dt);
        const along = length ? w.done / length : 1;
        this.place.lerpVectors(w.from, w.to, along);
        // Hop on or off furniture at the end or at the start of the way.
        const rise = w.to.y - w.from.y;
        if (Math.abs(rise) > 0.05) {
          const hop = Math.min(0.85, length);
          const k = Math.min(1, Math.max(0, (rise > 0 ? w.done - (length - hop) : w.done) / (hop || 1)));
          this.place.y = w.from.y + rise * k * k * (3 - 2 * k) + Math.sin(k * Math.PI) * 0.35;
        }
        heading = Math.atan2(path.x, path.z);
        if (w.done >= length) {
          this.place.copy(w.to);
          if (w.leaving) this.actor.visible = false;
          this.walk = null;
          w.then?.();
        }
      }
    } else if (this.cranking && this.holding) heading = -this.shutter.side * 0.5;
    else if (this.station && this.holding) {
      const { at, stand } = this.station;
      heading = Math.max(-0.8, Math.min(0.8, Math.atan2(at.x - stand.x, at.z - stand.z)));
    } else if (!this.busy) heading = this.life.facing ?? 0;
    // Turn the short way round.
    const turn = Math.atan2(Math.sin(heading - this.actor.rotation.y), Math.cos(heading - this.actor.rotation.y));
    this.actor.rotation.y += turn * (1 - Math.exp(-11 * dt));
  }

  playAction(dt) {
    const a = this.action;
    if (!a || this.walk) return;
    // Nobody should miss it because the picture was still on its way.
    if (a.step === "grab" && this.station && (this.view !== this.station || this.focus < 0.8)) return;
    a.t += dt;
    const next = (step) => Object.assign(a, { step, t: 0 });
    if (a.step === "grab" && a.t >= GRAB) {
      if (a.verdict === "pull") next("pull");
      else if (a.type === "crank" && (a.verdict === "turn" || a.verdict === "done")) next("turn");
      else if (a.verdict === "done") next("act");
      else if (a.verdict === "fail") next("tug");
    } else if (a.step === "pull" && a.t >= PULL) {
      a.clicked = true; // the decor may light up now
      this.swing = 1;
      next("release");
    } else if (a.step === "act") {
      if (!a.clicked && a.t >= CLICK[a.type]) {
        a.clicked = true;
        // Its nightcap stays on until it sleeps.
        this.bedtime = Boolean(a.night);
        this.effect(a);
      }
      if (a.t >= ACT[a.type]) next(a.night ? "rest" : "release");
    } else if (a.step === "rest" && a.t >= 0.5) {
      this.done = a.id;
      this.action = null;
    } else if (a.step === "turn" && a.verdict === "done" && a.t >= TURN && this.shutter.arrived) next("release");
    else if (a.step === "release" && a.t >= RELEASE) next("happy");
    else if (a.step === "tug" && a.t >= 0.5) next("broken");
    else if ((a.step === "happy" && a.t >= HAPPY) || (a.step === "broken" && a.t >= 4)) {
      this.done = a.id;
      this.action = null;
    }
  }

  // The moment when the house obeys.
  effect(a) {
    const { stove, tv, music } = this.furniture;
    const spread = (n, make) => Array.from({ length: n }, (_, i) => make((i / n) * Math.PI * 2, i));
    if (a.type === "stove" && a.on) {
      stove.stoke();
      spread(7, (_, i) => this.sparks.emit("star", stove.door, { speed: V((i - 3) * 0.16, 0.5 + (i % 3) * 0.25, 0.35), color: "#ff9d3c", life: 0.9, size: 0.45, glow: 1 }));
    } else if (a.type === "stove") spread(5, (_, i) => this.sparks.emit("puff", stove.door, { speed: V((i - 2) * 0.12, 0.45 + (i % 2) * 0.2, 0.25), color: "#b9aeb8", life: 1.5, size: 1.1, glow: 0 }));
    else if (a.type === "remote") {
      tv.blink();
      spread(3, (_, i) => this.sparks.emit("star", tv.center, { speed: V((i - 1) * 0.5, 0.5, 0.4), color: "#9fe3f2", life: 0.7, size: 0.5, glow: 0.8 }));
    } else if (a.type === "music") music.angle -= a.on ? 1.3 : -1.3;
    else if (a.type === "scene" && !a.night)
      spread(16, (angle, i) => this.sparks.emit("star", this.held ?? this.place, { speed: V(Math.cos(angle) * 1.1, 0.35 + Math.sin(angle) * 0.9, 0.3), color: ["#ffd166", "#ff8064", "#7fd6e0", "#ffffff"][i % 4], life: 1.3, size: 0.8, glow: 0.8 }));
    else if (a.type === "scene") {
      const from = this.place.clone().add(V(0, 0.45, 0.35));
      const way = this.anchor.lamp.clone().sub(from);
      spread(6, (_, i) => this.sparks.emit("puff", from.clone().addScaledVector(way, i * 0.1), { speed: way.clone().multiplyScalar(1.5), color: "#ffffff", life: 1, size: 0.8, glow: 0.1 }));
    }
  }

  playNotes(dt, { music }) {
    if (!music?.playing || still()) return;
    this.note = (this.note ?? 0) - dt;
    if (this.note > 0) return;
    this.note = 0.55;
    this.count = ((this.count ?? 0) + 1) % 4;
    this.sparks.emit("note", this.furniture.music.top, { speed: V((this.count - 1.5) * 0.12, 0.42, 0.1), color: ["#ff6142", "#ffd166", "#fff3df", "#7fd6e0"][this.count], life: 2.2, size: 0.95 });
  }

  // What the mascot has in its hand.
  tool() {
    const a = this.action;
    if (!a || this.walk || !this.actor.visible || !["grab", "act", "tug", "broken"].includes(a.step)) return null;
    const hand = this.held;
    const down = a.step === "broken" ? hand?.clone().add(V(0.15, -0.5, 0.3)) : null;
    if (a.type === "paint") {
      const sweep = a.step === "act" ? Math.sin(a.t * 11) * 0.24 : a.step === "tug" ? Math.sin(a.t * 25) * 0.06 : 0;
      const aim = down ?? this.anchor.lamp.clone().add(V(sweep, 0.02 + Math.abs(sweep) * 0.2, 0.2));
      return { name: "brush", hand, aim, color: a.step === "tug" || down ? new Color("#8d8496") : a.color };
    }
    if (a.type === "stove" && a.on && !a.clicked) {
      if (a.step !== "act" || !hand) return { name: "log", hand };
      const k = Math.min(1, a.t / CLICK.stove);
      return { name: "log", hand: hand.clone().lerp(this.furniture.stove.door, k).add(V(0, Math.sin(k * Math.PI) * 0.22, 0)), spin: k * 5 };
    }
    if (a.type === "remote") return { name: "remote", hand, aim: down ?? this.furniture.tv.center };
    if (a.type === "scene" && !a.night) return { name: "wand", hand, aim: down ?? hand?.clone().add(V(Math.sin(this.time * 9) * 0.35, 1, 0.3)) };
    return null;
  }

  get holding() {
    return ["grab", "pull", "act", "turn", "tug", "broken"].includes(this.action?.step);
  }

  get gesturing() {
    return ["grab", "act"].includes(this.action?.step);
  }

  poseName() {
    if (this.walk) return "walk";
    const step = this.action?.step;
    if (this.cranking && (step === "grab" || step === "turn")) return "crank";
    if (this.gesturing) {
      const { type, on, night } = this.action;
      if (type === "stove") return on ? "carry" : "blow";
      if (night) return step === "act" ? "blow" : "listen";
      return { paint: "paint", remote: "point", scene: "cast" }[type] ?? "reach";
    }
    if (step === "rest") return "idle";
    if (step === "pull" || step === "tug") return "pull";
    if (step === "release" || step === "happy") return "happy";
    if (step === "broken") return "doubt";
    if (this.mood !== "idle") return MOOD_POSE[this.mood] ?? "idle";
    if (this.attentive) return "listen";
    return this.life.pose ?? "idle";
  }

  pose(dt) {
    const name = this.poseName();
    const calm = still();
    const pose = POSES[name](name === "crank" ? this.shutter.wheel.rotation.z : calm ? 0 : this.time);
    const speed = this.holding && name !== "doubt" ? 26 : 13;
    const q = new Quaternion();
    for (const key of ["root", ...PARTS]) {
      const o = (this.offsets[key] ??= { r: [0, 0, 0], p: [0, 0, 0], s: [1, 1, 1] });
      const want = pose[key] ?? {};
      for (let i = 0; i < 3; i++) {
        o.r[i] = damp(o.r[i], want.r?.[i] ?? 0, speed, dt);
        o.p[i] = damp(o.p[i], want.p?.[i] ?? 0, speed, dt);
        o.s[i] = damp(o.s[i], want.s?.[i] ?? 1, speed, dt);
      }
      const part = this.parts[key];
      if (!part) continue;
      const { node } = part;
      const unit = this.unit ?? 1;
      node.position.copy(part.p).add(V(...o.p).multiplyScalar(unit));
      node.rotation.set(...o.r);
      node.quaternion.premultiply(part.q);
      node.scale.set(part.s.x * o.s[0], part.s.y * o.s[1], part.s.z * o.s[2]);
    }
    this.actor.position.copy(this.place);
    this.actor.position.y += this.offsets.root.p[1];
    // Blink, and move the lips.
    const blink = !calm && name !== "sleep" && name !== "stretch" && this.time % 4.3 < 0.13 ? 0.08 : 1;
    for (const eye of ["eye_l", "eye_r"]) if (this.parts[eye]) this.parts[eye].node.scale.y *= blink;
    // The mouth follows the voice; without sound, it pretends.
    const voice = this.speaker?.level ?? null;
    const talking = voice === null ? this.mood === "talk" && !this.holding : voice > 0.06;
    const cheer = name === "happy";
    const { mouth_smile: smile, mouth_open: open } = this.parts;
    if (open && smile) {
      open.node.visible = talking || cheer || name === "blow";
      smile.node.visible = !open.node.visible;
      open.node.scale.y = open.s.y * (voice !== null ? 0.35 + 0.8 * voice : cheer ? 1 : 0.45 + 0.55 * Math.abs(Math.sin(this.time * 9) * Math.sin(this.time * 5.3)));
    }
    this.reach(q, dt);
  }

  // Where the hand goes, or null when it has nothing to do.
  goal() {
    const a = this.action;
    if (!a || a.step === "broken") return null;
    if (a.type === "crank") return this.shutter.knob();
    if (CORDS.includes(a.type)) return this.cordEnd();
    if (a.type === "music") return this.furniture.music.button.add(V(0, a.step === "tug" ? Math.sin(a.t * 25) * 0.03 : 0, 0));
    const s = this.hand === "r" ? -1 : 1;
    if (a.type === "paint") return this.place.clone().add(V(s * 0.38, 0.86 + Math.sin(this.time * 11) * 0.03, 0.32));
    if (a.type === "scene") return a.night ? null : this.place.clone().add(V(s * 0.44 + Math.cos(this.time * 9) * 0.06, 0.92 + Math.sin(this.time * 9) * 0.07, 0.25));
    if (a.type === "stove" && !a.on) return null;
    const way = this.station.at.clone().sub(this.place).setY(0).normalize();
    return this.place.clone().addScaledVector(way, 0.4).add(V(0, 0.52, 0.18));
  }

  // Bring the hand to the cord or the crank. Without arms, the whole mascot jumps to it.
  reach(q, dt) {
    if (CORDS.includes(this.action?.type) || this.action?.type === "paint" || this.action?.type === "scene") this.hand = this.anchor.cord.x >= this.anchor.mascot.x ? "l" : "r";
    else if (this.station) this.hand = this.station.side < 0 ? "l" : "r";
    const broken = this.action?.step === "broken";
    let end = this.holding ? this.goal() : null;
    const busy = this.holding && (end || broken);
    this.grip = damp(this.grip ?? 0, busy ? 1 : 0, busy ? 22 : 12, dt);
    if (this.grip < 0.01) return;
    this.actor.updateMatrixWorld(true);
    const side = this.hand;
    const arm = this.parts[`arm_${side}`];
    const hand = this.parts[`hand_${side}`];
    if (arm && hand) {
      // Letting go: the arm comes back from where it was.
      if (!busy) end = this.reached;
      const { node } = arm;
      // Broken: it shows what is left in its hand.
      const show = this.cranking ? V(0.32, 0.5, 0.5) : V(0.5, 0.42, 0.25);
      if (side === "r") show.x *= -1;
      const goal = end ?? this.actor.localToWorld(show);
      this.reached = goal.clone();
      const local = node.parent.worldToLocal(goal.clone()).sub(node.position);
      const rest = hand.p.clone();
      q.setFromUnitVectors(rest.clone().normalize(), local.clone().normalize());
      node.quaternion.slerp(q, this.grip);
      const stretch = Math.min(2, Math.max(0.7, local.length() / (rest.length() * arm.s.x)));
      node.scale.multiplyScalar(1 + (stretch - 1) * this.grip);
      node.updateWorldMatrix(true, true);
      this.held = hand.node.getWorldPosition(V());
      return;
    }
    // Nothing to touch with the tools: they are held in the mouth.
    const touch = ["crank", "music", ...CORDS].includes(this.action?.type);
    const mouth = this.parts.mouth?.node;
    if (mouth && end && touch) {
      const shift = end.clone().sub(mouth.getWorldPosition(V()));
      this.actor.position.lerp(this.actor.position.clone().add(shift).add(V(0, 0, -0.06)), this.grip);
      this.actor.updateMatrixWorld(true);
    }
    if (mouth) this.held = mouth.getWorldPosition(V()).add(V(0, 0, 0.06));
    else this.held = end ?? this.held;
  }

  // Where the knob should be, before the hand moves it.
  cordEnd() {
    const a = CORDS.includes(this.action?.type) ? this.action : null;
    const rest = this.anchor.cord.clone().setY(this.anchor.mascot.y + 1.02);
    let down = 0;
    if (a?.step === "pull") down = Math.min(1, a.t / PULL) * 0.26;
    if (a?.step === "tug") down = Math.abs(Math.sin(a.t * 19)) * 0.2;
    // Brighter as it comes down, softer as it goes up.
    if (a?.step === "act") down = Math.sin(Math.min(1, a.t / ACT.dim) * Math.PI) * (a.on ? 0.24 : -0.2);
    return rest.add(V(0, -down, 0));
  }

  hangCord(dt) {
    const top = this.anchor.cord;
    this.swing = damp(this.swing, 0, 2.2, dt);
    const sway = Math.sin(this.time * 9) * this.swing;
    const mine = CORDS.includes(this.action?.type);
    const broken = mine && this.action?.step === "broken";
    let end = this.cordEnd().add(V(sway * 0.12, Math.abs(sway) * 0.05, 0));
    if (mine && this.holding && this.held && this.actor.visible) end.lerp(this.held, this.grip);
    let points;
    if (broken && this.held) {
      // It came off: it hangs from the hand.
      end = this.held.clone();
      points = [end, end.clone().add(V(0.05, -0.16, 0.05)), end.clone().add(V(0.02, -0.34, 0.03)), end.clone().add(V(0.09, -0.46, 0.06))];
    } else {
      const mid = top.clone().lerp(end, 0.5).add(V(-sway * 0.05, 0, 0));
      points = [top.clone(), mid, end];
    }
    this.rope.geometry?.dispose();
    this.rope.geometry = new TubeGeometry(new CatmullRomCurve3(points), 14, 0.014, 6);
    this.knob.position.copy(points.at(-1));
    this.knob.visible = true;
  }

  light(dt, { light, lamp }) {
    // A dim lamp still shines; a brush or a hand on the cord changes it slowly.
    const goal = light ? 0.22 + 0.78 * ((lamp?.level ?? 100) / 100) : 0;
    const slow = ["dim", "paint"].includes(this.action?.type);
    this.lit = damp(this.lit, goal, slow ? 4 : 16, dt);
    const color = lamp?.color && new Color().setRGB(...lamp.color.map((c) => c / 255), "srgb");
    // Off, a lamp has no color: it keeps the last one while it fades.
    if (light) this.tint.lerp(color ?? warm, 1 - Math.exp(-(slow ? 4 : 16) * dt));
    const { s: vivid } = this.tint.getHSL({});
    // The room follows the light of the day, and darkens a little under the clouds.
    const { dusk } = this.outside;
    const { grey } = this.outside.now;
    const dark = 1 - this.outside.day;
    const { lit } = this;
    const mix = (day, night) => day + (night - day) * dark;
    const cover = 1 - grey * 0.4 * (1 - dark);
    // Closed shutters keep the day out.
    const { shade } = this.shutter;
    const inside = 1 - shade * (0.3 + 0.3 * (1 - dark));
    const flash = this.outside.flash * 0.6 * (1 - shade);
    this.sky.color.set("#ffffff").lerp(new Color("#dfe8f5"), grey).lerp(new Color("#5a6cc0"), dark);
    this.sky.intensity = mix(1.0, 0.6) * (0.55 + 0.45 * cover) * inside + lit * 0.45 + flash;
    // A colored lamp colors the whole room.
    const paint = lit * Math.max(0, vivid - 0.4) * (this.tint.equals(warm) ? 0 : 1);
    this.ambient.color.set("#ffffff").lerp(this.tint, Math.min(1, paint * 1.3));
    this.ambient.intensity = mix(0.25, 0.1) * inside + lit * 0.2 + paint * 0.7;
    this.sun.color.set("#fff2dc").lerp(new Color("#e4ebf5"), grey * 0.8).lerp(new Color("#8fa4ff"), dark).lerp(new Color("#ff9d5c"), dusk * 0.75);
    this.sun.intensity = mix(1.7, 0.75) * cover * inside + lit * 0.45;
    this.bulb.color.copy(this.tint);
    this.bulb.intensity = lit * 9;
    for (const m of this.glow ?? []) {
      m.emissive.copy(this.tint).lerp(new Color("#ffffff"), 0.12);
      m.emissiveIntensity = lit * 2.6;
      m.color.set("#fff1c9").lerp(new Color("#8d8496"), 1 - lit);
    }
  }
}
