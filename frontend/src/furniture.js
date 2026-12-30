// The stove, the television and the radio. Like the shutter, they are not part of the
// room model: a room of the house that has one gets it, whatever the decor.
import {
  Box3, BoxGeometry, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Group, Mesh,
  MeshStandardMaterial, PointLight, Raycaster, SphereGeometry, TorusGeometry, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const clamp = (x) => Math.min(1, Math.max(0, x));
const damp = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));
const wave = (t, speed, phase = 0) => Math.sin(t * speed + phase);

class Furniture {
  // `reach`: from the furniture to the mascot that uses it, sideways and to the front.
  constructor(scene, reach) {
    this.reach = reach;
    this.scene = scene;
    this.group = new Group();
    this.group.visible = false;
    this.materials = [];
    this.shown = 0;
    this.time = 0;
    this.at = V();
    this.stand = V();
    this.side = 1;
    this.boxes = [];
    scene.add(this.group);
  }

  paint(color, roughness = 0.65, extra = {}) {
    const material = new MeshStandardMaterial({ color, roughness, ...extra });
    this.materials.push(material);
    return material;
  }

  part(geometry, material, x = 0, y = 0, z = 0, parent = this.group) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  place(at, home) {
    this.at.copy(at);
    this.side = Math.sign(home.x - at.x) || 1;
    this.group.position.copy(at);
    // Turned a little towards the middle of the room.
    this.turn = Math.max(-0.5, Math.min(0.5, (home.x - at.x) * 0.2));
    this.group.rotation.y = this.turn;
    this.stand.copy(at).add(V(this.side * this.reach[0], 0, this.reach[1]));
    this.boxes = [new Box3(V(at.x - 0.5, at.y, at.z - 0.3), V(at.x + 0.5, at.y + 1.05, at.z + 0.3))];
  }

  // A point of the furniture, in the room.
  point(x, y, z) {
    return V(x, y, z).applyAxisAngle(V(0, 1, 0), this.turn ?? 0).add(this.at);
  }

  // `state`: what the house says, or null when the room has none.
  update(dt, state, used) {
    this.time += dt;
    const want = state || used ? 1 : 0;
    // Already there when the page opens.
    this.shown = this.known ? damp(this.shown, want, 9, dt) : want;
    if (this.placed) this.known = true;
    this.group.visible = this.shown > 0.01;
    this.group.scale.setScalar(Math.max(0.01, this.shown));
    if (this.group.visible) this.live(dt, state ?? {});
  }

  dispose() {
    this.group.traverse((o) => o.geometry?.dispose());
    for (const m of this.materials) m.dispose();
  }
}

export class Stove extends Furniture {
  constructor(scene) {
    super(scene, [0.85, 0.28]);
    const iron = this.paint("#4a3f52", 0.55);
    const edge = this.paint("#6b5662", 0.5);
    this.part(new RoundedBoxGeometry(0.68, 0.66, 0.5, 3, 0.09), iron, 0, 0.47, 0);
    this.part(new RoundedBoxGeometry(0.78, 0.07, 0.58, 3, 0.03), edge, 0, 0.82, 0);
    for (const x of [0.24, -0.24]) for (const z of [0.16, -0.16]) this.part(new CylinderGeometry(0.035, 0.025, 0.16, 10), edge, x, 0.08, z);
    this.part(new CylinderGeometry(0.085, 0.085, 3.6, 20), iron, 0, 2.6, -0.1);
    this.part(new CylinderGeometry(0.11, 0.11, 0.07, 20), edge, 0, 0.88, -0.1);
    this.hearth = this.paint("#2a1b2e", 0.9, { emissive: "#ff5a1f", emissiveIntensity: 0 });
    this.part(new RoundedBoxGeometry(0.48, 0.38, 0.04, 3, 0.05), this.hearth, 0, 0.48, 0.245);
    const frame = this.paint("#ffb347", 0.4, { metalness: 0.2 });
    for (const [w, h, x, y] of [[0.54, 0.05, 0, 0.69], [0.54, 0.05, 0, 0.27], [0.05, 0.46, 0.265, 0.48], [0.05, 0.46, -0.265, 0.48]])
      this.part(new RoundedBoxGeometry(w, h, 0.07, 2, 0.02), frame, x, y, 0.255);
    const wood = this.paint("#8a5233", 0.9);
    for (const [x, r] of [[0.02, 1.45], [-0.02, 1.75]]) this.part(new CylinderGeometry(0.035, 0.035, 0.34, 10).rotateZ(r), wood, x, 0.33, 0.28);
    this.flames = [["#ff6a2b", 0.12, 0.34, 0], ["#ff8f3a", 0.085, 0.27, -0.1], ["#ff8f3a", 0.085, 0.25, 0.11], ["#ffd76a", 0.06, 0.19, 0.01]].map(([color, r, h, x], i) => {
      const material = this.paint(color, 1, { emissive: color, emissiveIntensity: 1.1 });
      const flame = this.part(new ConeGeometry(r, h, 14).translate(0, h / 2, 0), material, x, 0.33, 0.275 + i * 0.008);
      flame.scale.z = 0.35;
      flame.castShadow = false;
      return flame;
    });
    this.glow = new PointLight("#ff8a3d", 0, 4, 1.7);
    this.glow.position.set(0, 0.55, 0.75);
    this.group.add(this.glow);
    this.fire = 0;
  }

