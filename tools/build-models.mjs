// Draws the shipped mascots and rooms, and writes them as .glb files.
// The names given to nodes and materials are the contract read by the player:
// see docs/MODELS.md.
import { mkdirSync, writeFileSync } from "node:fs";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// GLTFExporter was written for browsers.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend();
    });
  }
};

const OUT = new URL("../custom_components/home_mascotte/assets/", import.meta.url);

const cache = new Map();
const mat = (color, name = "", extra = {}) => {
  const key = color + name + JSON.stringify(extra);
  if (!cache.has(key)) {
    const m = new T.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, ...extra });
    m.name = name || `c${color.slice(1)}`;
    cache.set(key, m);
  }
  return cache.get(key);
};
const add = (parent, geometry, material, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) => {
  geometry.deleteAttribute("uv"); // no textures
  const mesh = new T.Mesh(mergeVertices(geometry), material);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
};
const node = (parent, name, pos = [0, 0, 0]) => {
  const group = new T.Group();
  group.name = name;
  group.position.set(...pos);
  parent.add(group);
  return group;
};
const box = (w, h, d, r = 0.04) =>
  new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const ball = (r, w = 24, h = 16) => new T.SphereGeometry(r, w, h);
const pill = (r, l) => new T.CapsuleGeometry(r, l, 6, 14);
const tube = (r1, r2, h, s = 28) => new T.CylinderGeometry(r1, r2, h, s);

// Mascots: 1 unit tall, feet at y = 0, facing +z.

function face(body, { y, z, gap, size, ink = "#2a1b2e", cheek, cheekGap, mouthY, mouthZ = z, mouthTilt = 0 }) {
  for (const [side, x] of [["l", gap], ["r", -gap]]) {
    const eye = node(body, `eye_${side}`, [x, y, z]);
    add(eye, ball(size), mat(ink, "", { roughness: 0.25 }), [0, 0, 0], [0, 0, 0], [0.8, 1.12, 0.45]);
    add(eye, ball(size * 0.3), mat("#ffffff", "", { roughness: 0.3 }), [size * 0.25, size * 0.42, size * 0.4]);
    add(body, ball(size * 0.95), mat(cheek), [x + Math.sign(x) * cheekGap, y - size * 1.75, z - size * 0.1], [0, 0, 0], [1, 0.68, 0.4]);
  }
  const mouth = node(body, "mouth", [0, mouthY, mouthZ]);
  mouth.rotation.x = mouthTilt;
  const smile = new T.TorusGeometry(size * 0.62, size * 0.17, 8, 18, Math.PI);
  add(mouth, smile, mat(ink, "", { roughness: 0.25 }), [0, size * 0.3, 0], [0, 0, Math.PI]).name = "mouth_smile";
  const open = node(mouth, "mouth_open");
  add(open, ball(size * 0.62), mat(ink, "", { roughness: 0.25 }), [0, 0, 0], [0, 0, 0], [1, 1, 0.35]);
  add(open, ball(size * 0.36), mat("#ff7d6b"), [0, -size * 0.26, size * 0.12], [0, 0, 0], [1, 0.65, 0.4]);
}

