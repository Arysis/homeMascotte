// The debug mode: play by hand everything the mascot can do, on this screen only.
// Nothing is sent to the devices of the house: the decor and the scenes are made up here.
const SKIES = {
  morning: { elevation: 6, azimuth: 105 },
  noon: { elevation: 52, azimuth: 180 },
  evening: { elevation: 3, azimuth: 255 },
  night: { elevation: -30, azimuth: 330 },
};
const COLORS = { red: [255, 40, 30], blue: [40, 90, 255], green: [40, 220, 90], pink: [255, 70, 190], white: [255, 214, 170] };
const POSES = ["dance", "hello", "look", "stretch", "sit", "gaze", "warm"];
const MOODS = ["listen", "think", "talk", "doubt", "sleep", "idle"];

let count = 0;

export class Debug {
  // `real`: the decor of the room when it starts, completed with one of each device.
  constructor(stage, real) {
    this.stage = stage;
    this.decor = {
      ...real,
      lamp: real.lamp ?? { level: 100, color: null },
      cover: real.cover ? { ...real.cover, moving: 0 } : { position: 100, moving: 0 },
      stove: real.stove ?? { fire: 0 },
      music: real.music ?? { playing: false },
      tv: real.tv ?? { on: false },
    };
    this.outside = { ...stage.outside };
    this.here = true;
    this.broken = false;
    this.scene = this.quiet();
    this.timers = new Set();
  }

  quiet() {
    return { mood: "idle", text: null, gesture: null };
  }

  stop() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.playing = false;
  }

  after(ms, what) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      what();
      this.stage.refresh();
    }, ms);
    this.timers.add(timer);
  }

  show(scene) {
    this.scene = { ...this.quiet(), ...scene };
    this.stage.refresh();
  }

  // One gesture, with the same steps as those the server sends.
  act(type, on, change, more = {}) {
    if (!this.playing) this.stop();
    this.here = true;
    const gesture = { id: `debug-${++count}`, type, step: "grab", on, ...more };
    const step = (step, mood = "act") => (this.scene = { ...this.quiet(), mood, gesture: { ...gesture, step } });
    step("grab");
    this.stage.refresh();
    if (this.broken) {
      this.after(900, () => step("fail", "doubt"));
      this.after(6000, () => (this.scene = this.quiet()));
      return;
    }
    this.after(700, () => {
      this.decor = { ...this.decor, ...change };
      step(type === "cord" ? "pull" : type === "crank" ? "turn" : "done");
    });
    if (type === "crank") this.after(1900, () => step("done"));
    this.after(more.night ? 4500 : 6000, () => (this.scene = more.night ? { ...this.quiet(), mood: "sleep" } : this.quiet()));
  }

  lamp(on) {
    this.act("cord", on, { light: on, lamp: { level: on ? 100 : 0, color: null } });
  }

  paint(color) {
    this.act("paint", true, { light: true, lamp: { level: this.decor.light ? this.decor.lamp.level : 100, color } }, { color });
  }

  dim(level) {
    const on = !this.decor.light || level > this.decor.lamp.level;
    this.act("dim", on, { light: true, lamp: { ...this.decor.lamp, level } });
  }

  shutter(position) {
    this.act("crank", position > this.decor.cover.position || position === 100, { cover: { position, moving: 0 } });
  }

  scenery(night) {
    if (night)
      this.act("scene", false, { light: false, lamp: { level: 0, color: null }, cover: { position: 0, moving: 0 }, stove: { fire: 25 }, music: { playing: false }, tv: { on: false } }, { night: true });
    else this.act("scene", true, { light: true, lamp: { level: 45, color: [255, 120, 60] }, music: { playing: true } }, { night: false });
  }

  mood(mood) {
    this.stop();
    this.here = true;
    this.show({ mood, text: mood === "talk" ? this.stage.t.sample : null });
  }

  pose(pose) {
    this.stop();
    this.here = true;
    this.show({});
    this.stage.player?.life.show(pose);
  }

  sky(time) {
    this.outside = { ...this.outside, ...SKIES[time] };
    this.decor = { ...this.decor, night: time === "night" };
    this.stage.refresh();
  }

  weather(weather) {
    this.outside = { ...this.outside, weather };
    this.stage.refresh();
  }

  travel() {
    this.stop();
    this.here = !this.here;
    this.show({});
  }

  // Everything, one after the other.
  all() {
    this.stop();
    this.broken = false;
    this.playing = true;
    const { red } = COLORS;
    const show = [
      () => this.lamp(true),
      () => this.paint(red),
      () => this.dim(20),
      () => this.shutter(0),
      () => this.shutter(100),
      () => this.act("stove", true, { stove: { fire: 100 } }),
      () => this.act("stove", false, { stove: { fire: 25 } }),
      () => this.act("remote", true, { tv: { on: true } }, { act: "power" }),
      () => this.act("music", true, { music: { playing: true } }, { act: "play" }),
      () => this.scenery(false),
      () => this.scenery(true),
    ];
    show.forEach((play, i) => (i ? this.after(i * 6500, play) : play()));
    this.after(show.length * 6500, () => (this.playing = false));
  }

  // Titles and buttons for the panel: [title, [[name, action, pressed]]].
  groups() {
    const { t } = this.stage;
    const d = t.debugging;
    const names = (keys, play) => keys.map((key) => [d[key], () => play(key)]);
    return [
      [null, [[d.all, () => this.all()], [d.broken, () => ((this.broken = !this.broken), this.stage.fillDebug()), this.broken]]],
      [d.lamp, [[d.on, () => this.lamp(true)], [d.off, () => this.lamp(false)], ["20 %", () => this.dim(20)], ["100 %", () => this.dim(100)]]],
      [d.color, names(Object.keys(COLORS), (key) => this.paint(COLORS[key]))],
      [d.shutter, [[d.open, () => this.shutter(100)], ["50 %", () => this.shutter(50)], [d.shut, () => this.shutter(0)]]],
      [d.stove, [[d.warmer, () => this.act("stove", true, { stove: { fire: 100 } })], [d.cooler, () => this.act("stove", false, { stove: { fire: 25 } })], [d.off, () => this.act("stove", false, { stove: { fire: 0 } })]]],
      [d.music, [
        [d.play, () => this.act("music", true, { music: { playing: true } }, { act: "play" })],
        [d.pause, () => this.act("music", false, { music: { playing: false } }, { act: "pause" })],
        [d.next, () => this.act("music", true, { music: { playing: true } }, { act: "next" })],
      ]],
      [d.tv, [[d.on, () => this.act("remote", true, { tv: { on: true } }, { act: "power" })], [d.off, () => this.act("remote", false, { tv: { on: false } }, { act: "power" })]]],
      [d.scenes, [[d.party, () => this.scenery(false)], [d.goodnight, () => this.scenery(true)]]],
      [d.moods, names(MOODS, (mood) => this.mood(mood))],
      [d.life, names(POSES, (pose) => this.pose(pose))],
      [d.moves, [[d.leave, () => this.travel()]]],
      [d.time, names(Object.keys(SKIES), (time) => this.sky(time))],
      [d.weather, [["sunny", "sunny"], ["cloudy", "cloudy"], ["rainy", "rainy"], ["storm", "lightning-rainy"], ["snowy", "snowy"], ["fog", "fog"]].map(([key, value]) => [d[key], () => this.weather(value)])],
      [t.voice, [[d.say, () => this.stage.trySpeech()]]],
    ];
  }
}