  // Where the logs go.
  get door() {
    return this.point(0, 0.46, 0.27);
  }

  stoke() {
    this.burst = 1;
  }

  live(dt, { fire = 0 }) {
    this.burst = damp(this.burst ?? 0, 0, 1.6, dt);
    this.fire = damp(this.fire, fire / 100, 3, dt);
    const heat = Math.min(1.35, this.fire + this.burst * 0.5);
    const flicker = 0.85 + 0.1 * wave(this.time, 11) + 0.05 * wave(this.time, 23, 1);
    this.flames.forEach((flame, i) => {
      flame.visible = heat > 0.06;
      flame.scale.x = 0.5 + 0.5 * heat;
      flame.scale.y = Math.max(0.01, heat * (0.92 + 0.16 * wave(this.time, 9 + i * 2.3, i * 2)));
      flame.rotation.z = 0.09 * wave(this.time, 6 + i, i);
    });
    this.hearth.emissiveIntensity = heat * 0.5 * flicker;
    this.glow.intensity = heat * 2.2 * flicker;
  }
}

export class Television extends Furniture {
  constructor(scene) {
    super(scene, [0.95, 0.75]);
    const shell = this.paint("#f2703f", 0.5);
    const leg = this.paint("#5b3a2c", 0.8);
    const cream = this.paint("#fff3df", 0.6);
    this.part(new RoundedBoxGeometry(1.02, 0.72, 0.4, 4, 0.11), shell, 0, 0.68, 0);
    this.part(new RoundedBoxGeometry(0.92, 0.62, 0.05, 3, 0.08), cream, 0, 0.68, 0.19);
    for (const x of [1, -1]) for (const z of [1, -1]) {
      const foot = this.part(new CylinderGeometry(0.03, 0.02, 0.36, 10), leg, x * 0.36, 0.17, z * 0.12);
      foot.rotation.set(z * -0.15, 0, x * 0.18);
    }
    for (const s of [1, -1]) {
      const rod = this.part(new CapsuleGeometry(0.011, 0.36, 4, 8), leg, s * 0.11, 1.2, -0.05);
      rod.rotation.z = -s * 0.5;
      this.part(new SphereGeometry(0.03, 12, 8), cream, s * 0.2, 1.36, -0.05);
    }
    this.picture = new Group();
    this.picture.position.set(-0.09, 0.68, 0.222);
    this.group.add(this.picture);
    this.screen = this.paint("#2f2838", 0.3, { emissive: "#7fd0e8", emissiveIntensity: 0 });
    this.part(new RoundedBoxGeometry(0.66, 0.5, 0.02, 3, 0.01), this.screen, 0, 0, 0, this.picture);
    // A little cartoon: hills, and a ball that bounces over them.
    this.show = new Group();
    this.picture.add(this.show);
    const lit = (color) => this.paint(color, 1, { emissive: color, emissiveIntensity: 0.7 });
    const hill = new CircleGeometry(0.2, 24, 0, Math.PI);
    this.part(hill, lit("#57b374"), -0.12, -0.245, 0.013, this.show);
    this.part(hill.clone().scale(0.8, 0.62, 1), lit("#3f9a5f"), 0.15, -0.245, 0.015, this.show);
    this.ball = this.part(new CircleGeometry(0.055, 20), lit("#ffd166"), 0, 0, 0.017, this.show);
    this.show.traverse((o) => (o.castShadow = o.receiveShadow = false));
    this.knobs = [0.8, 0.63].map((y) => this.part(new CylinderGeometry(0.05, 0.05, 0.05, 18).rotateX(Math.PI / 2), leg, 0.355, y, 0.225));
    this.on = 0;
  }

  get center() {
    return this.point(-0.09, 0.68, 0.23);
  }

  // The picture jumps when it is told something.
  blink() {
    this.jump = 1;
  }

  live(dt, { on = false }) {
    this.on = damp(this.on, on ? 1 : 0, 12, dt);
    this.jump = damp(this.jump ?? 0, 0, 5, dt);
    const hue = (this.time * 0.02) % 1;
    this.screen.emissive.setHSL(0.5 + 0.12 * Math.sin(hue * Math.PI * 2), 0.6, 0.62);
    this.screen.emissiveIntensity = this.on * (0.85 + 0.05 * wave(this.time, 7)) + this.jump * 0.8;
    this.show.visible = this.on > 0.5 && this.jump < 0.5;
    const t = this.time;
    this.ball.position.x = 0.24 * wave(t, 1.1);
    this.ball.position.y = -0.03 + 0.17 * Math.abs(wave(t, 3.1));
  }
}

