import { SIGNS, signUV } from "./neo-tokyo-signs.js";
import { addHologram, projectionAt } from "./neo-tokyo-holograms.js";
import { addRamenKitchen } from "./neo-tokyo-kitchen.js";

export const SECTION_LENGTH = 6;
const TIMBER = [0.12, 0.079, 0.053];
const METAL = [0.091, 0.105, 0.121];
const CERAMIC = [0.24, 0.182, 0.121];
const shade = (color, light) => color.map((channel) => channel * light);
const tau = Math.PI * 2;

// Buffer format: position, UV, tint, material ID, and material variation.
// The material IDs match the branches in the world fragment shader.
function hash(n) {
  const value = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export class Geometry {
  constructor() {
    this.data = [];
  }

  vertex(point, uv, color, kind, seed) {
    this.data.push(...point, ...uv, ...color, kind, seed);
  }

  quad(points, uv = [0, 0, 1, 1], color = [1, 1, 1], kind = 1, seed = 0.5) {
    const coords = [
      [uv[0], uv[1]],
      [uv[2], uv[1]],
      [uv[2], uv[3]],
      [uv[0], uv[3]],
    ];
    for (const i of [0, 1, 2, 0, 2, 3])
      this.vertex(points[i], coords[i], color, kind, seed);
  }

  box(x, y, z, width, height, depth, color, kind = 1, seed = 0.5) {
    const [x0, x1] = [x - width / 2, x + width / 2];
    const [y0, y1] = [y - height / 2, y + height / 2];
    const [z0, z1] = [z - depth / 2, z + depth / 2];
    const points = [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ];
    const faces = [
      [0, 1, 2, 3],
      [5, 4, 7, 6],
      [4, 0, 3, 7],
      [1, 5, 6, 2],
      [3, 2, 6, 7],
      [4, 5, 1, 0],
    ];
    faces.forEach((face, i) =>
      this.quad(
        face.map((n) => points[n]),
        undefined,
        kind === 1 || kind === 21 || kind === 22
          ? shade(color, [0.9, 0.76, 1.04, 0.89, 1.2, 0.46][i])
          : color,
        kind,
        seed,
      ),
    );
  }

  // The profile also describes lids, soil surfaces, and rolled ceramic rims.
  lathe(x, z, profile, color, kind = 1, seed = 0.5, sides = 12) {
    const base = profile[0][0];
    const height = profile.at(-1)[0] - base || 1; // Flat caps have a constant V coordinate.
    const point = ([y, radius], u) => [
      x + Math.cos(u * tau) * radius,
      y,
      z + Math.sin(u * tau) * radius,
    ];
    for (let ring = 1; ring < profile.length; ring++) {
      const lower = profile[ring - 1],
        upper = profile[ring];
      for (let i = 0; i < sides; i++) {
        const u = i / sides,
          v = (i + 1) / sides;
        const light = 0.81 + 0.19 * Math.cos((tau * (u + v)) / 2 + seed * 2.8);
        this.quad(
          [point(lower, u), point(lower, v), point(upper, v), point(upper, u)],
          [u, (lower[0] - base) / height, v, (upper[0] - base) / height],
          shade(color, light),
          kind,
          seed,
        );
      }
    }
  }

  beam(a, b, radius, color, kind = 1, seed = 0.5) {
    const axis = b.map((coordinate, i) => coordinate - a[i]);
    const length = Math.hypot(...axis);
    if (length === 0) return;
    const [dx, dy, dz] = axis.map((coordinate) => coordinate / length);
    const span = Math.hypot(dx, dz);
    const right = span > 0.001 ? [dz / span, 0, -dx / span] : [1, 0, 0];
    const up = [-dy * right[2], dx * right[2] - dz * right[0], dy * right[0]];
    const corner = (p, i) =>
      p.map(
        (v, j) =>
          v +
          radius *
            (right[j] * (i < 2 ? -1 : 1) +
              up[j] * (i === 0 || i === 3 ? -1 : 1)),
      );
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      this.quad(
        [corner(a, i), corner(a, next), corner(b, next), corner(b, i)],
        undefined,
        shade(color, 0.75 + i * 0.12),
        kind,
        seed,
      );
    }
  }

  leaf(root, direction, length, width, pitch, color, seed) {
    const dx = Math.cos(direction),
      dz = Math.sin(direction);
    const point = (t, span, lift) => [
      root[0] + dx * t * length - dz * span * width,
      root[1] + t * pitch * length + lift * length,
      root[2] + dz * t * length + dx * span * width,
    ];
    const ridge = point(0.47, 0, 0.13);
    const tip = point(1, 0, -0.08);
    const centerUV = [
      [0.5, 0],
      [0.5, 0.47],
      [0.5, 1],
    ];
    for (const side of [-1, 1]) {
      const tilt = side * 0.15 * Math.sin(direction + seed * tau);
      const edges = [
        point(0.29, side * 0.83, tilt),
        point(0.63, side * 0.77, tilt * 0.7),
      ];
      const edgeX = 0.5 + side * 0.5;
      const outline = [root, edges[0], edges[1], tip, ridge];
      const uv = [
        centerUV[0],
        [edgeX, 0.29],
        [edgeX, 0.63],
        centerUV[2],
        centerUV[1],
      ];
      const tint = shade(color, side < 0 ? 0.72 : 1.15);
      for (const point of [0, 1, 4, 1, 2, 4, 2, 3, 4]) {
        this.vertex(outline[point], uv[point], tint, 8, seed);
      }
    }
  }
}

