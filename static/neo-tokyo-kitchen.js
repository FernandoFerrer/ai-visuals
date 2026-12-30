// Depth is measured from the shopfront towards the street, on either side of the alley.
export function addRamenKitchen(solid, effects, { x, side, faceY, faceZ, texture, wall, seed }) {
  const [left, right, bottom, top] = [0.182, 0.853, 0.212, 0.554];
  const at = (depth) => x - side * depth;
  const sill = faceY(bottom), lintel = faceY(top);
  const width = Math.abs(faceZ(right) - faceZ(left));
  const middle = faceZ((left + right) / 2);
  const wood = [0.32, 0.166, 0.079], iron = [0.12, 0.15, 0.16];
  const steel = [0.58, 0.55, 0.46], ivory = [0.85, 0.81, 0.68];

  // Cut the entire serving hatch out of the atlas wall. The reveals close the bay
  // even when a walker looks almost parallel to the counter.
  wall(x, 0.003, 0.002, 0.997, bottom);
  wall(x, 0.003, top, 0.997, 0.997);
  wall(x, 0.003, bottom, left, top);
  wall(x, right, bottom, 0.997, top);
  const back = at(-0.96);
  solid.quad([
    [back, sill, faceZ(left)], [back, sill, faceZ(right)],
    [back, lintel, faceZ(right)], [back, lintel, faceZ(left)],
  ], undefined, [1, 1, 1], 17, seed);
  for (const edge of [left, right]) {
    const z = faceZ(edge);
    solid.box(at(-0.47), (sill + lintel) / 2, z, 1, lintel - sill, 0.075, wood, 21, seed);
    solid.box(at(0.06), (sill + lintel) / 2, z, 0.14, lintel - sill, 0.105, wood, 21, seed);
  }
  solid.box(at(-0.45), lintel, middle, 1.05, 0.09, width, iron);
  solid.box(at(-0.41), sill, middle, 1.14, 0.10, width, steel, 22, seed);
  solid.box(at(0.34), sill, middle, 0.83, 0.13, width + 0.14, wood, 21, seed);
  solid.box(at(0.70), sill - 0.10, middle, 0.07, 0.075, width + 0.10, [0.17, 0.084, 0.048]);
  for (const u of [0.25, 0.51, 0.79]) {
    const z = faceZ(u);
    solid.beam([at(0.04), sill - 0.42, z], [at(0.66), sill - 0.08, z], 0.045, iron);
  }

  // The original lettering follows four hanging fabric panels, each with a soft fold.
  solid.beam([at(0.38), lintel, faceZ(left) + side * 0.08], [at(0.38), lintel, faceZ(right) - side * 0.08], 0.028, wood);
  for (let panel = 0; panel < 4; panel++) {
    const uAt = (t) => left + ((panel + 0.018 + t * 0.964) / 4) * (right - left);
    const cloth = (t, hem) => {
      const fold = Math.sin(t * Math.PI * 2 + panel * 0.54);
      return [
        at(0.37 + fold * (hem ? 0.085 : 0.026)),
        hem ? faceY(0.425) - Math.sin(t * Math.PI) * 0.052 + panel * 0.009 : lintel - 0.018,
        faceZ(uAt(t)),
      ];
    };
    for (let pleat = 0; pleat < 6; pleat++) {
      const a = pleat / 6, b = (pleat + 1) / 6;
      const light = 0.91 + 0.18 * Math.cos((a + b) * Math.PI + panel * 0.54);
      solid.quad([cloth(a, true), cloth(b, true), cloth(b, false), cloth(a, false)],
        texture(uAt(a), 0.405, uAt(b), 0.544), [light, light, light], 0, seed);
    }
  }

  // Warm hood lighting grazes the tile, bottle shelf and rim of the stockpot.
  const hoodZ = faceZ(0.345);
  solid.box(at(-0.45), lintel - 0.25, hoodZ, 0.88, 0.28, 1.43, iron);
  solid.box(at(-0.03), lintel - 0.39, hoodZ, 0.12, 0.075, 1.51, steel, 22, seed);
  solid.box(at(-0.13), lintel - 0.405, hoodZ, 0.07, 0.028, 1.26, [1, 0.72, 0.39], 16, seed);
  const shelfY = sill + 0.66;
  solid.box(at(-0.71), shelfY, faceZ(0.65), 0.43, 0.064, 1.58, wood, 21, seed);
  for (let i = 0; i < 6; i++) {
    const z = faceZ(0.55 + i * 0.039);
    const y = shelfY + 0.032, h = 0.22 + (i % 3) * 0.045;
    solid.lathe(at(-0.67), z, [
      [y, 0.047], [y + h * 0.64, 0.05], [y + h * 0.78, 0.025], [y + h, 0.023], [y + h, 0],
    ], i % 2 ? [0.29, 0.42, 0.31] : [0.52, 0.25, 0.095], 10, seed, 8);
    solid.lathe(at(-0.67), z, [[y + 0.05, 0.051], [y + 0.116, 0.051]], ivory, 1, seed, 8);
  }

  const potX = at(0.19), potZ = faceZ(0.37), y = sill + 0.067;
  solid.lathe(potX, potZ, [[y, 0.26], [y + 0.04, 0.27]], iron);
  solid.lathe(potX, potZ, [[y + 0.04, 0.207], [y + 0.061, 0.208]], [0.98, 0.48, 0.15], 3, seed);
  solid.lathe(potX, potZ, [
    [y + 0.06, 0.194], [y + 0.09, 0.231], [y + 0.42, 0.235],
    [y + 0.433, 0.253], [y + 0.45, 0.253], [y + 0.45, 0.226],
  ], steel, 22, seed, 28);
  solid.lathe(potX, potZ, [[y + 0.42, 0.226], [y + 0.42, 0]], [0.28, 0.115, 0.042], 10, seed);
  for (const end of [-1, 1]) {
    const handleZ = potZ + end * 0.30;
    for (const dx of [-0.074, 0.074])
      solid.beam([potX + dx, y + 0.33, potZ + end * 0.213], [potX + dx, y + 0.37, handleZ], 0.013, steel);
    solid.beam([potX - 0.074, y + 0.37, handleZ], [potX + 0.074, y + 0.37, handleZ], 0.017, iron);
  }

  for (const [u, count] of [[0.56, 1], [0.71, 3]]) {
    for (let i = 0; i < count; i++) {
      const base = y + i * 0.037, z = faceZ(u);
      solid.lathe(at(0.50), z, [
        [base, 0.076], [base + 0.035, 0.091], [base + 0.11, 0.166],
        [base + 0.124, 0.17], [base + 0.124, 0.152], [base + 0.069, 0.085], [base + 0.065, 0],
      ], count === 1 ? [0.68, 0.18, 0.105] : ivory, 10, seed, 20);
      solid.lathe(at(0.50), z, [[base + 0.105, 0.166], [base + 0.116, 0.171]], [0.13, 0.26, 0.36], 10, seed, 16);
    }
  }
  const steamY = y + 0.43;
  effects.quad([
    [potX - 0.41, steamY, potZ], [potX + 0.41, steamY, potZ],
    [potX + 0.41, steamY + 1.06, potZ], [potX - 0.41, steamY + 1.06, potZ],
  ], undefined, [1, 0.77, 0.54], 7, seed);
}
