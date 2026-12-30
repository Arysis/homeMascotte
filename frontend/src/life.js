// What the mascot does when nobody asks for anything: it lives in its room.
// Purely visual, so it stays on the screen: the server never hears about it.

// [pose, how long, how often], played on the spot.
const PASTIMES = [
  ["look", 3.5, 3],
  ["hello", 2.4, 2],
  ["stretch", 2, 1],
  ["dance", 4.5, 2],
];

const between = (a, b) => a + Math.random() * (b - a);

function pick(options) {
  let left = Math.random() * options.reduce((sum, o) => sum + o.weight, 0);
  return options.find((o) => (left -= o.weight) <= 0) ?? options[0];
}

export class Life {
  constructor(player) {
    this.player = player;
    this.pose = null;
    this.wait = 3;
  }

  rest() {
    this.pose = null;
    this.facing = 0;
    this.wait = between(2.5, 6);
  }

  // One of its habits, on demand.
  show(pose) {
    const { player } = this;
    const spot = { sit: "spot_sit", gaze: "spot_window" }[pose];
    const at = player.places.find((s) => s.name === spot)?.at ?? (pose === "warm" ? player.furniture.stove.stand : player.home());
    this.rest();
    player.go(at, {
      then: () => {
        this.pose = pose;
        this.facing = pose === "gaze" ? player.towardsWindow(at) : 0;
        this.wait = 8;
      },
    });
  }

  update(dt) {
    const { player } = this;
    this.wait -= dt;
    if (this.wait > 0 || player.walk) return;
    if (this.pose) {
      this.rest();
      return;
    }
    const options = PASTIMES.map(([pose, time, weight]) => ({ pose, time, weight }));
    for (const spot of player.spots()) {
      const kind = spot.name.replace("spot_", "");
      if (kind === "sit") options.push({ spot, pose: "sit", time: between(9, 18), weight: 3 });
      else if (kind === "window") options.push({ spot, pose: "gaze", time: between(5, 9), weight: 3, facing: player.towardsWindow(spot.at) });
      else if (kind !== "sleep") options.push({ spot, pose: null, time: between(2, 5), weight: 3 });
    }
    for (const { at, pose, facing, weight } of player.company()) options.push({ spot: { at }, pose, facing, weight, time: between(6, 12) });
    const next = pick(options);
    const settle = () => {
      this.pose = next.pose ?? "idle";
      this.facing = next.facing ?? 0;
      this.wait = next.time;
    };
    if (next.spot) player.go(next.spot.at, { then: settle });
    else settle();
  }
}