function addPlant(mesh, x, z, seed, maple) {
  const radius = maple ? 0.23 : 0.2;
  const soil = maple ? 0.35 : 0.4;
  mesh.lathe(
    x,
    z,
    [
      [0.1, radius * 0.7],
      [0.13, radius * 0.73],
      [soil - 0.065, radius],
      [soil - 0.025, radius * 1.06],
      [soil + 0.003, radius * 0.98],
    ],
    maple ? CERAMIC : [0.14, 0.19, 0.16],
    10,
    seed,
    18,
  );
  mesh.lathe(
    x,
    z,
    [
      [soil - 0.026, radius * 0.92],
      [soil - 0.02, 0],
    ],
    [0.055, 0.04, 0.028],
  );

  const stems = maple ? 4 : 7;
  for (let i = 0; i < stems; i++) {
    const phase = i * 2.39996 + seed * tau;
    const reach = 0.14 + hash(seed * 19 + i) * 0.32;
    const top = soil + (maple ? 0.82 : 1.26) + hash(i * 83 + seed) * 0.63;
    const base = [
      x + Math.cos(phase) * 0.05,
      soil - 0.02,
      z + Math.sin(phase) * 0.05,
    ];
    const end = [x + Math.cos(phase) * reach, top, z + Math.sin(phase) * reach];
    mesh.beam(
      base,
      end,
      maple ? 0.01 : 0.008,
      maple ? [0.19, 0.12, 0.085] : [0.23, 0.27, 0.11],
    );
    for (let branch = 0; branch < 5; branch++) {
      const t = 0.37 + branch * 0.142;
      const angle = phase + branch * 1.91;
      const from = base.map((value, j) => value + (end[j] - value) * t);
      const length =
        (0.27 + hash(i + seed * 3 + branch * 11) * 0.21) * (1 - 0.24 * t);
      const to = [
        from[0] + Math.cos(angle) * length,
        from[1] + 0.16,
        from[2] + Math.sin(angle) * length,
      ];
      mesh.beam(
        from,
        to,
        0.004,
        maple ? [0.19, 0.092, 0.058] : [0.22, 0.26, 0.12],
      );
      const leaves = maple ? 7 : 6;
      for (let leaf = 0; leaf < leaves; leaf++) {
        const u = (leaf + 1) / leaves;
        const jitter = hash(i * 23 + leaf * 9 + branch + seed * 43);
        const root = from.map((value, j) => value + (to[j] - value) * u);
        const color = maple
          ? [
              0.39 + jitter * 0.32,
              0.073 + jitter * 0.13,
              0.041 + jitter * 0.054,
            ]
          : [
              0.15 + jitter * 0.18,
              0.24 + jitter * 0.19,
              0.082 + jitter * 0.066,
            ];
        mesh.leaf(
          root,
          angle + (leaf % 2 ? -1 : 1) * (0.54 + jitter),
          (maple ? 0.15 : 0.21) * (0.77 + jitter * 0.49),
          maple ? 0.062 : 0.033,
          jitter * 1.9 - 0.93,
          color,
          seed,
        );
      }
    }
  }
}