function maisonnette() {
  const root = new T.Group();
  root.name = "mascot";
  const cream = mat("#ffe3b8", "main");
  const roof = mat("#f2573a", "accent");
  const boots = mat("#c23c26");
  for (const [side, x] of [["l", 0.14], ["r", -0.14]]) {
    const leg = node(root, `leg_${side}`, [x, 0.17, 0]);
    add(leg, pill(0.06, 0.05), cream, [0, -0.05, 0]);
    add(leg, ball(0.095), boots, [0, -0.1, 0.025], [0, 0, 0], [0.9, 0.72, 1.2]);
  }
  const body = node(root, "body", [0, 0.14, 0]);
  add(body, box(0.6, 0.48, 0.46, 0.13), cream, [0, 0.25, 0]);
  const gable = new T.Shape();
  gable.moveTo(-0.24, 0);
  gable.lineTo(0.24, 0);
  gable.lineTo(0, 0.25);
  add(body, new T.ExtrudeGeometry(gable, { depth: 0.32, bevelSize: 0.045, bevelThickness: 0.045, bevelSegments: 4 }), cream, [0, 0.44, -0.16]);
  for (const s of [1, -1])
    add(body, box(0.5, 0.095, 0.6, 0.045), roof, [s * 0.185, 0.615, 0], [0, 0, -s * 0.8]);
  add(body, ball(0.06), roof, [0, 0.775, 0], [0, 0, 0], [0.9, 0.7, 5]);
  add(body, box(0.12, 0.26, 0.12, 0.025), mat("#d9472c"), [-0.21, 0.76, -0.08]);
  add(body, box(0.16, 0.06, 0.16, 0.025), cream, [-0.21, 0.88, -0.08]);
  node(body, "smoke", [-0.21, 0.93, -0.08]);
  face(body, { y: 0.32, z: 0.23, gap: 0.11, size: 0.05, cheek: "#ff9a83", cheekGap: 0.065, mouthY: 0.215 });
  for (const [side, s] of [["l", 1], ["r", -1]]) {
    const arm = node(body, `arm_${side}`, [s * 0.29, 0.28, 0.03]);
    const upper = add(arm, pill(0.045, 0.15), cream, [s * 0.045, -0.095, 0.01], [0, 0, s * 0.42]);
    upper.name = `arm_mesh_${side}`;
    const hand = node(arm, `hand_${side}`, [s * 0.09, -0.2, 0.02]);
    add(hand, ball(0.062), mat("#ffd29a"));
  }
  return root;
}

function goutte() {
  const root = new T.Group();
  root.name = "mascot";
  const skin = mat("#35b8c4", "main", { roughness: 0.35 });
  const feet = mat("#1d7f93", "accent");
  for (const [side, x] of [["l", 0.12], ["r", -0.12]]) {
    const leg = node(root, `leg_${side}`, [x, 0.12, 0]);
    add(leg, ball(0.095), feet, [0, -0.055, 0.04], [0, 0, 0], [0.95, 0.68, 1.25]);
  }
  const body = node(root, "body", [0, 0.08, 0]);
  const profile = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const a = t * Math.PI;
    // A sphere whose top stretches into a point.
    const r = 0.33 * Math.sin(a) * (1 - 0.62 * Math.max(0, t - 0.45) ** 0.9);
    profile.push(new T.Vector2(Math.max(r, 0.0001), 0.32 - 0.32 * Math.cos(a) + 0.24 * Math.max(0, t - 0.5) ** 1.5 * 2.8));
  }
  add(body, new T.LatheGeometry(profile, 40), skin);
  add(body, ball(0.055), mat("#c9f4f2", "", { roughness: 0.2 }), [0.15, 0.5, 0.2], [0, 0, -0.5], [0.55, 1.1, 0.4]);
  face(body, { y: 0.33, z: 0.315, gap: 0.105, size: 0.052, cheek: "#ff9fb0", cheekGap: 0.06, mouthY: 0.215, mouthZ: 0.318, mouthTilt: 0.35 });
  node(body, "smoke", [0, 0.9, 0]);
  return root;
}

// Rooms: a box open to the front and the right. 1 unit = the height of a mascot.

