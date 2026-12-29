// The shutter of the room and the crank that moves it. Neither is part of the room
// model: they are put in front of whatever window the model has, so any decor gets them.
import {
  BoxGeometry, Box3, CapsuleGeometry, CatmullRomCurve3, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh,
  MeshStandardMaterial, SphereGeometry, TubeGeometry, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const clamp = (x) => Math.min(1, Math.max(0, x));
const damp = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));

const SLAT = 0.1;
const AXLE = V(0, 0.54, 0.11);
const RADIUS = 0.16;
const REACH = 0.52; // from the middle of the mascot to the axle

const TRAVEL = 0.36; // part of the window per second, at most
const DRIFT = 0.025; // while a motor runs without saying where it is
const TURNS = 26; // radians for the whole window
const IDLE_SPIN = 4.5; // radians per second while waiting for news

export class Shutter {
  constructor(scene) {
    this.scene = scene;
    this.open = 1;
    this.shown = 0;
    this.angle = 0;
    this.known = false;
    this.panes = [];
    this.crank = V();
    this.stand = V();
    this.side = 1;
    const paint = (color, roughness = 0.7) => new MeshStandardMaterial({ color, roughness });
    this.slat = paint("#fbeed8");
    this.metal = paint("#6b5662", 0.5);
    this.red = paint("#ff6142", 0.45);
    this.buildCrank();
  }

