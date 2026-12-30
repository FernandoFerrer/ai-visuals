import { HOLOGRAM_LABELS, signUV } from "./neo-tokyo-signs.js";

const TAU = Math.PI * 2;
const EMITTER = [0.072, 0.102, 0.128];
const PROJECTIONS = [
  { name: "citrus", tint: [1, 0.88, 0.22], phase: 0.17 },
  { name: "koi", tint: [0.18, 0.92, 1], phase: 0.51 },
  { name: "sakura", tint: [1, 0.31, 0.75], phase: 0.83 },
];

function stroke(mesh, point, steps, width, tint, phase) {
  for (let i = 0; i < steps; i++) {
    mesh.beam(point(i / steps), point((i + 1) / steps), width, tint, 12, phase);
  }
}

function body(mesh, surface, tint, phase) {
  const rings = 10,
    slices = 16;
  for (let row = 0; row < rings; row++) {
    const u = row / rings,
      next = (row + 1) / rings;
    for (let col = 0; col < slices; col++) {
      const v = col / slices,
        end = (col + 1) / slices;
      mesh.quad(
        [surface(u, v), surface(u, end), surface(next, end), surface(next, v)],
        [v, u, end, next],
        tint,
        11,
        phase,
      );
    }
  }
  for (const u of [0.15, 0.29, 0.43, 0.57, 0.71, 0.85])
    stroke(mesh, (v) => surface(u, v), 16, 0.008, tint, phase);
  for (const v of [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875])
    stroke(mesh, (u) => surface(u, v), 12, 0.007, tint, phase);
}

function citrus(mesh, point, tint, phase) {
  body(
    mesh,
    (u, v) => {
      const radius = Math.sin(Math.PI * u) ** 0.68;
      const x = (u - 0.5) * 2.3;
      return point([
        x,
        Math.cos(v * TAU) * radius * 0.53 + x * 0.14,
        Math.sin(v * TAU) * radius * 0.47,
      ]);
    },
    tint,
    phase,
  );
  const leaf = [
    [0.82, 0.31, 0.05],
    [1.04, 0.63, 0.03],
    [1.4, 0.64, 0.05],
    [1.14, 0.42, -0.07],
  ];
  mesh.quad(leaf.map(point), undefined, [0.55, 1, 0.35], 11, phase);
  for (let i = 0; i < leaf.length; i++) {
    mesh.beam(
      point(leaf[i]),
      point(leaf[(i + 1) % leaf.length]),
      0.012,
      [0.55, 1, 0.35],
      12,
      phase,
    );
  }
}

function koi(mesh, point, tint, phase) {
  body(
    mesh,
    (u, v) => {
      const radius = Math.sin(Math.PI * u) ** 0.58 * (1.29 - 0.67 * u);
      return point([
        (u - 0.5) * 1.98,
        Math.cos(v * TAU) * radius * 0.42 + Math.sin(u * Math.PI) * 0.052,
        Math.sin(v * TAU) * radius * 0.27,
      ]);
    },
    tint,
    phase,
  );
  for (const edge of [-1, 1]) {
    const tail = [
      [0.88, 0, 0],
      [1.32, 0.44 * edge, -0.08],
      [1.51, 0.38 * edge, -0.06],
      [1.28, 0, 0.043],
    ];
    const fin = [
      [-0.18, 0.09, 0.16 * edge],
      [0.35, 0.05, 0.54 * edge],
      [0.2, -0.26, 0.62 * edge],
      [-0.36, -0.13, 0.14 * edge],
    ];
    for (const part of [tail, fin]) {
      mesh.quad(part.map(point), undefined, tint, 11, phase);
      for (let i = 0; i < part.length; i++)
        mesh.beam(
          point(part[i]),
          point(part[(i + 1) % part.length]),
          0.012,
          tint,
          12,
          phase,
        );
    }
    stroke(
      mesh,
      (u) =>
        point([
          -0.66 + Math.cos(u * TAU) * 0.05,
          0.13 + Math.sin(u * TAU) * 0.05,
          0.22 * edge,
        ]),
      12,
      0.012,
      [0.64, 1, 0.99],
      phase,
    );
  }
}