function shell(wall, side, floor, plinth) {
  const root = new T.Group();
  root.name = "room";
  add(root, new T.BoxGeometry(9, 0.2, 5), mat(floor), [0, -0.1, 0]);
  add(root, new T.BoxGeometry(9, 4.6, 0.2), mat(wall, "wall"), [0, 2.3, -1.9]);
  add(root, new T.BoxGeometry(0.2, 4.6, 5), mat(side, "wall_side"), [-3.1, 2.3, 0]);
  add(root, new T.BoxGeometry(9, 0.16, 0.06), mat(plinth), [0, 0.08, -1.78]);
  add(root, new T.BoxGeometry(0.06, 0.16, 5), mat(plinth), [-2.98, 0.08, 0]);
  node(root, "anchor_mascot", [0, 0, 0.35]);
  return root;
}
function lamp(root, color, x = 0.52, z = 0.45) {
  // The cord the mascot pulls hangs from the lamp.
  const y = 2.05;
  add(root, tube(0.012, 0.012, 2.4, 8), mat("#3a2a35"), [x, y + 1.3, z]);
  const shade = [[0.09, 0.3], [0.13, 0.28], [0.36, 0.0], [0.33, 0.0], [0.11, 0.25]].map((p) => new T.Vector2(...p));
  add(root, new T.LatheGeometry(shade, 36), mat(color, "", { side: T.DoubleSide }), [x, y, z]);
  add(root, ball(0.105), mat("#fff1c9", "lamp_bulb"), [x, y + 0.04, z]);
  node(root, "anchor_lamp", [x, y - 0.05, z]);
  node(root, "anchor_cord", [x, y + 0.02, z]);
}
function windowPane(root, x, y, w = 1.15, h = 1.3, frame = "#fff3df", curtain) {
  const g = node(root, "window", [x, y, -1.78]);
  add(g, new T.PlaneGeometry(w, h), mat("#9fd8ee", "sky", { roughness: 1 }), [0, 0, 0.012]);
  for (const [px, py, sx, sy] of [[0, h / 2, w + 0.16, 0.09], [0, -h / 2, w + 0.26, 0.11], [w / 2, 0, 0.09, h], [-w / 2, 0, 0.09, h], [0, 0, 0.05, h], [0, 0.1, w, 0.05]])
    add(g, box(sx, sy, 0.12, 0.02), mat(frame), [px, py, 0.05]);
  if (curtain)
    for (const s of [1, -1])
      for (let i = 0; i < 4; i++)
        add(g, pill(0.065, h + 0.1), mat(curtain), [s * (w / 2 + 0.02 + i * 0.085), -0.08, 0.14 + (i % 2) * 0.03]);
  if (curtain) add(g, tube(0.025, 0.025, w + 0.9, 12), mat("#5b3a2c"), [0, h / 2 + 0.16, 0.16], [0, 0, Math.PI / 2]);
}
function plant(root, x, z, pot, s = 1) {
  const g = node(root, "plant", [x, 0, z]);
  g.scale.setScalar(s);
  add(g, tube(0.2, 0.15, 0.32), mat(pot), [0, 0.16, 0]);
  const leaf = mat("#3f9a5f");
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const tilt = 0.25 + (i % 3) * 0.24;
    const l = add(g, ball(0.2, 14, 10), i % 2 ? leaf : mat("#57b374"), [Math.cos(a) * tilt * 0.55, 0.72 + (i % 3) * 0.16, Math.sin(a) * tilt * 0.55], [0, 0, 0], [0.42, 1.35, 0.16]);
    l.rotation.set(Math.sin(a) * tilt, -a, -Math.cos(a) * tilt);
  }
}
function picture(root, x, y, w, h, back, shapes) {
  add(root, box(w + 0.1, h + 0.1, 0.06, 0.02), mat("#fff3df"), [x, y, -1.77]);
  add(root, new T.PlaneGeometry(w, h), mat(back), [x, y, -1.735]);
  for (const [dx, dy, r, c] of shapes) add(root, new T.CircleGeometry(r, 24), mat(c), [x + dx, y + dy, -1.73 + r * 0.01]);
}