function addStool(mesh, x, z) {
  for (let i = 0; i < 4; i++) {
    const dx = Math.cos(((i + 0.5) * tau) / 4),
      dz = Math.sin(((i + 0.5) * tau) / 4);
    mesh.beam(
      [x + dx * 0.23, 0.1, z + dz * 0.23],
      [x + dx * 0.15, 0.75, z + dz * 0.15],
      0.025,
      TIMBER,
    );
  }
  mesh.lathe(
    x,
    z,
    [
      [0.3, 0.179],
      [0.332, 0.187],
    ],
    shade(TIMBER, 0.86),
  );
  mesh.lathe(
    x,
    z,
    [
      [0.72, 0.195],
      [0.743, 0.22],
      [0.772, 0.228],
      [0.802, 0.22],
      [0.814, 0.192],
      [0.822, 0],
    ],
    [0.42, 0.105, 0.064],
    10,
    0.6,
    20,
  );
}

function contactShadow(mesh, x, z, radius, opacity) {
  mesh.quad(
    [
      [x - radius, 0.093, z - radius],
      [x + radius, 0.093, z - radius],
      [x + radius, 0.093, z + radius],
      [x - radius, 0.093, z + radius],
    ],
    undefined,
    [1, 1, 1],
    9,
    opacity,
  );
}

// Feathered layers at different depths let the walker pass between the light sources.
function addMist(mesh, x, y, z, radius, height, side, tint, kind, seed) {
  const slant = side * radius * 0.30;
  mesh.quad([
    [x - radius, y - height, z - slant], [x + radius, y - height, z + slant],
    [x + radius, y + height, z + slant], [x - radius, y + height, z - slant],
  ], undefined, tint, kind, seed);
}

const LAMPS = {
  column: { radius: 0.205, height: 0.79, tint: [1, 0.28, 0.102], rim: 0.67 },
  globe: { radius: 0.275, height: 0.56, tint: [1, 0.73, 0.3], rim: 0.27 },
  bell: { radius: 0.258, height: 0.4, tint: [1, 0.31, 0.59], rim: 0.31 },
  shoji: { radius: 0.196, height: 0.56, tint: [1, 0.87, 0.61] },
  capsule: { radius: 0.122, height: 0.55, tint: [0.34, 0.87, 1], rim: 0.9 },
};
const PAPER_STYLES = ["column", "globe", "bell", "shoji"];

function addLamp(mesh, wallX, x, roofY, z, style, seed, scale = 1) {
  const design = LAMPS[style];
  const height = design.height * scale,
    radius = design.radius * scale;
  const y = roofY - height / 2 - 0.17 - seed * 0.14;
  const low = y - height / 2,
    high = y + height / 2;
  if (style === "shoji") {
    const size = radius * 1.56;
    mesh.box(x, y, z, size, height, size, design.tint, 16, seed);
    for (const cap of [low, high])
      mesh.box(x, cap, z, size * 1.18, 0.043, size * 1.18, TIMBER);
  } else {
    const profile = Array.from({ length: 11 }, (_, i) => {
      const t = i / 10;
      const round = Math.sin(Math.PI * t) ** (style === "globe" ? 0.69 : 0.88);
      const taper = style === "bell" ? 0.88 + 0.32 * (1 - t) : 1;
      return [
        low + height * t,
        radius * taper * (design.rim + (1 - design.rim) * round),
      ];
    });
    mesh.lathe(
      x,
      z,
      profile,
      design.tint,
      style === "capsule" ? 15 : 3,
      seed,
      18,
    );
    for (const [cap, capRadius] of [profile[0], profile.at(-1)]) {
      mesh.lathe(
        x,
        z,
        [
          [cap - 0.016, capRadius * 1.08],
          [cap + 0.023, capRadius],
          [cap + 0.026, 0],
        ],
        METAL,
      );
    }
  }
  mesh.beam([wallX, roofY - 0.037, z], [x, roofY - 0.037, z], 0.022, METAL);
  mesh.beam([x, roofY - 0.037, z], [x, high + 0.018, z], 0.011, METAL);
  return { position: [x, y, z], tint: design.tint };
}

