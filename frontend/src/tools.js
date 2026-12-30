// What the mascot holds or throws: brush, log, remote control, magic wand, nightcap,
// and the small things that fly around.
import {
  CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, OctahedronGeometry,
  Quaternion, SphereGeometry, TorusGeometry, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const UP = V(0, 1, 0);
const paint = (color, extra = {}) => new MeshStandardMaterial({ color, roughness: 0.6, ...extra });
const mesh = (parent, geometry, material, x = 0, y = 0, z = 0) => {
  const m = new Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
};

export class Tools {
  constructor(scene) {
    this.scene = scene;
    this.items = {};
    for (const name of ["brush", "log", "remote", "wand"]) {
      const item = (this.items[name] = new Group());
      item.visible = false;
      scene.add(item);
      this[name](item);
    }
    this.cap = new Group();
    this.nightcap(this.cap);
    this.cap.scale.setScalar(0.001);
  }

  brush(item) {
    this.pole = mesh(item, new CylinderGeometry(0.02, 0.024, 1, 10).translate(0, 0.5, 0), paint("#e0a458"));
    this.head = new Group();
    item.add(this.head);
    mesh(this.head, new CylinderGeometry(0.055, 0.03, 0.09, 14), paint("#8d8496", { metalness: 0.3 }), 0, -0.1);
    this.ink = paint("#ffffff");
    mesh(this.head, new CapsuleGeometry(0.06, 0.09, 6, 14), this.ink, 0, 0.02).scale.z = 0.55;
  }

  log(item) {
    mesh(item, new CylinderGeometry(0.075, 0.075, 0.34, 16).rotateZ(Math.PI / 2), paint("#8a5233"));
    for (const x of [0.172, -0.172]) mesh(item, new CylinderGeometry(0.06, 0.06, 0.004, 16).rotateZ(Math.PI / 2), paint("#e8c08a"), x);
  }

  remote(item) {
    // Points to +Y, like everything that is aimed.
    mesh(item, new RoundedBoxGeometry(0.11, 0.3, 0.05, 3, 0.02), paint("#3b3244"), 0, 0.08);
    mesh(item, new SphereGeometry(0.026, 12, 8), paint("#ff6142"), 0, 0.17, 0.025);
    for (const [x, y] of [[-0.025, 0.09], [0.025, 0.09], [-0.025, 0.03], [0.025, 0.03]]) mesh(item, new SphereGeometry(0.014, 10, 6), paint("#fff3df"), x, y, 0.025);
  }

  wand(item) {
    mesh(item, new CylinderGeometry(0.014, 0.02, 0.42, 10).translate(0, 0.17, 0), paint("#5b3a2c"));
    this.star = mesh(item, new OctahedronGeometry(0.085), paint("#ffd166", { emissive: "#ffb347", emissiveIntensity: 0.8 }), 0, 0.44);
  }

  nightcap(cap) {
    const cloth = paint("#5a6cc0", { roughness: 0.9 });
    const white = paint("#fff8ec", { roughness: 1 });
    mesh(cap, new TorusGeometry(0.155, 0.042, 10, 26).rotateX(Math.PI / 2), white, 0, 0.01);
    mesh(cap, new ConeGeometry(0.16, 0.26, 24), cloth, 0, 0.14);
    const tip = mesh(cap, new ConeGeometry(0.075, 0.22, 18), cloth, 0.085, 0.24);
    tip.rotation.z = -2;
    mesh(cap, new SphereGeometry(0.05, 14, 10), white, 0.19, 0.19);
  }

  // `use`: { name, hand, aim, color, flying }, or null when the hands are empty.
  update(dt, use, asleep) {
    for (const [name, item] of Object.entries(this.items)) {
      const mine = use?.name === name;
      const size = mine ? Math.min(1, (item.size ?? 0) + dt * 7) : 0;
      item.size = size;
      item.visible = mine && size > 0 && Boolean(use.hand);
      if (!item.visible) continue;
      item.position.copy(use.hand);
      item.scale.setScalar(size);
      const way = use.aim ? use.aim.clone().sub(use.hand) : V(0, 1, 0.25);
      const length = way.length();
      if (name === "log") item.rotation.set(use.spin ?? 0, 0.35, 0.12);
      else item.quaternion.copy(new Quaternion().setFromUnitVectors(UP, way.normalize()));
      if (name === "brush") {
        this.pole.scale.y = Math.max(0.1, length - 0.1);
        this.pole.position.y = -0.12;
        this.head.position.y = length - 0.06;
        if (use.color) this.ink.color.lerp(use.color, 1 - Math.exp(-8 * dt));
      }
      if (name === "wand") this.star.rotation.y += dt * 5;
    }
    const goal = asleep ? 1 : 0;
    const k = (this.capSize = (this.capSize ?? 0) + (goal - (this.capSize ?? 0)) * (1 - Math.exp(-9 * dt)));
    this.cap.visible = k > 0.02;
    this.cap.scale.setScalar(Math.max(0.001, k) * (this.unit ?? 1));
  }

  // On the head, whatever the model.
  wear(actor, body, unit) {
    this.unit = body ? unit : 1;
    this.cap.removeFromParent();
    if (body) {
      body.node.add(this.cap);
      this.cap.position.set(0, 0.88 * unit - body.p.y, 0);
    } else {
      actor.add(this.cap);
      this.cap.position.set(0, 0.92, 0);
    }
  }

  dispose() {
    for (const root of [...Object.values(this.items), this.cap])
      root.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
  }
}

// Notes, stars and puffs. A fixed number of them, used in turn.
const MANY = 28;

export class Sparks {
  constructor(scene) {
    this.root = new Group();
    scene.add(this.root);
    const ball = new SphereGeometry(0.05, 12, 8);
    const stem = new CylinderGeometry(0.011, 0.011, 0.2, 6);
    const flag = new RoundedBoxGeometry(0.075, 0.03, 0.018, 1, 0.008);
    const star = new OctahedronGeometry(0.05);
    this.shapes = [ball, stem, flag, star];
    this.next = 0;
    this.all = Array.from({ length: MANY }, () => {
      const group = new Group();
      const material = new MeshStandardMaterial({ transparent: true, roughness: 0.7 });
      const kinds = { note: new Group(), star: new Mesh(star, material), puff: new Mesh(ball, material) };
      const head = new Mesh(ball, material);
      head.scale.set(1, 0.75, 0.6);
      const line = new Mesh(stem, material);
      line.position.set(0.042, 0.1, 0);
      const end = new Mesh(flag, material);
      end.position.set(0.075, 0.19, 0);
      kinds.note.add(head, line, end);
      group.add(...Object.values(kinds));
      group.visible = false;
      this.root.add(group);
      return { group, material, kinds, life: 0 };
    });
  }

  emit(kind, at, { speed = V(0, 0.5, 0), color = "#ffd166", life = 1.4, size = 1, glow = 0.35 } = {}) {
    const s = this.all[(this.next = (this.next + 1) % MANY)];
    for (const [name, shape] of Object.entries(s.kinds)) shape.visible = name === kind;
    Object.assign(s, { kind, speed: speed.clone(), life, total: life, size, phase: Math.random() * 6 });
    s.material.color.set(color);
    s.material.emissive.copy(new Color(color));
    s.material.emissiveIntensity = glow;
    s.group.position.copy(at);
    s.group.visible = true;
  }

  update(dt) {
    for (const s of this.all) {
      if (s.life <= 0) continue;
      s.life -= dt;
      const age = 1 - s.life / s.total;
      s.group.visible = s.life > 0;
      s.group.position.addScaledVector(s.speed, dt);
      if (s.kind === "star") s.group.rotation.y += dt * 6;
      else if (s.kind === "note") {
        s.group.position.x += Math.sin(age * 7 + s.phase) * 0.25 * dt;
        s.group.rotation.z = Math.sin(age * 9 + s.phase) * 0.25;
      } else s.speed.multiplyScalar(Math.exp(-2 * dt));
      const grow = s.kind === "puff" ? 0.7 + age * 1.6 : Math.min(1, age * 8);
      s.group.scale.setScalar(Math.max(0.01, s.size * grow));
      s.material.opacity = Math.min(1, (1 - age) * 2.2) * (s.kind === "puff" ? 0.75 : 1);
    }
  }

  dispose() {
    for (const shape of this.shapes) shape.dispose();
    for (const s of this.all) s.material.dispose();
  }
}