  buildCrank() {
    const part = (parent, geometry, material, x, y, z) => {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    this.post = new Group();
    this.post.visible = false;
    part(this.post, new CylinderGeometry(0.15, 0.17, 0.05, 28), this.metal, 0, 0.025, 0);
    part(this.post, new CylinderGeometry(0.04, 0.05, 0.46, 16), this.slat, 0, 0.26, 0);
    part(this.post, new RoundedBoxGeometry(0.2, 0.24, 0.16, 3, 0.05), this.slat, 0, AXLE.y, 0);
    this.wheel = new Group();
    this.wheel.position.copy(AXLE);
    part(this.wheel, new CylinderGeometry(0.045, 0.045, 0.07, 20).rotateX(Math.PI / 2), this.metal, 0, 0, 0);
    part(this.wheel, new CapsuleGeometry(0.024, RADIUS, 6, 12), this.metal, 0, RADIUS / 2, 0.03);
    part(this.wheel, new CylinderGeometry(0.018, 0.018, 0.12, 12).rotateX(Math.PI / 2), this.metal, 0, RADIUS, 0.08);
    part(this.wheel, new SphereGeometry(0.055, 18, 12), this.red, 0, RADIUS, 0.13);
    this.post.add(this.wheel);
    this.scene.add(this.post);
  }

  // Put everything in place for a room. `boxes`: its windows. `anchor` and `spot`:
  // where the model wants the crank, or where one stands to look outside.
  fit({ boxes, anchor, spot, home }) {
    this.clear();
    this.boxes = boxes;
    const near = boxes[0]?.getCenter(V());
    if (anchor) {
      this.crank.copy(anchor);
      this.side = Math.sign(home.x - anchor.x) || 1;
      this.stand.copy(anchor).add(V(this.side * REACH, 0, 0.05));
    } else {
      // Nothing planned: next to a place where the mascot is known to fit.
      this.stand.copy(spot ?? home);
      this.side = -(Math.sign((near?.x ?? 0) - this.stand.x) || -1);
      this.crank.copy(this.stand).add(V(-this.side * REACH, 0, -0.05));
    }
    this.post.position.copy(this.crank);
    for (const box of boxes) this.panes.push(this.cover(box, home));
    if (near) this.strap(boxes[0], this.panes[0]);
    this.lay();
  }

  // One window: a roller at the top, and slats that come out of it.
  cover(box, home) {
    const size = box.getSize(V());
    const middle = box.getCenter(V());
    const across = size.x >= size.z; // on the back wall, or on a side wall
    const width = across ? size.x : size.z;
    const group = new Group();
    group.position.set(middle.x, box.max.y, middle.z);
    if (across) group.rotation.y = home.z >= middle.z ? 0 : Math.PI;
    else group.rotation.y = home.x >= middle.x ? Math.PI / 2 : -Math.PI / 2;
    const roller = new Mesh(new RoundedBoxGeometry(width + 0.16, 0.22, 0.2, 3, 0.07), this.slat);
    roller.position.z = 0.08;
    roller.castShadow = true;
    const count = Math.max(1, Math.round(size.y / SLAT));
    const height = size.y / count;
    const slats = new InstancedMesh(new RoundedBoxGeometry(width, height * 0.94, 0.034, 2, 0.015), this.slat, count);
    // Behind the slats, so that no light comes between them.
    const back = new Mesh(new BoxGeometry(width, 1, 0.006), this.metal);
    slats.receiveShadow = true;
    slats.frustumCulled = false;
    group.add(roller, slats, back);
    this.scene.add(group);
    return { group, slats, back, count, height, tall: size.y };
  }

  // What links the crank to the roller, so that one sees what moves what.
  strap(box, { group }) {
    group.updateMatrixWorld(true);
    const half = group.children[0].geometry.boundingBox ?? new Box3().setFromBufferAttribute(group.children[0].geometry.attributes.position);
    const ends = [half.min.x, half.max.x].map((x) => group.localToWorld(V(x * 0.97, 0, 0.25)));
    const from = this.crank.clone().add(V(0, AXLE.y + 0.1, 0));
    const [to] = ends.sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
    const mid = from.clone().lerp(to, 0.5).add(V(0, -0.04, 0.03));
    this.rope = new Mesh(new TubeGeometry(new CatmullRomCurve3([from, mid, to]), 20, 0.013, 6), this.metal);
    this.scene.add(this.rope);
  }

  clear() {
    for (const { group } of this.panes) {
      this.scene.remove(group);
      group.traverse((o) => {
        o.geometry?.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
    }
    this.panes = [];
    if (this.rope) {
      this.scene.remove(this.rope);
      this.rope.geometry.dispose();
      this.rope = null;
    }
  }

  dispose() {
    this.clear();
    this.post.traverse((o) => o.geometry?.dispose());
    for (const m of [this.slat, this.metal, this.red]) m.dispose();
  }

  // `cover`: what the server knows of this room. `action`: the crank being turned.
  update(dt, cover, action) {
    const waiting = action && ["grab", "tug", "broken"].includes(action.step);
    const target = waiting ? action.from : cover ? cover.position / 100 : action ? Number(action.on) : 1;
    if (!this.known) {
      // Nobody should see the shutters move when a page opens.
      this.open = target;
      this.shown = cover ? 1 : 0;
      this.known = true;
    }
    const before = this.open;
    const gap = target - this.open;
    const step = TRAVEL * dt;
    this.arrived = Math.abs(gap) <= Math.max(step, 0.01);
    if (!this.arrived) this.open += Math.sign(gap) * step;
    else if (!waiting && cover?.moving && Math.abs(gap) < 0.1) this.open += cover.moving * DRIFT * dt;
    else if (Math.abs(gap) < 0.01) this.open = target;
    this.open = clamp(this.open);

    // Up is clockwise. The crank turns with the shutter, whoever moves it.
    let spin = (this.open - before) * TURNS;
    if (action?.step === "turn") {
      const way = action.on ? 1 : -1;
      spin = way * Math.max(way * spin, IDLE_SPIN * dt);
    }
    this.angle -= spin;
    const effort = action?.step === "grab" ? Math.sin(action.t * 5) * 0.16 * clamp(action.t - 0.3) : action?.step === "tug" ? Math.sin(action.t * 25) * 0.25 : 0;
    this.wheel.rotation.z = this.angle + effort;

    // With no shutter in this room, the crank only comes out for the time of the gesture.
    const wanted = cover || action || this.open < 0.99 ? 1 : 0;
    this.shown = damp(this.shown, wanted, 9, dt);
    this.lay();
  }

  // The knob comes off in the hand.
  detach(held) {
    if (held) this.wheel.position.copy(held).sub(this.crank).add(V(0, -RADIUS, -0.13));
    else this.wheel.position.copy(AXLE);
    if (held) this.wheel.rotation.z = 0;
  }

  // Where the hand goes.
  knob() {
    return V(-Math.sin(this.wheel.rotation.z) * RADIUS, Math.cos(this.wheel.rotation.z) * RADIUS, 0.13).add(AXLE).add(this.crank);
  }

  // How much of the day is kept out.
  get shade() {
    return this.panes.length ? (1 - this.open) * this.shown : 0;
  }

  lay() {
    const visible = this.shown > 0.01;
    this.post.visible = visible;
    this.post.scale.setScalar(Math.max(0.01, this.shown));
    if (this.rope) this.rope.visible = this.shown > 0.9;
    const place = new Matrix4();
    for (const { group, slats, back, count, height, tall } of this.panes) {
      group.visible = visible;
      group.children[0].scale.setScalar(Math.max(0.01, this.shown));
      const drop = (1 - this.open) * tall;
      slats.count = Math.min(count, Math.ceil(drop / height - 1e-6));
      // The first one is the lowest; the last one is still half in the roller.
      for (let i = 0; i < slats.count; i++) slats.setMatrixAt(i, place.makeTranslation(0, -drop + (i + 0.5) * height, 0.02));
      slats.instanceMatrix.needsUpdate = true;
      slats.visible = back.visible = drop > 0.001;
      back.scale.y = Math.max(0.001, drop);
      back.position.set(0, -drop / 2, 0.004);
    }
  }
}
