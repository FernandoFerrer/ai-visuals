import { HOLOGRAM_LABELS, PORTRAIT_CELL, signUV } from "./neo-tokyo-signs.js";

const TAU = Math.PI * 2;
const EMITTER = [0.072, 0.102, 0.128];
const PROJECTIONS = [
  { name: "host", tint: [0.12, 0.94, 1], phase: 0.31, motion: 1 },
  { name: "crane", tint: [1, 0.57, 0.30], phase: 0.66, motion: 3 },
  { name: "jellyfish", tint: [0.58, 0.52, 1], phase: 0.76, motion: 2 },
  { name: "koi", tint: [0.18, 0.92, 1], phase: 0.51, motion: 0 },
  { name: "sakura", tint: [1, 0.31, 0.75], phase: 0.83, motion: 0 },
  { name: "citrus", tint: [1, 0.88, 0.22], phase: 0.17, motion: 0 },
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

// Folded paper and the parasol share faceted panels with luminous creases.
function facet(mesh, point, corners, tint, phase) {
  const vertices = corners.map(point);
  for (let i = 1; i < vertices.length - 1; i++)
    for (const j of [0, i, i + 1]) mesh.vertex(vertices[j], [0, 0], tint, 11, phase);
}

function crane(mesh, point, tint, phase) {
  const breast = [-0.28, 0.02, -0.22], back = [0.26, 0.16, 0.08];
  const keel = [0.02, -0.31, -0.06], tail = [1.32, 0.45, 0.16];
  const neck = [-0.76, 0.61, -0.18], beak = [-1.23, 0.44, -0.25];
  const pearl = [1, 0.88, 0.70], coral = [1, 0.29, 0.26];
  const fold = (corners, ink) => {
    facet(mesh, point, corners, ink, phase);
    for (let i = 0; i < corners.length; i++)
      mesh.beam(point(corners[i]), point(corners[(i + 1) % corners.length]), 0.012, ink, 12, phase);
  };
  fold([back, tail, keel], coral);
  fold([breast, back, keel], pearl);
  fold([breast, neck, [-0.59, 0.48, -0.08], keel], tint);
  fold([neck, beak, [-0.68, 0.39, -0.21]], pearl);
  for (const [tip, crease, shoulder] of [
    [[-0.98, 0.97, 0.66], [-0.24, 0.38, 0.27], [-0.65, 0.23, 0.49]],
    [[1.14, 0.92, -0.73], [0.40, 0.31, -0.36], [0.68, 0.05, -0.58]],
  ]) {
    fold([back, tip, crease], pearl);
    fold([crease, tip, shoulder, breast], tint);
  }
}

function jellyfish(mesh, point, tint, phase) {
  const bell = (u, v) => {
    const a = v * TAU, r = Math.sin(u * Math.PI * 0.53) * 0.72;
    return point([r * Math.cos(a), 0.15 + 0.65 * Math.cos(u * Math.PI * 0.55)
      + 0.064 * u ** 4 * Math.cos(a * 8), r * Math.sin(a) * 0.83]);
  };
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < 24; i++) {
      const a = row / 5, b = (row + 1) / 5, v = i / 24, w = (i + 1) / 24;
      mesh.quad([bell(a, v), bell(a, w), bell(b, w), bell(b, v)], undefined, tint, 11, phase);
    }
  }
  for (const u of [0.45, 0.82, 1]) stroke(mesh, (v) => bell(u, v), 32, 0.012, tint, phase);
  for (let i = 0; i < 8; i++) {
    const a = TAU * i / 8;
    const ink = i % 2 ? tint : [0.37, 0.94, 1];
    stroke(mesh, (u) => bell(u, i / 8), 8, 0.011, ink, phase);
    stroke(mesh, (u) => point([
      Math.cos(a) * (0.53 - 0.24 * u) + 0.13 * u * Math.sin(a + 7 * u),
      0.13 - u * (1.1 + (i % 3) * 0.13),
      Math.sin(a) * 0.44 + 0.10 * Math.cos(7 * u + a) * u,
    ]), 14, i % 2 ? 0.013 : 0.020, ink, phase);
  }
}