function livingRoom() {
  const root = shell("#2f8f94", "#28797f", "#c98a55", "#fff3df");
  add(root, tube(1.35, 1.35, 0.03, 48), mat("#ffe3b8"), [0.1, 0.016, 0.35]);
  add(root, tube(1.1, 1.1, 0.035, 48), mat("#f7b267"), [0.1, 0.02, 0.35]);
  const sofa = node(root, "sofa", [-1.55, 0, -1.05]);
  const c = mat("#f0674a");
  add(sofa, box(2.1, 0.36, 0.85, 0.12), c, [0, 0.36, 0]);
  add(sofa, box(2.1, 0.75, 0.3, 0.13), c, [0, 0.68, -0.34]);
  for (const s of [1, -1]) {
    add(sofa, box(0.3, 0.6, 0.9, 0.13), mat("#dd5237"), [s * 1.02, 0.42, 0.02]);
    add(sofa, box(0.88, 0.18, 0.68, 0.08), mat("#ff8064"), [s * 0.43, 0.58, 0.08]);
    for (const z of [0.3, -0.3]) add(sofa, tube(0.035, 0.025, 0.2, 10), mat("#5b3a2c"), [s * 0.9, 0.1, z]);
  }
  add(sofa, box(0.42, 0.42, 0.16, 0.075), mat("#ffd166"), [-0.6, 0.84, -0.05], [-0.25, 0.2, 0.2]);
  add(sofa, box(0.38, 0.38, 0.15, 0.07), mat("#fff3df"), [0.62, 0.82, -0.05], [-0.25, -0.2, -0.12]);
  windowPane(root, -1.45, 2.12, 1.55, 1.3, "#fff3df", "#ffd9a0");
  const shelf = node(root, "shelf", [2.05, 0, -1.45]);
  add(shelf, box(1.35, 0.62, 0.5, 0.04), mat("#8a5233"), [0, 0.43, 0]);
  for (const s of [1, -1]) {
    add(shelf, box(0.6, 0.46, 0.04, 0.02), mat("#a9683f"), [s * 0.32, 0.43, 0.245]);
    add(shelf, ball(0.028), mat("#ffd166"), [s * 0.08, 0.45, 0.28]);
    add(shelf, tube(0.035, 0.025, 0.14, 10), mat("#5b3a2c"), [s * 0.55, 0.07, 0.1]);
  }
  ["#ff8064", "#ffd166", "#fff3df", "#2a6f86", "#f0674a"].forEach((k, i) =>
    add(shelf, box(0.075, 0.32 + (i % 3) * 0.05, 0.26, 0.012), mat(k), [-0.5 + i * 0.085, 0.9 + (i % 3) * 0.025, 0]));
  add(shelf, tube(0.1, 0.07, 0.26), mat("#fff3df"), [0.35, 0.87, 0]);
  add(shelf, ball(0.17), mat("#57b374"), [0.35, 1.12, 0], [0, 0, 0], [1, 0.9, 1]);
  node(root, "spot_sit", [-1.15, 0.67, -0.86]);
  node(root, "spot_window", [0.5, 0, -1.1]);
  node(root, "anchor_crank", [-0.12, 0, -1.3]);
  node(root, "spot_1", [-0.95, 0, 0.75]);
  node(root, "spot_2", [1.35, 0, 0.15]);
  picture(root, 2.05, 2.15, 0.85, 0.65, "#ffe3b8", [[-0.12, -0.05, 0.2, "#f0674a"], [0.16, 0.08, 0.14, "#2f8f94"]]);
  plant(root, -2.55, 0.75, "#fff3df", 1.05);
  lamp(root, "#ffd166");
  return root;
}