function addSign(mesh, name, x, y, z, side, scale = 1) {
  const sign = SIGNS[name];
  const { mount, cell, color, tint } = sign;
  const width = sign.width * scale,
    height = sign.height * scale;
  const wall = mount === "wall" || mount === "display";
  const angle = wall ? side * -1.28 : 0;
  const alongX = (Math.cos(angle) * width) / 2,
    alongZ = (Math.sin(angle) * width) / 2;
  const setback = wall ? 0.31 : mount === "hanging" ? width * 0.5 + 0.18 : 0.74;
  const centerX = x - side * setback;
  const thickness = 0.043;
  const face = (offset, mirror) => [
    [centerX - alongX * mirror, y - height / 2, z - alongZ * mirror + offset],
    [centerX + alongX * mirror, y - height / 2, z + alongZ * mirror + offset],
    [centerX + alongX * mirror, y + height / 2, z + alongZ * mirror + offset],
    [centerX - alongX * mirror, y + height / 2, z - alongZ * mirror + offset],
  ];
  const kind = mount === "display" ? 6 : 2;
  if (wall) {
    for (const dy of [-0.28, 0.28])
      mesh.box(
        (x + centerX) / 2,
        y + height * dy,
        z,
        0.34,
        0.042,
        0.058,
        METAL,
      );
  }
  mesh.quad(face(-thickness, 1), signUV(cell), tint, kind, color);
  if (!wall) mesh.quad(face(thickness, -1), signUV(cell), tint, kind, color);
  if (mount === "blade") {
    const posts = height > 2 ? [-0.3, 0.16] : [0.32];
    for (const dy of posts)
      mesh.beam(
        [x, y + height * dy, z],
        [centerX, y + height * dy, z],
        0.023,
        METAL,
      );
  }
  if (mount === "hanging") {
    const beamY = y + height * 0.74;
    mesh.beam(
      [x, beamY, z],
      [centerX - side * width * 0.42, beamY, z],
      0.036,
      METAL,
    );
    for (const dx of [-0.36, 0.36])
      mesh.beam(
        [centerX + width * dx, beamY, z],
        [centerX + width * dx, y + height * 0.47, z],
        0.012,
        METAL,
      );
  }
  if (mount === "roof") {
    const bottom = y - height / 2;
    for (const dx of [-0.4, 0.4]) {
      const sx = centerX + dx * width;
      mesh.beam(
        [x + side * 0.17, bottom - 0.28, z + 0.25],
        [sx, y + 0.1, z + 0.043],
        0.033,
        METAL,
      );
      mesh.beam([sx, bottom - 0.12, z], [sx, y + 0.26, z], 0.022, METAL);
    }
    mesh.beam(
      [centerX - width * 0.44, bottom + 0.033, z],
      [centerX + width * 0.44, bottom + 0.033, z],
      0.034,
      METAL,
    );
  }
  return centerX;
}

function addCable(mesh, a, b, sag, radius, color, sideBend = 0) {
  const point = (t) => {
    const droop = Math.sin(Math.PI * t);
    return [
      a[0] + (b[0] - a[0]) * t + sideBend * droop,
      a[1] + (b[1] - a[1]) * t - sag * droop,
      a[2] + (b[2] - a[2]) * t,
    ];
  };
  for (let i = 0; i < 13; i++)
    mesh.beam(point(i / 13), point((i + 1) / 13), radius, color);
}