function host(mesh, point, tint, phase) {
  const silk = [0.07, 0.54, 0.80], pearl = [0.67, 1, 1], plum = [0.98, 0.37, 0.69];
  const line = (a, b, ink = tint, radius = 0.012) => mesh.beam(point(a), point(b), radius, ink, 12, phase);
  // Elliptical sections give the robe and each sleeve their own silhouette.
  const loft = (rings, ink, rims = [], brocade = false) => {
    const sample = ([y, rx, rz, x = 0, z = 0], t) =>
      [x + rx * Math.cos(t * TAU), y, z + rz * Math.sin(t * TAU)];
    const height = rings.at(-1)[0] - rings[0][0];
    const v = (row) => (rings[row][0] - rings[0][0]) / height;
    for (let j = 1; j < rings.length; j++) {
      for (let i = 0; i < 12; i++) {
        const a = i / 12, b = (i + 1) / 12;
        const corners = [sample(rings[j - 1], a), sample(rings[j - 1], b), sample(rings[j], b), sample(rings[j], a)];
        mesh.quad(corners.map(point), [a, v(j - 1), b, v(j)], ink, brocade ? 23 : 11, phase);
        if (rims.includes(j)) line(corners[2], corners[3], ink, 0.009);
      }
    }
  };
  loft([[-1.02, 0.32, 0.23], [-0.88, 0.33, 0.22], [-0.18, 0.23, 0.16],
    [0.06, 0.19, 0.145], [0.38, 0.31, 0.16], [0.47, 0.115, 0.10]], tint, [1, 5], true);
  for (const side of [-1, 1]) {
    const reach = side < 0 ? 0.49 : 0.38;
    loft([[-0.38, 0.13, 0.15, side * reach], [-0.12, 0.15, 0.16, side * reach],
      [0.23, 0.16, 0.13, side * (reach - 0.03), -0.07], [0.38, 0.11, 0.13, side * 0.23]], silk, [1, 3], true);
    line([side * 0.25, 0.34, -0.14], [side * reach, -0.37, -0.13], pearl);
    line([side * 0.20, -0.16, -0.10], [side * 0.27, -0.99, -0.14], silk);
  }
  loft([[-0.17, 0.237, 0.175], [-0.12, 0.239, 0.181], [0.025, 0.218, 0.162]], plum, [1, 2]);
  line([-0.115, 0.45, -0.09], [0.14, 0.02, -0.15], pearl, 0.023);
  line([0.11, 0.46, -0.09], [-0.21, 0.08, -0.15], pearl, 0.023);
  line([0.15, -0.17, -0.14], [-0.17, -1.01, -0.20], pearl, 0.016);
  loft([[0.16, 0.038, 0.035, -0.48, -0.14], [0.20, 0.060, 0.046, -0.48, -0.16],
    [0.25, 0.047, 0.032, -0.46, -0.17], [0.26, 0.012, 0.015, -0.45, -0.17]], pearl);
  const hub = [0.19, 1.40, 0.32];
  line([-0.46, 0.21, -0.13], hub, pearl, 0.018);
  const rim = (i) => {
    const a = TAU * i / 20;
    return [hub[0] + 0.78 * Math.cos(a), hub[1] - 0.21 + 0.31 * Math.sin(a), hub[2] + 0.65 * Math.sin(a)];
  };
  for (let i = 0; i < 20; i++) {
    const ink = i % 2 ? silk : tint;
    facet(mesh, point, [hub, rim(i), rim(i + 1)], ink, phase);
    line(hub, rim(i), i % 4 ? ink : pearl, 0.009);
    line(rim(i), rim(i + 1), pearl, 0.011);
  }

  // The face wraps around the front of the head and turns with the body.
  const [u0, v0, u1, v1] = signUV(PORTRAIT_CELL);
  const head = (t, y) => point([(t - 0.5) * 0.53, y, -0.035 - 0.11 * Math.sin(t * Math.PI)]);
  for (let i = 0; i < 8; i++) {
    const a = i / 8, b = (i + 1) / 8;
    mesh.quad([head(a, 0.435), head(b, 0.435), head(b, 1.04), head(a, 1.04)],
      [u0 + a * (u1 - u0), v0, u0 + b * (u1 - u0), v1], pearl, 24, phase);
  }
}

const SHAPES = { citrus, koi, sakura, host, crane, jellyfish };

// One projection every few storefronts, with the first visible from the entrance.
export function projectionAt(index) {
  if (index < 0 || (index > 0 && index % 2 === 0)) return null;
  const number = Math.ceil(index / 2);
  const model = PROJECTIONS[number % PROJECTIONS.length];
  const side = number % 2 ? -1 : 1;
  return {
    ...model,
    center: model.name === "host" ? [side * 1.30, 1.23, 4.72] : [side * 0.44, 4.18, 3.95],
    side,
  };
}

export function addHologram(solid, effects, projection, walls) {
  const { name, tint, phase, center, side } = projection;
  const [x, y, z] = center;
  const point = ([dx, dy, dz]) => [x + dx, y + dy, z + dz];
  SHAPES[name](effects, point, tint, phase);
  if (name === "host") {
    solid.lathe(x, z, [[0.015, 0.54], [0.06, 0.56], [0.11, 0.50], [0.11, 0]], EMITTER, 1, phase, 32);
    for (const radius of [0.36, 0.47])
      solid.lathe(x, z, [[0.112, radius], [0.114, radius + 0.019]], tint, 15, phase, 32);
    return;
  }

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

  const labelTop = name === "jellyfish" ? -1.34 : name === "sakura" ? -1.02 : -0.57;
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