function bedroom() {
  const root = shell("#a4577a", "#8d4768", "#d9a679", "#ffe9e0");
  add(root, box(2.7, 0.05, 1.9, 0.02), mat("#ffd7cf"), [0.25, 0.026, 0.45]);
  const bed = node(root, "bed", [-1.85, 0, -0.75]);
  add(bed, box(1.6, 1.25, 0.16, 0.07), mat("#e09a4a"), [0, 0.62, -0.98]);
  add(bed, box(1.55, 0.26, 2.05, 0.06), mat("#e09a4a"), [0, 0.26, 0]);
  add(bed, box(1.45, 0.26, 1.95, 0.11), mat("#fff3ea"), [0, 0.47, 0.02]);
  add(bed, box(1.56, 0.24, 1.32, 0.11), mat("#3f7fb0"), [0, 0.53, 0.37]);
  add(bed, box(1.58, 0.1, 0.3, 0.05), mat("#bfe0f2"), [0, 0.63, -0.24]);
  for (const s of [1, -1]) add(bed, box(0.6, 0.2, 0.4, 0.095), mat("#ffffff"), [s * 0.35, 0.7, -0.66], [-0.3, 0, 0]);
  const stand = node(root, "stand", [1.55, 0, -1.4]);
  add(stand, box(0.72, 0.62, 0.55, 0.05), mat("#e09a4a"), [0, 0.38, 0]);
  for (const y of [0.52, 0.25]) {
    add(stand, box(0.6, 0.22, 0.04, 0.02), mat("#f3b567"), [0, y, 0.275]);
    add(stand, ball(0.03), mat("#8d4768"), [0, y, 0.31]);
  }
  add(stand, box(0.34, 0.06, 0.24, 0.015), mat("#3f7fb0"), [-0.1, 0.72, 0.02], [0, 0.3, 0]);
  add(stand, box(0.3, 0.05, 0.22, 0.015), mat("#ffd166"), [-0.09, 0.775, 0.02], [0, -0.1, 0]);
  add(stand, tube(0.09, 0.09, 0.05), mat("#fff3ea"), [0.24, 0.8, 0.02], [Math.PI / 2, 0, 0]);
  node(root, "spot_sleep", [-1.3, 0.66, 0.2]);
  node(root, "spot_sit", [-1.25, 0.66, 0.5]);
  node(root, "spot_window", [0.1, 0, -1.2]);
  node(root, "anchor_crank", [0.78, 0, -1.35]);
  node(root, "spot_1", [-0.6, 0, 0.95]);
  node(root, "spot_2", [1.3, 0, 0.3]);
  windowPane(root, -0.2, 2.15, 1.4, 1.3, "#ffe9e0", "#f7c6b8");
  picture(root, 1.75, 2.2, 0.6, 0.75, "#ffe9d6", [[0, 0.08, 0.19, "#ffd166"], [0, -0.26, 0.1, "#a4577a"]]);
  plant(root, 2.45, -1.2, "#ffd7cf", 0.95);
  lamp(root, "#ffe9d6");
  return root;
}

function neutral() {
  const root = shell("#e8cda6", "#d9ba8e", "#a9714a", "#fff6e6");
  add(root, tube(1.3, 1.3, 0.03, 48), mat("#fff1da"), [0.1, 0.016, 0.35]);
  windowPane(root, -1.35, 2.1, 1.55, 1.35, "#fff6e6");
  plant(root, -2.35, -0.95, "#e0684b", 1.25);
  node(root, "spot_sit", [1.9, 0.6, -0.9]);
  node(root, "spot_window", [-1.2, 0, -1.2]);
  node(root, "anchor_crank", [-0.3, 0, -1.3]);
  node(root, "spot_1", [-0.95, 0, 0.6]);
  node(root, "spot_2", [1.25, 0, 0.4]);
  add(root, box(0.9, 0.46, 0.9, 0.12), mat("#3c8f9b"), [2, 0.24, -0.95]);
  add(root, box(0.82, 0.16, 0.82, 0.075), mat("#59aab5"), [2, 0.52, -0.95]);
  picture(root, 1.75, 2.15, 0.8, 0.8, "#fff1da", [[0, -0.02, 0.25, "#e0684b"]]);
  lamp(root, "#e0684b");
  return root;
}

async function write(kind, id, name, object) {
  const scene = new T.Scene();
  scene.name = name;
  scene.add(object);
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
  mkdirSync(new URL(`${kind}/`, OUT), { recursive: true });
  writeFileSync(new URL(`${kind}/${id}.glb`, OUT), Buffer.from(glb));
  console.log(`${kind}/${id}.glb`, Math.round(glb.byteLength / 1024), "KB");
}

await write("mascots", "maisonnette", "Maisonnette", maisonnette());
await write("mascots", "goutte", "Goutte", goutte());
await write("rooms", "living_room", "Salon", livingRoom());
await write("rooms", "bedroom", "Chambre", bedroom());
await write("rooms", "neutral", "Neutre", neutral());
