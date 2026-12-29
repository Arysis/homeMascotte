// The world around the house: real sky, hills, neighbours, rain and snow, in 3D.
// It knows nothing of the room but the space it takes. The room is drawn over it, so
// the outside shows through any opening of any model, and it never rains indoors.
import {
  BoxGeometry, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Float32BufferAttribute,
  Fog, HemisphereLight, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Conditions of Home Assistant, as amounts between 0 and 1.
const CALM = { clouds: 0, grey: 0, rain: 0, snow: 0, hail: 0, fog: 0, wind: 0.12, storm: 0 };
const WEATHER = {
  sunny: {},
  "clear-night": {},
  partlycloudy: { clouds: 0.5, grey: 0.08 },
  cloudy: { clouds: 1, grey: 0.6 },
  exceptional: { clouds: 1, grey: 0.6 },
  fog: { clouds: 0.3, grey: 0.75, fog: 1, wind: 0.04 },
  rainy: { clouds: 1, grey: 0.75, rain: 0.5, wind: 0.25 },
  pouring: { clouds: 1, grey: 0.92, rain: 1, wind: 0.4 },
  hail: { clouds: 1, grey: 0.85, hail: 1, wind: 0.3 },
  lightning: { clouds: 1, grey: 0.95, storm: 1, wind: 0.5 },
  "lightning-rainy": { clouds: 1, grey: 0.95, rain: 0.85, storm: 1, wind: 0.5 },
  snowy: { clouds: 0.9, grey: 0.5, snow: 1, wind: 0.15 },
  "snowy-rainy": { clouds: 1, grey: 0.7, snow: 0.5, rain: 0.35, wind: 0.25 },
  windy: { clouds: 0.35, grey: 0.05, wind: 1 },
  "windy-variant": { clouds: 0.8, grey: 0.35, wind: 1 },
};

const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const LUNAR_MONTH = 29.530588853 * 86400000;

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const damp = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const tint = (color) => new Color(color);

// The same every time: the landscape does not change between two visits.
const seeded = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const SKY = {
  night: [tint("#0d1540"), tint("#2c3b78")],
  dusk: [tint("#7d74c9"), tint("#ffa552")],
  day: [tint("#3d9df0"), tint("#c4eaff")],
  grey: [tint("#8494a5"), tint("#c2ccd4")],
};
const GRASS = [tint("#86cf6d"), tint("#5fb765"), tint("#4aa06a")];
const WHITE = tint("#f4f8ff");

const FAR = 150;
const GROUND = -0.3;

const lambert = (color) => new MeshLambertMaterial({ color, toneMapped: false });
const flat = (color, extra) => new MeshBasicMaterial({ color, toneMapped: false, fog: false, ...extra });

// Drops fill what the camera sees, at every depth. Those that would be in the house, or
// between the house and the camera, are left out.
const FLAKES = `
  attribute vec4 seed;
  uniform float fall, amount, slant, sway, time, near;
  uniform vec2 size, reach;
  uniform vec3 houseMin, houseMax;
  uniform mat4 eye;
  varying vec2 at;
  varying float close;
  void main() {
    at = uv - 0.5;
    close = 1.0 - seed.w;
    float depth = near + seed.w * 24.0;
    float tall = reach.y * depth;
    float drop = fract(seed.y - fall * (0.85 + seed.z * 0.3) / tall);
    vec3 p = vec3((seed.x * 2.0 - 1.0) * reach.x * depth, (drop * 2.0 - 1.0) * tall, -depth);
    p.x += (0.5 - drop) * 2.0 * tall * slant + sin(time * (0.6 + seed.z) + seed.z * 40.0) * sway;
    vec3 world = (eye * vec4(p, 1.0)).xyz;
    bool indoors = world.z > houseMax.z || all(greaterThan(world, houseMin)) && all(lessThan(world, houseMax));
    vec2 q = position.xy * size;
    q.x -= q.y * slant;
    gl_Position = seed.z < amount && !indoors ? projectionMatrix * vec4(p + vec3(q, 0.0), 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  }`;

function flakes({ count, size, round, sway, opacity, random }) {
  const geometry = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1);
  geometry.index = quad.index;
  geometry.attributes.position = quad.attributes.position;
  geometry.attributes.uv = quad.attributes.uv;
  geometry.setAttribute("seed", new InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, random), 4));
  geometry.instanceCount = count;
  const material = new ShaderMaterial({
    uniforms: {
      fall: { value: 0 }, amount: { value: 0 }, slant: { value: 0 }, sway: { value: sway }, time: { value: 0 },
      near: { value: 8 }, reach: { value: new Vector2(1, 1) }, eye: { value: new Matrix4() },
      houseMin: { value: new Vector3() }, houseMax: { value: new Vector3() },
      size: { value: new Vector2(...size) }, color: { value: tint("#ffffff") }, opacity: { value: opacity },
    },
    vertexShader: FLAKES,
    fragmentShader: `
      uniform vec3 color;
      uniform float opacity;
      varying vec2 at;
      varying float close;
      void main() {
        float shape = ${round ? "1.0 - smoothstep(0.3, 0.5, length(at))" : "1.0 - smoothstep(0.1, 0.5, abs(at.y))"};
        gl_FragColor = vec4(color, shape * opacity * (0.5 + 0.5 * close));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

export class Outside {
  constructor() {
    this.now = { ...CALM };
    this.want = { ...CALM };
    this.sun = { elevation: 35, azimuth: 180 };
    this.wantSun = { ...this.sun };
    this.time = 0;
    this.flash = 0;
    this.nextFlash = 5;
    this.known = false;
    // Where to look for the sun, in the picture (-1 to 1): the window, if there is one.
    this.view = { min: new Vector2(-1, 0), max: new Vector2(1, 1) };

    this.scene = new Scene();
    this.scene.fog = new Fog("#ffffff", 10, 200);
    this.camera = new PerspectiveCamera();
    this.sky = new HemisphereLight("#ffffff", "#b9c4c4", 1.6);
    this.beam = new DirectionalLight("#ffffff", 2);
    this.scene.add(this.sky, this.beam, this.beam.target);
    this.buildSky();
    this.buildLand();
    this.buildClouds();
    const random = seeded(77);
    this.rain = flakes({ count: 3600, size: [0.014, 0.5], sway: 0, opacity: 0.7, random });
    this.snow = flakes({ count: 3600, size: [0.085, 0.085], round: true, sway: 0.18, opacity: 0.95, random });
    this.hail = flakes({ count: 2000, size: [0.055, 0.07], round: true, sway: 0, opacity: 0.95, random });
    this.scene.add(this.rain, this.snow, this.hail);
  }

  buildSky() {
    this.dome = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: {
          high: { value: tint("#000") }, low: { value: tint("#000") }, glow: { value: tint("#000") },
          sun: { value: new Vector2() }, scale: { value: new Vector2(1, 1) }, horizon: { value: 0 }, top: { value: 1 },
        },
        vertexShader: "varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }",
        fragmentShader: `
          uniform vec3 high, low, glow;
          uniform vec2 sun;
          uniform vec2 scale;
          uniform float horizon, top;
          varying vec2 at;
          void main() {
            vec3 c = mix(low, high, smoothstep(horizon, top, at.y));
            float d = length((at - sun) * scale);
            c += glow * (exp(-d * 9.0) * 0.5 + exp(-d * 26.0) * 0.5);
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;

    const random = seeded(2026);
    // Three groups that twinkle in turn.
    this.stars = [0, 1, 2].map(() => {
      const dots = Array.from({ length: 170 }, () => {
        const size = 0.3 + random() * 0.45;
        return new PlaneGeometry(size, size).rotateZ(Math.PI / 4)
          .translate((random() * 2 - 1) * 85, 2 + random() ** 1.6 * 75, -FAR);
      });
      const mesh = new Mesh(mergeGeometries(dots), flat("#fff8e0", { transparent: true, depthWrite: false }));
      mesh.renderOrder = -9;
      return mesh;
    });

    this.disc = new Mesh(new SphereGeometry(3, 32, 24), flat("#fff2b0", { transparent: true, depthWrite: false }));
    this.moon = new Mesh(
      new SphereGeometry(2.4, 32, 24),
      new ShaderMaterial({
        uniforms: { towards: { value: new Vector3(0, 0, 1) }, opacity: { value: 1 } },
        vertexShader: "varying vec3 n; void main() { n = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `
          uniform vec3 towards;
          uniform float opacity;
          varying vec3 n;
          void main() {
            float lit = smoothstep(-0.06, 0.1, dot(normalize(n), towards));
            float spots = smoothstep(0.93, 0.95, dot(normalize(n), normalize(vec3(-0.3, 0.35, 0.9))))
              + smoothstep(0.965, 0.98, dot(normalize(n), normalize(vec3(0.4, -0.1, 0.9))));
            vec3 c = mix(vec3(1.0, 0.95, 0.78), vec3(0.86, 0.79, 0.62), min(spots, 1.0));
            gl_FragColor = vec4(mix(vec3(0.05, 0.065, 0.17), c, lit), opacity);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.disc.renderOrder = this.moon.renderOrder = -8;
    this.scene.add(this.dome, ...this.stars, this.disc, this.moon);

    // One bolt, seen for an instant.
    const points = [[0, 0], [-0.7, -2.6], [0.25, -2.9], [-0.9, -6.2], [0.1, -6.4], [-0.6, -10]];
    const position = [];
    for (let i = 0; i + 1 < points.length; i++) {
      const [[x, y], [u, v]] = [points[i], points[i + 1]];
      const w = 0.24 * (1 - i / 7);
      position.push(x - w, y, 0, u - w, v, 0, x + w, y, 0, x + w, y, 0, u - w, v, 0, u + w, v, 0);
    }
    this.bolt = new Mesh(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(position, 3)), flat("#fff6c9"));
    this.bolt.visible = false;
    this.scene.add(this.bolt);
  }

  buildLand() {
    const random = seeded(5);
    this.grass = GRASS.map((c) => lambert(c.clone()));
    this.leaves = lambert("#46a05f");
    this.roofs = ["#f0674a", "#d9527a", "#e09a4a"].map(lambert);
    this.whitens = [...this.grass, this.leaves, ...this.roofs].map((m) => [m, m.color.clone()]);
    this.glass = flat("#ffd27a", { fog: true });
    const mesh = (geometries, material) => this.scene.add(new Mesh(mergeGeometries(geometries), material));

    // A meadow all around the house, then rounder and rounder hills.
    mesh([new CircleGeometry(140, 48).rotateX(-Math.PI / 2).translate(0, GROUND, 0)], this.grass[0]);
    const hills = (count, z, width, height, material) =>
      mesh(Array.from({ length: count }, (_, i) => {
        const w = width * (0.8 + random() * 0.5);
        return new SphereGeometry(1, 32, 16).scale(w, height * (0.75 + random() * 0.5), w * 0.5)
          .translate(((i + 0.5) / count - 0.5) * 170 + (random() - 0.5) * 8, GROUND, z);
      }), material);
    hills(9, -62, 17, 2.7, this.grass[1]);
    hills(7, -92, 26, 5.5, this.grass[2]);

    // Something to see from every window: a house, some trees, a house…
    const walls = [];
    const panes = [];
    const roofs = this.roofs.map(() => []);
    const trees = { round: [], pointed: [] };
    for (let i = -11; i <= 11; i++) {
      const x = i * 4.1 + (random() - 0.5) * 1.4;
      const z = -24 - random() * 8;
      if (i % 2) {
        const place = new Object3D();
        place.position.set(x, GROUND, z - 2);
        place.rotation.y = random() * 0.8 - 0.4;
        place.scale.setScalar(1.75 + random() * 0.4);
        place.updateMatrix();
        const put = (list, geometry) => list.push(geometry.applyMatrix4(place.matrix));
        put(walls, new BoxGeometry(1.2, 0.95, 1).translate(0, 0.47, 0));
        put(walls, new BoxGeometry(0.17, 0.5, 0.17).translate(0.33, 1.45, 0));
        put(roofs[Math.floor(random() * 3)], new ConeGeometry(1.02, 0.75, 4).rotateY(Math.PI / 4).translate(0, 1.3, 0));
        for (const side of [-0.28, 0.28]) put(panes, new PlaneGeometry(0.28, 0.32).translate(side, 0.52, 0.51));
      } else trees[random() < 0.5 ? "round" : "pointed"].push([x, z, 1.7 + random() * 0.6]);
      trees[i % 3 ? "pointed" : "round"].push([x + 1.9, z + 3 + random() * 2, 1.15 + random() * 0.5]);
    }
    mesh(walls, lambert("#fff0d9"));
    mesh(panes, this.glass);
    roofs.forEach((list, i) => list.length && mesh(list, this.roofs[i]));

    // Trees bend in the wind, so they are kept apart from the rest.
    const crowns = {
      round: new SphereGeometry(0.62, 20, 14).translate(0, 1.1, 0),
      pointed: mergeGeometries([[0.85, 0.62], [1.3, 0.48], [1.7, 0.33]].map(([y, r]) => new ConeGeometry(r, 0.75, 16).translate(0, y, 0))),
    };
    const trunk = new CylinderGeometry(0.09, 0.12, 0.8, 8).translate(0, 0.35, 0);
    const bark = lambert("#8a5a3c");
    this.trees = Object.entries(trees).map(([kind, places]) => {
      const parts = [new InstancedMesh(trunk, bark, places.length), new InstancedMesh(crowns[kind], this.leaves, places.length)];
      for (const part of parts) part.frustumCulled = false;
      this.scene.add(...parts);
      return { places, parts };
    });
    this.pose = new Object3D();
  }

  buildClouds() {
    const random = seeded(12);
    this.cloudColor = lambert("#ffffff");
    this.cloudColor.fog = false;
    const count = 44;
    this.clouds = Array.from({ length: count }, (_, i) => ({
      // A cloud shows once the cover is above its rank.
      rank: ((i * 7) % count) / count,
      x: (random() * 2 - 1) * 60,
      y: i % 3 ? 4.5 + random() * 8 : 13 + random() * 22,
      z: -70 - (i % 5) * 3,
      speed: 0.7 + random() * 0.6,
      size: 0.95 + random() * 0.65,
    }));
    this.puffs = Array.from({ length: 5 }, (_, j) => {
      const middle = 1 - Math.abs(j - 2) / 2.6;
      return { x: (j - 2) * 1.15, y: middle * 0.35 + random() * 0.2, z: random() * 0.6, tall: 0.65 + middle * 0.55 };
    });
    this.cloudMesh = new InstancedMesh(new SphereGeometry(1, 18, 12), this.cloudColor, count * this.puffs.length);
    this.cloudMesh.frustumCulled = false;
    this.scene.add(this.cloudMesh);
  }

  // What the server knows. Without a sun or a weather entity: a fine day.
  set({ elevation, azimuth, weather, night } = {}) {
    this.want = { ...CALM, ...WEATHER[weather] };
    this.wantSun = { elevation: elevation ?? (night ? -30 : 35), azimuth: azimuth ?? 180 };
    if (this.known) return;
    // Nobody should see the day break when a page opens.
    this.known = true;
    this.now = { ...this.want };
    this.sun = { ...this.wantSun };
  }

  // 0 at night, 1 in full day.
  get day() {
    return smooth(-8, 6, this.sun.elevation);
  }

  // 1 while the sun is close to the horizon, less when clouds hide it.
  get dusk() {
    return Math.exp(-(((this.sun.elevation + 0.5) / 5.5) ** 2)) * (1 - this.now.grey * 0.85);
  }

  update(dt) {
    this.time += dt;
    const { now, want, sun, wantSun } = this;
    for (const key in want) now[key] = damp(now[key], want[key], 0.7, dt);
    sun.elevation = damp(sun.elevation, wantSun.elevation, 0.7, dt);
    // The short way round, through north.
    const turn = ((wantSun.azimuth - sun.azimuth + 540) % 360) - 180;
    sun.azimuth += turn * (1 - Math.exp(-0.7 * dt));
    this.thunder(dt);
  }

  // A soft light, once in a while: never a strobe.
  thunder(dt) {
    this.flash = damp(this.flash, 0, 5, dt);
    if (this.now.storm < 0.5 || still()) {
      this.flash = 0;
      return;
    }
    this.nextFlash -= dt;
    if (this.nextFlash > 0) return;
    this.nextFlash = 7 + Math.random() * 11;
    this.flash = 1;
    const { min, max } = this.view;
    this.bolt.position.copy(this.beyond(min.x + (max.x - min.x) * (0.2 + 0.6 * Math.random()), max.y, 110));
    this.bolt.scale.y = 1.2;
    this.bolt.scale.x = Math.random() < 0.5 ? -1 : 1;
  }

  // The space taken by the house: no rain in there.
  house({ min, max }) {
    for (const { material } of [this.rain, this.snow, this.hail]) {
      material.uniforms.houseMin.value.copy(min);
      // An open roof is still a roof.
      material.uniforms.houseMax.value.copy(max).setY(Infinity);
    }
    this.back = min.z;
  }

  // Same eye as the room. `view` is the part of the picture where the sky is seen.
  frame(camera, view) {
    this.camera.copy(camera, false);
    this.camera.far = FAR * 1.5;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
    const up = Math.tan((camera.fov * Math.PI) / 360);
    for (const { material } of [this.rain, this.snow, this.hail]) {
      const u = material.uniforms;
      u.eye.value.copy(this.camera.matrixWorld);
      // A little more than the picture, which is shifted by the text field.
      u.reach.value.set(up * camera.aspect * 1.15, up * 1.35);
      u.near.value = Math.max(0.5, (camera.position.z - (this.back ?? -2)) * 0.85);
    }
    const ahead = new Vector3();
    camera.getWorldDirection(ahead).setY(0).normalize().multiplyScalar(FAR).add(camera.position);
    this.horizon = ahead.project(this.camera).y;
    this.view = view ?? { min: new Vector2(-1, this.horizon), max: new Vector2(1, 1) };
    // On the screen, a circle is a circle whatever the size of the window.
    this.dome.material.uniforms.scale.value.set(camera.aspect, 1);
  }

  // A point far away, seen at this place of the picture.
  beyond(x, y, distance = FAR) {
    const { position } = this.camera;
    const ray = new Vector3(x, y, 0.5).unproject(this.camera).sub(position).normalize();
    return ray.multiplyScalar(distance).add(position);
  }

  paint(dt) {
    const { now, day, dusk, time, view, horizon } = this;
    const calm = still();
    const mix = (i) =>
      SKY.night[i].clone().lerp(SKY.day[i], day).lerp(SKY.dusk[i], dusk * 0.9)
        .lerp(SKY.grey[i].clone().multiplyScalar(0.07 + 0.93 * day), now.grey);
    const high = mix(0);
    const low = mix(1);
    const bright = this.flash * 0.3;
    for (const c of [high, low]) c.lerp(WHITE, bright);
    const veil = low.clone().lerp(high, 0.35);
    high.lerp(veil, now.fog);
    low.lerp(veil, now.fog);

    // East on the left, west on the right, as when one looks to the south. The course of
    // the sun is brought inside the window, or nobody would ever see it.
    const azimuth = (this.sun.azimuth * Math.PI) / 180;
    const middle = (view.min.x + view.max.x) / 2;
    const half = (view.max.x - view.min.x) / 2;
    const low0 = Math.max(horizon, view.min.y);
    const height = Math.max(0.05, view.max.y - low0);
    const sunAt = new Vector2(
      middle - Math.sin(azimuth) * 0.66 * half,
      low0 + height * (0.2 + 0.62 * clamp(this.sun.elevation / 60) ** 0.75 + Math.min(0, this.sun.elevation) * 0.06),
    );
    const place = (mesh, x, y) => mesh.position.copy(this.beyond(x, y));
    const clear = 1 - smooth(0.2, 0.7, now.grey);
    place(this.disc, sunAt.x, sunAt.y);
    this.disc.material.color.set("#fff3b8").lerp(tint("#ff8a4c"), dusk);
    this.disc.material.opacity = clear;
    this.disc.visible = this.sun.elevation > -5 && clear > 0.01;
    const dark = 1 - smooth(-9, -1, this.sun.elevation);
    place(this.moon, middle + Math.sin(azimuth) * 0.5 * half, low0 + height * (0.58 + 0.16 * Math.max(0, Math.cos(azimuth))));
    this.moon.material.uniforms.opacity.value = dark * clear;
    this.moon.visible = dark * clear > 0.01;
    const phase = (((Date.now() - NEW_MOON) / LUNAR_MONTH) % 1) * 2 * Math.PI;
    this.moon.material.uniforms.towards.value.set(Math.sin(phase), 0, -Math.cos(phase));
    this.stars.forEach((mesh, i) => {
      mesh.visible = dark > 0.01;
      mesh.material.opacity = dark * (1 - now.grey) ** 2 * (0.75 + (calm ? 0 : 0.25 * Math.sin(time * 1.3 + i * 2.1)));
    });

    const sky = this.dome.material.uniforms;
    sky.high.value.copy(high);
    sky.low.value.copy(low);
    sky.horizon.value = horizon;
    sky.top.value = view.max.y + height * 0.15;
    sky.sun.value.copy(sunAt);
    sky.glow.value.set("#fff0b0").lerp(tint("#ff7a3c"), dusk).multiplyScalar(clear * smooth(-9, 0, this.sun.elevation));

    this.scene.fog.color.copy(veil);
    const falling = Math.max(now.rain, now.snow, now.hail);
    this.scene.fog.near = Math.min(90 - 78 * now.fog, 90 - 72 * falling);
    this.scene.fog.far = Math.min(320 - 280 * now.fog, 320 - 190 * falling);

    this.beam.position.set(-Math.sin(azimuth) * 6, 6, 7);
    this.beam.color.set("#fff6e0").lerp(tint("#ff9a5c"), dusk).lerp(tint("#8ea2ff"), 1 - day);
    this.beam.intensity = (0.35 + 1.75 * day) * (1 - now.grey * 0.65) + this.flash * 0.5;
    this.sky.color.set("#ffffff").lerp(tint("#6276cf"), 1 - day);
    this.sky.intensity = 0.55 + 1.35 * day + this.flash * 0.4;

    const white = smooth(0.15, 0.9, now.snow);
    for (const [m, color] of this.whitens) m.color.copy(color).lerp(WHITE, white * 0.92);
    const lamps = 1 - smooth(-2, 6, this.sun.elevation - now.grey * 5);
    this.glass.color.set("#8fb9cc").multiplyScalar(0.3 + 0.7 * day).lerp(tint("#ffd27a"), lamps);

    const gust = calm ? 0 : now.wind;
    const { pose } = this;
    pose.rotation.set(0, 0, 0);
    for (const { places, parts } of this.trees) {
      places.forEach(([x, z, size], i) => {
        pose.position.set(x, GROUND, z);
        pose.rotation.z = -gust * (0.09 + 0.1 * Math.sin(time * (1.6 + gust * 1.8) + i * 1.7));
        pose.scale.setScalar(size);
        pose.updateMatrix();
        for (const part of parts) part.setMatrixAt(i, pose.matrix);
      });
      for (const part of parts) part.instanceMatrix.needsUpdate = true;
    }
    pose.rotation.z = 0;
    this.cloudColor.color.set("#ffffff").lerp(tint("#aab4c0"), now.grey * 0.85).lerp(tint("#ffc2a0"), dusk * 0.7);
    this.cloudColor.emissive.set("#ffffff").multiplyScalar(0.12 * day * (1 - now.grey) + this.flash * 0.15);
    this.clouds.forEach((cloud, i) => {
      if (!calm) cloud.x += dt * cloud.speed * (0.18 + now.wind * 2.6);
      if (cloud.x > 60) cloud.x -= 120;
      const shown = Math.max(0.0001, smooth(cloud.rank, cloud.rank + 0.09, now.clouds) * cloud.size * (1 + now.grey * 0.45));
      this.puffs.forEach((puff, j) => {
        pose.position.set(cloud.x + puff.x * shown, cloud.y + puff.y * shown, cloud.z + puff.z * shown);
        pose.scale.set(1.15 * shown, puff.tall * shown, 0.9 * shown);
        pose.updateMatrix();
        this.cloudMesh.setMatrixAt(i * this.puffs.length + j, pose.matrix);
      });
    });
    this.cloudMesh.instanceMatrix.needsUpdate = true;

    const falls = [[this.rain, now.rain, 8, 0.3], [this.snow, now.snow, 0.55, 0.5], [this.hail, now.hail, 7, 0.2]];
    for (const [mesh, amount, speed, lean] of falls) {
      const u = mesh.material.uniforms;
      mesh.visible = amount > 0.01;
      u.amount.value = amount;
      u.fall.value += dt * (calm ? speed * 0.4 : speed);
      u.time.value = time;
      u.slant.value = lean * now.wind;
      u.color.value.set(mesh === this.rain ? "#dcefff" : "#ffffff").multiplyScalar(0.45 + 0.55 * day);
    }
    this.bolt.visible = this.flash > 0.35;
  }

  draw(renderer, dt) {
    this.paint(dt);
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
}