function addCables(mesh, index, walls, clearance) {
  const rubber = [0.044, 0.044, 0.051];
  const conduit = [0.073, 0.065, 0.054];
  const left = walls[0],
    right = walls[1];
  // Two opposing diagonals, plus shorter crossovers at different heights.
  const junctions = [
    [0.42, 4.85, 5.79, 5.22],
    [5.72, 1.2, 4.84, 5.48],
    [2.02, 3.32, 6.19, 5.76],
    [3.58, 4.92, 4.61, 4.79],
  ];
  junctions.forEach(([z0, z1, y0, y1], i) => {
    const bias = (hash(index * 31 + 1.7 * i) - 0.5) * 0.63;
    const sag = 0.36 + hash(index * 13 + i * 5) * (0.66 - 0.29 * clearance);
    const skew = (hash(index * 8 + i * 11) - 0.5) * 0.77;
    const from = [left, Math.min(6.77, y0 + bias + clearance), z0 + skew];
    const to = [right, Math.min(6.77, y1 - bias * 0.35 + clearance), z1 - skew];
    addCable(mesh, from, to, sag, i === 1 ? 0.022 : 0.014, rubber);
    if (i === 0 || (i === 2 && hash(index) > 0.52)) {
      addCable(
        mesh,
        [left, from[1] - 0.12, from[2] + 0.11],
        [right, to[1] - 0.12, to[2] + 0.11],
        sag + 0.12,
        0.012,
        rubber,
      );
      for (const [x, y, z] of [from, to])
        mesh.box(x, y - 0.06, z + 0.04, 0.13, 0.26, 0.19, METAL);
    }
  });

  for (const side of [-1, 1]) {
    const wall = side < 0 ? left : right;
    // Shared boundary points let the service bundles continue into the next block.
    const heightAt = (boundary) =>
      4.68 + 0.39 * Math.sin(boundary * 0.92 + side);
    const y0 = heightAt(index),
      y1 = heightAt(index + 1);
    const trunk = side * 2.2;
    for (let strand = 0; strand < 3; strand++) {
      const x = trunk - side * strand * 0.066,
        dy = strand * 0.085;
      addCable(
        mesh,
        [x, y0 + dy, 0],
        [x, y1 + dy, SECTION_LENGTH],
        0.18 + strand * 0.06,
        strand === 0 ? 0.022 : 0.014,
        strand === 0 ? conduit : rubber,
      );
    }
    mesh.beam(
      [wall, y0 + 0.085, 0.07],
      [trunk - side * 0.19, y0 + 0.085, 0.07],
      0.028,
      METAL,
    );
    const dropZ = 1.4 + hash(index * 4.7 + side) * 3.12;
    addCable(
      mesh,
      [trunk, y0 + 0.16, dropZ - 0.57],
      [wall - side * 0.12, 3.07, dropZ + 0.66],
      0.35,
      0.021,
      conduit,
      -side * 0.17,
    );
    mesh.box(wall - side * 0.072, 3.1, dropZ + 0.66, 0.16, 0.28, 0.22, METAL);
  }
}

// Coordinates measured inside each quadrant of the facade artwork.
const SHOPS = [
  {
    signs: ["ramen", "bowl", "oden"],
    roof: 0.604,
    vent: [0.832, 0.66],
  },
  {
    signs: ["izakaya", "coffee", "inn"],
    sill: [0.148, 0.659, 0.177],
    roof: 0.607,
    vent: [0.85, 0.67],
    trim: [0.15, 0.66, 0.41],
  },
  {
    signs: ["drinks", "transit", "arcade"],
    sill: [0.27, 0.65, 0.71],
    roof: 0.602,
    vent: [0.79, 0.795],
    trim: [0.29, 0.61, 0.545],
  },
  {
    signs: ["yakitori", "alley", "oden"],
    sill: [0.19, 0.6, 0.237],
    roof: 0.601,
    vent: [0.82, 0.76],
    trim: [0.19, 0.61, 0.4],
  },
];