function sakura(mesh, point, tint, phase) {
  for (let petal = 0; petal < 5; petal++) {
    const angle = (TAU * petal) / 5 + Math.PI / 2;
    const petalPoint = (radius, side, depth) =>
      point([
        Math.cos(angle) * radius - Math.sin(angle) * side,
        Math.sin(angle) * radius + Math.cos(angle) * side,
        depth,
      ]);
    const outline = [
      [0.09, 0, 0],
      [0.45, -0.29, 0.1],
      [0.84, -0.32, 0.06],
      [1.04, -0.15, 0],
      [0.93, 0, 0.03],
      [1.04, 0.15, 0],
      [0.84, 0.32, 0.06],
      [0.45, 0.29, 0.1],
    ].map(([radius, side, depth]) => petalPoint(radius, side, depth));
    const ridge = petalPoint(0.63, 0, 0.23);
    for (let i = 0; i < outline.length; i++) {
      const next = outline[(i + 1) % outline.length];
      mesh.quad([ridge, outline[i], next, next], undefined, tint, 11, phase);
      mesh.beam(outline[i], next, 0.012, tint, 12, phase);
    }
    mesh.beam(outline[0], ridge, 0.011, [0.99, 0.67, 0.91], 12, phase);
  }
  stroke(
    mesh,
    (u) => point([0.24 * Math.cos(u * TAU), 0.24 * Math.sin(u * TAU), 0.19]),
    20,
    0.018,
    [1, 0.75, 0.93],
    phase,
  );
}

const SHAPES = { citrus, koi, sakura };

// One projection every few storefronts, with the first visible from the entrance.
export function projectionAt(index) {
  if (index < 1 || (index - 1) % 3 !== 0) return null;
  const number = (index - 1) / 3;
  return {
    ...PROJECTIONS[number % PROJECTIONS.length],
    center: [number % 2 ? -0.37 : 0.38, 4.3 + 0.16 * (number % 3), 4.4],
    side: number % 2 ? -1 : 1,
  };
}

export function addHologram(solid, effects, projection, walls) {
  const { name, tint, phase, center, side } = projection;
  const [x, y, z] = center;
  const point = ([dx, dy, dz]) => [x + dx, y + dy, z + dz];
  SHAPES[name](effects, point, tint, phase);

  // The scanning track is tilted in depth, so it remains visible from below.
  const orbit = (u) =>
    point([
      1.37 * Math.cos(u * TAU),
      -0.12 + 0.25 * Math.sin(u * TAU) + 0.29 * Math.cos(u * TAU),
      0.62 * Math.sin(u * TAU),
    ]);
  for (const [from, to] of [
    [0.06, 0.4],
    [0.46, 0.62],
    [0.7, 0.98],
  ])
    stroke(
      effects,
      (u) => orbit(from + (to - from) * u),
      17,
      0.013,
      tint,
      phase,
    );

  const labelTop = name === "sakura" ? -1.02 : -0.57;
  const labelBottom = labelTop - 0.51;
  effects.quad(
    [
      point([-0.85, labelBottom, -0.28]),
      point([0.85, labelBottom, -0.28]),
      point([0.85, labelTop, -0.28]),
      point([-0.85, labelTop, -0.28]),
    ],
    signUV(HOLOGRAM_LABELS[name].cell),
    tint,
    13,
    phase,
  );

  const wallX = walls[side < 0 ? 0 : 1];
  const emitter = [wallX - side * 0.43, y - 0.69, z - 0.26];
  solid.beam([wallX, emitter[1], emitter[2]], emitter, 0.04, EMITTER);
  solid.box(...emitter, 0.19, 0.18, 0.26, EMITTER);
  solid.box(
    emitter[0] - side * 0.1,
    emitter[1] + 0.02,
    emitter[2],
    0.035,
    0.066,
    0.16,
    tint,
    4,
    phase,
  );
  effects.quad(
    [
      [emitter[0], emitter[1] - 0.035, emitter[2]],
      [emitter[0], emitter[1] + 0.035, emitter[2]],
      point([0.43, 0.34, 0]),
      point([0.43, -0.48, 0]),
    ],
    [0, 0, 1, 1],
    tint,
    14,
    phase,
  );
}
