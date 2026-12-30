// Ready-made animations. A pose is a set of offsets added to the rest position
// of the named parts, so every mascot can play it and a missing part is ignored.
// r = rotation (radians), p = position (fraction of its height), s = scale.

const wave = (t, speed, phase = 0) => Math.sin(t * speed + phase);

export const POSES = {
  idle: (t) => ({
    body: { p: [0, wave(t, 2) * 0.006, 0], r: [0, wave(t, 0.7) * 0.07, wave(t, 1) * 0.015], s: [1 - wave(t, 2) * 0.01, 1 + wave(t, 2) * 0.014, 1 - wave(t, 2) * 0.01] },
    arm_l: { r: [0, 0, 0.08 + wave(t, 2) * 0.05] },
    arm_r: { r: [0, 0, -0.08 - wave(t, 2) * 0.05] },
  }),
  listen: (t) => ({
    body: { r: [0.1, 0, 0.13 + wave(t, 3) * 0.02], p: [0, 0, 0.03] },
    arm_l: { r: [-0.3, 0, 2.1] },
    eye_l: { s: [1.15, 1.18, 1] },
    eye_r: { s: [1.15, 1.18, 1] },
  }),
  think: (t) => ({
    body: { r: [-0.13, 0.12 + wave(t, 1.4) * 0.05, -0.06] },
    eye_l: { p: [0, 0.02, 0] },
    eye_r: { p: [0, 0.02, 0] },
    arm_r: { r: [-1.9, 0, 0.75] },
    mouth: { s: [0.7, 0.7, 1] },
  }),
  reach: (t) => ({
    body: { r: [-0.1, 0.1, 0], s: [0.96, 1.07 + wave(t, 9) * 0.01, 0.96] },
    leg_l: { r: [0.25, 0, 0] },
    leg_r: { r: [0.25, 0, 0] },
  }),
  pull: () => ({
    body: { r: [0.06, 0, 0], s: [1.09, 0.84, 1.09] },
    eye_l: { s: [1.1, 0.35, 1] },
    eye_r: { s: [1.1, 0.35, 1] },
  }),
  // Follows the angle of the crank, not the time.
  crank: (a) => ({
    body: { r: [0.05 - Math.cos(a) * 0.07, 0, Math.sin(a) * 0.11], p: [0, Math.cos(a) * 0.012, 0], s: [1.02 - Math.cos(a) * 0.035, 0.98 + Math.cos(a) * 0.06, 1.02 - Math.cos(a) * 0.035] },
    eye_l: { s: [1.05, 0.75 + Math.cos(a) * 0.2, 1] },
    eye_r: { s: [1.05, 0.75 + Math.cos(a) * 0.2, 1] },
    leg_l: { r: [0.15, 0, 0] },
    leg_r: { r: [-0.15, 0, 0] },
  }),
  paint: (t) => ({
    body: { r: [-0.14, 0.08 + wave(t, 11) * 0.09, wave(t, 11) * 0.06], s: [0.97, 1.05, 0.97] },
    leg_l: { r: [0.2, 0, 0] },
    leg_r: { r: [0.2, 0, 0] },
    mouth: { s: [0.8, 0.8, 1] },
  }),
  carry: (t) => ({
    body: { r: [0.08, 0, wave(t, 6) * 0.04], s: [1.03, 0.97, 1.03] },
    leg_l: { r: [0.15, 0, 0] },
    leg_r: { r: [-0.15, 0, 0] },
  }),
  blow: (t) => ({
    body: { r: [0.12 + wave(t, 5) * 0.05, 0, 0], p: [0, 0, 0.05], s: [1.05, 0.97, 1.07] },
    eye_l: { s: [1.1, 0.4, 1] },
    eye_r: { s: [1.1, 0.4, 1] },
    arm_l: { r: [-0.7, 0, 0.5] },
    arm_r: { r: [-0.7, 0, -0.5] },
    mouth: { s: [0.7, 1.1, 1.5] },
  }),
  point: (t) => ({
    body: { r: [0.03, wave(t, 3) * 0.04, -0.06] },
    eye_l: { s: [1.05, 0.8, 1] },
    eye_r: { s: [1.05, 0.8, 1] },
  }),
  cast: (t) => ({
    root: { p: [0, Math.abs(wave(t, 4.5)) * 0.05, 0] },
    body: { r: [-0.08, wave(t, 9) * 0.06, wave(t, 4.5) * 0.08], s: [0.98, 1.04, 0.98] },
    arm_r: { r: [0, 0, -1.2 - wave(t, 9) * 0.2] },
  }),
  // In front of the fire.
  warm: (t) => ({
    body: { r: [0.06, wave(t, 0.9) * 0.08, wave(t, 1.6) * 0.03], s: [1.02, 0.99 + wave(t, 2) * 0.01, 1.02] },
    arm_l: { r: [-1.25 + wave(t, 7) * 0.06, 0, 0.12] },
    arm_r: { r: [-1.25 - wave(t, 7) * 0.06, 0, -0.12] },
    eye_l: { s: [1.1, 0.4, 1] },
    eye_r: { s: [1.1, 0.4, 1] },
  }),
  happy: (t) => {
    const hop = Math.abs(wave(t, 7));
    return {
      root: { p: [0, hop * 0.16, 0] },
      body: { r: [0, wave(t, 7) * 0.12, 0], s: [1.03 - hop * 0.05, 0.95 + hop * 0.1, 1.03 - hop * 0.05] },
      arm_l: { r: [0, 0, 2.3 + wave(t, 14) * 0.25] },
      arm_r: { r: [0, 0, -2.3 - wave(t, 14) * 0.25] },
      leg_l: { r: [-hop * 0.5, 0, 0] },
      leg_r: { r: [hop * 0.5, 0, 0] },
    };
  },
  talk: (t) => ({
    body: { r: [0.03 + wave(t, 5) * 0.03, wave(t, 1.6) * 0.1, wave(t, 2.5) * 0.03] },
    arm_l: { r: [-0.4, 0, 0.45 + wave(t, 4) * 0.25] },
    arm_r: { r: [-0.4, 0, -0.45 + wave(t, 4, 1) * 0.25] },
  }),
  doubt: (t) => ({
    body: { r: [0.1, 0.1, -0.1 + wave(t, 1.5) * 0.03], p: [0, -0.01, 0] },
    eye_l: { s: [1.05, 0.75, 1] },
    eye_r: { s: [1.05, 0.75, 1] },
    arm_l: { r: [0, 0, 0.7] },
    mouth: { s: [0.75, -0.75, 1] },
  }),
  look: (t) => ({
    body: { r: [0.02, wave(t, 1.5) * 0.65, 0] },
    eye_l: { p: [wave(t, 1.5) * 0.012, 0, 0] },
    eye_r: { p: [wave(t, 1.5) * 0.012, 0, 0] },
  }),
  gaze: (t) => ({
    body: { r: [-0.16, 0, wave(t, 1.1) * 0.05], s: [0.99, 1.02, 0.99] },
    arm_l: { r: [0, 0, 0.1] },
    arm_r: { r: [0, 0, -0.1] },
  }),
  hello: (t) => ({
    body: { r: [0.04, 0, -0.08] },
    arm_l: { r: [0, 0, 2.35 + wave(t, 10) * 0.35] },
    arm_r: { r: [0, 0, -0.1] },
  }),
  dance: (t) => ({
    root: { p: [0, Math.abs(wave(t, 6)) * 0.07, 0] },
    body: { r: [0, wave(t, 3) * 0.4, wave(t, 6) * 0.17], s: [1, 1 + wave(t, 12) * 0.035, 1] },
    arm_l: { r: [0, 0, 1.3 + wave(t, 6) * 0.8] },
    arm_r: { r: [0, 0, -1.3 + wave(t, 6) * 0.8] },
    leg_l: { r: [Math.max(0, wave(t, 6)) * -0.7, 0, 0] },
    leg_r: { r: [Math.max(0, -wave(t, 6)) * -0.7, 0, 0] },
  }),
  stretch: (t) => ({
    body: { r: [-0.14, 0, wave(t, 2) * 0.04], s: [0.95, 1.1, 0.95] },
    arm_l: { r: [0, 0, 2.6] },
    arm_r: { r: [0, 0, -2.6] },
    eye_l: { s: [1.1, 0.12, 1] },
    eye_r: { s: [1.1, 0.12, 1] },
  }),
  sit: (t) => ({
    root: { p: [0, -0.09, 0] },
    body: { r: [-0.05, wave(t, 0.8) * 0.15, wave(t, 1.3) * 0.02], s: [1.01, 0.985 + wave(t, 2) * 0.01, 1.01] },
    leg_l: { r: [-1.35 + wave(t, 3) * 0.2, 0, 0], p: [0, 0, 0.12] },
    leg_r: { r: [-1.35 - wave(t, 3) * 0.2, 0, 0], p: [0, 0, 0.12] },
  }),
  sleep: (t) => ({
    root: { p: [0, -0.09, 0] },
    body: { r: [0.13 + wave(t, 1.1) * 0.02, 0, 0.12], s: [1.04 + wave(t, 1.1) * 0.012, 0.93 + wave(t, 1.1) * 0.025, 1.04] },
    leg_l: { r: [-1.35, 0, 0], p: [0, 0, 0.12] },
    leg_r: { r: [-1.35, 0, 0], p: [0, 0, 0.12] },
    eye_l: { s: [1.15, 0.1, 1] },
    eye_r: { s: [1.15, 0.1, 1] },
    mouth: { s: [0.6, 0.6, 1] },
  }),
  walk: (t) => ({
    root: { p: [0, Math.abs(wave(t, 11)) * 0.045, 0] },
    body: { r: [0.1, 0, wave(t, 11) * 0.07] },
    leg_l: { r: [wave(t, 11) * 0.75, 0, 0], p: [0, Math.max(0, wave(t, 11, 1.5)) * 0.04, 0] },
    leg_r: { r: [-wave(t, 11) * 0.75, 0, 0], p: [0, Math.max(0, -wave(t, 11, 1.5)) * 0.04, 0] },
    arm_l: { r: [-wave(t, 11) * 0.7, 0, 0.15] },
    arm_r: { r: [wave(t, 11) * 0.7, 0, -0.15] },
  }),
};

export const MOOD_POSE = {
  idle: "idle",
  listen: "listen",
  think: "think",
  act: "idle",
  talk: "talk",
  doubt: "doubt",
  sleep: "sleep",
};

// Parts the poses may move. "root" is the whole mascot.
export const PARTS = ["body", "eye_l", "eye_r", "mouth", "arm_l", "arm_r", "leg_l", "leg_r"];