export function makeSection(index) {
  const solid = new Geometry(),
    effects = new Geometry();
  const lamps = [],
    walls = [];
  const projection = projectionAt(index);
  for (const side of [-1, 1]) {
    const seed = hash(index * 9.7 + side * 71.2);
    let tile = Math.floor(hash(index * 1.7 + side * 21) * SHOPS.length);
    if (index === 0) tile = side < 0 ? 0 : 1;
    if (index === 1) tile = side < 0 ? 2 : 3;
    if (projection?.name === "host" && side === projection.side) tile = 1;
    const shop = SHOPS[tile];
    const x = side * (2.43 + hash(index + side * 91) * 0.28);
    walls.push(x);
    const height = 5.07 + seed * 0.53;
    const faceY = (t) => 0.1 + t * (height - 0.1);
    const faceZ = (t) =>
      side < 0 ? t * SECTION_LENGTH : (1 - t) * SECTION_LENGTH;
    const atlasX = tile % 2,
      atlasY = tile < 2 ? 1 : 0;
    const texture = (u0, v0, u1, v1) => [
      (atlasX + u0) / 2,
      (atlasY + v0) / 2,
      (atlasX + u1) / 2,
      (atlasY + v1) / 2,
    ];
    const wall = (px, u0, v0, u1, v1, seedValue = seed) => {
      solid.quad(
        [
          [px, faceY(v0), faceZ(u0)],
          [px, faceY(v0), faceZ(u1)],
          [px, faceY(v1), faceZ(u1)],
          [px, faceY(v1), faceZ(u0)],
        ],
        texture(u0, v0, u1, v1),
        [0.96, 0.94, 0.94],
        0,
        seedValue,
      );
    };
    if (tile === 0)
      addRamenKitchen(solid, effects, { x, side, faceY, faceZ, texture, wall, seed });
    else wall(x, 0.003, 0.002, 0.997, 0.997);
    const upper = height + 1.9 + hash(index * 3 + side * 13) * 3.8;
    solid.box(
      x + side * 0.25,
      (height + upper) / 2,
      3,
      0.5,
      upper - height,
      5.98,
      [0.07, 0.077, 0.096],
    );
    const roofY = faceY(shop.roof);
    solid.box(
      x - side * 0.19,
      roofY,
      3,
      0.57,
      0.13,
      5.94,
      [0.108, 0.117, 0.131],
    );
    solid.box(x - side * 0.43, roofY - 0.07, 3, 0.075, 0.075, 5.96, METAL);
    for (const z of [0.05, 5.95])
      solid.box(x - side * 0.07, height / 2, z, 0.23, height, 0.16, TIMBER);
    solid.box(
      x - side * 0.16,
      height / 2,
      faceZ(0.96),
      0.105,
      height,
      0.105,
      METAL,
    );
    const pavementWidth = tile === 0 ? 1.45 : 0.76;
    solid.box(x - side * (pavementWidth / 2 - 0.20), 0.043, 3, pavementWidth, 0.09, 6, [0.135, 0.128, 0.113]);

    if (tile === 0) {
      for (const u of [0.47, 0.66]) {
        const stoolX = x - side * 0.96,
          z = faceZ(u);
        addStool(solid, stoolX, z);
        contactShadow(effects, stoolX, z, 0.38, 0.56);
      }
    } else {
      const [sillStart, sillEnd, sillHeight] = shop.sill;
      const [trimStart, trimEnd, trimHeight] = shop.trim;
      solid.box(x - side * 0.092, faceY(sillHeight), faceZ((sillStart + sillEnd) / 2),
        0.21, 0.067, (sillEnd - sillStart) * SECTION_LENGTH, shade(TIMBER, 1.47));
      solid.box(x - side * 0.055, faceY(trimHeight), faceZ((trimStart + trimEnd) / 2),
        0.13, 0.052, (trimEnd - trimStart) * SECTION_LENGTH, shade(TIMBER, 0.8));
      if (tile === 1 || tile === 3) {
        for (const u of [sillStart, sillEnd])
          solid.box(x - side * 0.11, faceY((sillHeight + trimHeight) / 2), faceZ(u),
            0.2, (trimHeight - sillHeight) * height, 0.065, TIMBER);
      }
    }
    if (tile === 2) {
      // Move the existing vending-machine face out onto a freestanding metal case.
      const [u0, v0, u1, v1] = [0.655, 0.015, 0.887, 0.444];
      const caseZ = faceZ((u0 + u1) / 2);
      solid.box(
        x - side * 0.2,
        (faceY(v0) + 0.09) / 2,
        caseZ,
        0.39,
        faceY(v0) - 0.09,
        (u1 - u0) * 5.85,
        [0.053, 0.061, 0.067],
      );
      solid.box(
        x - side * 0.2,
        faceY((v0 + v1) / 2),
        caseZ,
        0.43,
        (v1 - v0) * (height - 0.1),
        (u1 - u0) * 6,
        [0.063, 0.129, 0.147],
      );
      wall(x - side * 0.42, u0, v0, u1, v1, 0.13);
    }
    const plantOdds = hash(index * 17 - side * 3);
    if (index === 0 || plantOdds > 0.43) {
      const plantZ =
        tile === 0 ? faceZ(0.87) : tile === 3 ? faceZ(0.78) : faceZ(0.11);
      const plantX = x - side * 0.51;
      addPlant(solid, plantX, plantZ, seed, tile === 1 || tile === 3);
      contactShadow(effects, plantX, plantZ, 0.38, 0.6);
    }

    const lampZ = index === 0 ? (side < 0 ? 3.28 : 4.12) : 1.25 + seed * 2.55;
    let style =
      PAPER_STYLES[
        Math.floor(hash(index * 37 + side * 12) * PAPER_STYLES.length)
      ];
    if (index === 0) style = side < 0 ? "column" : "globe";
    if (tile === 2) style = "capsule";
    const lampX = x - side * (style === "capsule" ? 0.19 : 0.61);
    const lamp = addLamp(solid, x, lampX, roofY, lampZ, style, seed, 0.9 + seed * 0.23);
    lamps.push(lamp);
    if (tile === 3 || (tile === 1 && seed > 0.62)) {
      const accentStyle = style === "bell" ? "shoji" : "bell";
      addLamp(
        solid,
        x,
        x - side * 0.43,
        roofY + 0.14,
        lampZ + 1.26,
        accentStyle,
        1 - seed,
        0.73,
      );
    }

    let sign =
      shop.signs[Math.floor(hash(index * 21 + side) * shop.signs.length)];
    if (index === 0) sign = shop.signs[0];
    if (index === 1) sign = side < 0 ? "arcade" : "yakitori";
    if (projection && index > 1 && SIGNS[sign].mount === "hanging")
      sign = shop.signs[0];
    const scale = index === 0 ? 1 : 0.86 + seed * 0.28;
    const signY =
      sign === "oden"
        ? roofY - 0.33
        : roofY + 0.15 + (SIGNS[sign].height * scale) / 2;
    const signZ = 3.37 + hash(index - side * 8) * 1.94;
    const signX = addSign(solid, sign, x, signY, signZ, side, scale);
    const fixture = SIGNS[sign];
    addMist(effects, signX, signY - 0.15, signZ + 0.03, 1.24, 1.24, side, fixture.tint, 19, fixture.color);
    addMist(effects, lampX - side * 0.15, lamp.position[1] - 0.32, lampZ - 0.03,
      1.30, 1.18, side, lamp.tint, 18, seed);
    addMist(effects, signX - side * 0.76, 0.72, signZ - 1.18,
      1.82, 0.90, side, fixture.tint, 20, fixture.color);
    if (index === 1 && side < 0)
      addSign(solid, "transit", x, roofY + 0.82, 2.15, side);
    if (index === 1 && side > 0)
      addSign(solid, "oden", x, roofY - 0.4, 1.04, side, 0.86);
    if (index >= 2 && index % 7 === 2 && side === (index % 2 ? 1 : -1)) {
      const towerY = Math.max(
        upper + 0.59 - SIGNS.tower.height / 2,
        roofY + 0.21 + SIGNS.tower.height / 2,
      );
      addSign(solid, "tower", x, towerY, 2.92, side);
    }
    if (index >= 3 && index % 6 === 3 && side === ((index - 3) % 12 ? -1 : 1))
      addSign(solid, "rooftop", x, upper + 0.9, 3.38, side);
    // Segmented neon on the front lip of the eave reads as a meter from the street.
    solid.box(x - side * 0.472, roofY - 0.096, 3, 0.028, 0.046, 5.38, fixture.tint, 4, fixture.color);

    const [ventU, ventHeight] = shop.vent;
    const ventX = x - side * 0.13,
      ventY = faceY(ventHeight),
      ventZ = faceZ(ventU);
    solid.box(ventX, ventY, ventZ, 0.29, 0.49, 0.72, [0.121, 0.132, 0.145]);
    for (let i = 0; i < 6; i++)
      solid.box(
        ventX - side * 0.15,
        ventY - 0.17 + i * 0.065,
        ventZ,
        0.023,
        0.018,
        0.6,
        shade(METAL, 0.34),
      );
    for (let y = height + 0.74; y < upper - 0.53; y += 1.29) {
      for (let z = 0.78; z < 5.55; z += 1.49) {
        if (hash(index * 13 + y * 7 + z * 4 + side) < 0.48) continue;
        solid.box(
          x - side * 0.022,
          y,
          z,
          0.042,
          0.51,
          0.52,
          [0.27, 0.184, 0.108],
          5,
          seed,
        );
        solid.box(x - side * 0.047, y, z, 0.028, 0.52, 0.035, METAL);
      }
    }

    if (tile === 2) {
      const z = 4.8, y = 0.09;
      effects.quad(
        [
          [x - side * 0.86, y, z],
          [x - side * 0.19, y, z],
          [x - side * 0.19, y + 1.35, z],
          [x - side * 0.86, y + 1.35, z],
        ],
        undefined,
        [1, 1, 1],
        7,
        seed,
      );
    }
  }
  addCables(
    solid,
    index,
    walls,
    projection ? 1.02 : projectionAt(index + 1) ? 0.52 : 0,
  );
  if (projection) addHologram(solid, effects, projection, walls);
  return { solid, effects, lamps, hologram: projection && [...projection.center, projection.motion] };
}