export class Radio extends Furniture {
  constructor(scene) {
    super(scene, [0.72, 0.22]);
    const wood = this.paint("#5b3a2c", 0.8);
    const shell = this.paint("#2f9c95", 0.5);
    const cream = this.paint("#fff3df", 0.6);
    this.part(new CylinderGeometry(0.33, 0.33, 0.06, 32), wood, 0, 0.42, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const leg = this.part(new CylinderGeometry(0.03, 0.02, 0.42, 10), wood, Math.cos(a) * 0.22, 0.2, Math.sin(a) * 0.22);
      leg.rotation.set(Math.sin(a) * -0.15, 0, Math.cos(a) * 0.15);
    }
    this.box = new Group();
    this.box.position.y = 0.45;
    this.group.add(this.box);
    this.part(new RoundedBoxGeometry(0.6, 0.38, 0.24, 4, 0.08), shell, 0, 0.19, 0, this.box);
    this.cone = this.part(new CylinderGeometry(0.13, 0.13, 0.03, 28).rotateX(Math.PI / 2), cream, -0.12, 0.19, 0.12, this.box);
    this.heart = this.part(new SphereGeometry(0.06, 18, 12), wood, -0.12, 0.19, 0.13, this.box);
    this.heart.scale.z = 0.5;
    this.dial = this.paint("#ffe3b8", 0.5, { emissive: "#ffb347", emissiveIntensity: 0 });
    this.part(new RoundedBoxGeometry(0.2, 0.09, 0.03, 2, 0.015), this.dial, 0.14, 0.27, 0.12, this.box);
    this.knob = this.part(new CylinderGeometry(0.05, 0.05, 0.06, 18).rotateX(Math.PI / 2), this.paint("#ff6142", 0.45), 0.14, 0.13, 0.14, this.box);
    this.part(new BoxGeometry(0.012, 0.045, 0.01), cream, 0, 0.022, 0.034, this.knob);
    const handle = this.part(new TorusGeometry(0.16, 0.018, 8, 20, Math.PI), wood, 0, 0.36, 0, this.box);
    handle.scale.y = 0.6;
    this.music = 0;
    this.angle = 0;
  }

  // Where the hand goes.
  get button() {
    return this.point(0.14, 0.58, 0.18);
  }

  get top() {
    return this.point(-0.05, 0.9, 0.1);
  }

  live(dt, { playing = false }) {
    this.music = damp(this.music, playing ? 1 : 0, 8, dt);
    const beat = Math.abs(wave(this.time, 7)) * this.music;
    this.box.scale.set(1 + beat * 0.035, 1 - beat * 0.05 + 0.03 * this.music, 1);
    this.box.rotation.z = wave(this.time, 7) * 0.03 * this.music;
    this.cone.scale.setScalar(1 + beat * 0.12);
    this.dial.emissiveIntensity = this.music * 0.9;
    this.knob.rotation.z = damp(this.knob.rotation.z, this.angle, 14, dt);
  }
}

// Free places on the floor. A map of what stands on it is made by looking straight
// down: it works with any model, even when the whole room is a single mesh.
const STEP = 0.2;
const AREA = { left: -2.5, right: 2.7, back: -1.35, front: 0.75 };

export class Floor {
  constructor(room, home) {
    this.home = home;
    this.taken = [];
    this.cells = new Set();
    const meshes = [];
    room.traverse((o) => o.isMesh && meshes.push(o));
    const ray = new Raycaster();
    const down = V(0, -1, 0);
    for (let i = 0; i <= (AREA.right - AREA.left) / STEP; i++)
      for (let j = 0; j <= (AREA.front - AREA.back) / STEP; j++) {
        ray.set(V(AREA.left + i * STEP, home.y + 1.5, AREA.back + j * STEP), down);
        const [hit] = ray.intersectObjects(meshes, false);
        // Rugs are fine.
        if (hit && Math.abs(hit.point.y - home.y) < 0.09) this.cells.add(`${i},${j}`);
      }
  }

  take(at, radius) {
    this.taken.push({ at, radius });
  }

  // The closest free place to where the furniture looks best.
  find(wanted, radius) {
    let best = null;
    for (const cell of this.cells) {
      const [i, j] = cell.split(",").map(Number);
      const at = V(AREA.left + i * STEP, this.home.y, AREA.back + j * STEP);
      const far = at.distanceTo(wanted);
      if (best && far >= best.far) continue;
      if (this.taken.some((t) => Math.hypot(t.at.x - at.x, t.at.z - at.z) < t.radius + radius)) continue;
      const n = Math.round(radius / STEP);
      let free = true;
      for (let a = -n; free && a <= n; a++) for (let b = -1; free && b <= 1; b++) if (i + a >= 0 && j + b >= 0) free = this.cells.has(`${i + a},${j + b}`) || AREA.left + (i + a) * STEP > AREA.right;
      if (free) best = { at, far };
    }
    // Everything is full: better too close than missing.
    return best?.at ?? wanted;
  }
}

export const warm = new Color("#ffc56e");
export { clamp, damp };
