import { ridgeProfile, SpectrumSlope, variation } from "./synthwave-terrain.js";

// The two mountain flanks share 48 logarithmically spaced frequency bands.
export const BAND_COUNT = 48;
const CITY_HORIZON = 0.726;
const TOWERS = [
  // Fixed position and height, sprite, window-light frequency band.
  [.25, .21, 1, 16], [.31, .35, 0, 20], [.38, .19, 2, 24], [.44, .12, 3, 29],
  [.55, .15, 1, 26], [.62, .32, 2, 22], [.70, .29, 3, 18], [.76, .18, 0, 31],
];

function surface(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function loadArt(name) {
  const image = new Image();
  image.src = new URL(`./synthwave/${name}.webp`, import.meta.url).href;
  await image.decode();
  return image;
}

function featherBase(image, shade = 0) {
  const layer = surface(image.width, image.height);
  const ctx = layer.getContext("2d");
  ctx.drawImage(image, 0, 0);
  if (shade) {
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = `rgb(15 9 34 / ${shade})`;
    ctx.fillRect(0, 0, layer.width, layer.height);
  }
  ctx.globalCompositeOperation = "destination-in";
  const fade = ctx.createLinearGradient(0, layer.height * .86, 0, layer.height);
  fade.addColorStop(0, "#fff");
  fade.addColorStop(1, "transparent");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, layer.width, layer.height);
  return layer;
}

function tapePattern(ctx) {
  const tile = surface(160, 96);
  const pixels = tile.getContext("2d");
  const grain = pixels.createImageData(tile.width, tile.height);
  for (let i = 0; i < grain.data.length; i += 4) {
    const scanline = Math.floor(i / 4 / tile.width) % 4 === 0;
    const value = scanline || Math.random() < .5 ? 0 : 245;
    grain.data[i] = grain.data[i + 1] = grain.data[i + 2] = value;
    grain.data[i + 3] = scanline ? 100 : Math.random() * 40;
  }
  pixels.putImageData(grain, 0, 0);
  return ctx.createPattern(tile, "repeat");
}

export class SynthwaveWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    if (!this.ctx) throw new Error("This browser could not open the visualizer canvas.");
    this.grain = tapePattern(this.ctx);
    this.previewGlitchUntil = -1;
    this.stars = Array.from({ length: 60 }, () => ({
      x: Math.random(), y: .03 + Math.random() * .52, phase: Math.random() * Math.PI * 2,
    }));
  }

  async load() {
    const [city, ridge, towers] = await Promise.all(["city", "ridge", "towers"].map(loadArt));
    this.city = city;
    this.ridge = featherBase(ridge, .39);
    this.ridgeHeights = ridgeProfile(ridge);
    this.slopes = [-1, 1].map((side) => new SpectrumSlope(side, BAND_COUNT));
    this.towers = featherBase(towers);
    this.resize();
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2300000 / (w * h)));
    const pixelWidth = Math.round(w * ratio), pixelHeight = Math.round(h * ratio);
    if (this.w === w && this.h === h && this.canvas.width === pixelWidth && this.canvas.height === pixelHeight) return;
    this.canvas.width = pixelWidth;
    this.canvas.height = pixelHeight;
    this.ctx.setTransform(this.canvas.width / w, 0, 0, this.canvas.height / h, 0, 0);
    this.w = w;
    this.h = h;
    this.horizon = h * .656;

    // Keep the sun circular. On ultrawide screens, extend the outer sky and foothills.
    const plate = surface(this.canvas.width, this.canvas.height);
    const ctx = plate.getContext("2d", { alpha: false });
    ctx.scale(plate.width / w, plate.height / h);
    const { width, height } = this.city;
    const skyline = height * CITY_HORIZON;
    const scale = this.horizon / skyline;
    const span = Math.max(w, width * scale);
    const core = width * .44 * scale;
    const sourceEdges = [0, width * .28, width * .72, width];
    const edges = [(w - span) / 2, (w - core) / 2, (w + core) / 2, (w + span) / 2];
    for (let i = 0; i < 3; i++) {
      const sourceWidth = sourceEdges[i + 1] - sourceEdges[i];
      const drawWidth = edges[i + 1] - edges[i] + .5;
      ctx.drawImage(this.city, sourceEdges[i], 0, sourceWidth, skyline, edges[i], 0, drawWidth, this.horizon + .5);
      ctx.drawImage(this.city, sourceEdges[i], skyline, sourceWidth, height - skyline,
        edges[i], this.horizon, drawWidth, h - this.horizon);
    }
    const lanes = new Path2D();
    for (let lane = -12; lane <= 12; lane++) {
      lanes.moveTo(w / 2, this.horizon);
      lanes.lineTo(w / 2 + (lane + .5) * w * .215, h + 2);
    }
    const neon = ctx.createLinearGradient(0, this.horizon, 0, h);
    neon.addColorStop(0, "#ff98ec48");
    neon.addColorStop(.24, "#ff76e0cf");
    neon.addColorStop(1, "#ff91e5");
    ctx.strokeStyle = neon;
    ctx.lineWidth = Math.max(1.05, h * .0024);
    ctx.shadowColor = "#ff22c8";
    ctx.shadowBlur = 7;
    ctx.stroke(lanes);
    this.plate = plate;
    this.landscape = surface(plate.width, plate.height);
    this.landscapeCtx = this.landscape.getContext("2d", { alpha: false });
    this.landscapeCtx.scale(plate.width / w, plate.height / h);
    this.lastLandscapeTime = -1;
    this.gridInk = this.ctx.createLinearGradient(0, this.horizon, 0, h);
    this.gridInk.addColorStop(0, "#ff8be720");
    this.gridInk.addColorStop(.18, "#ff66e297");
    this.gridInk.addColorStop(1, "#ff99ed");
  }

  drawMountains(time, energy, slope) {
    const { landscapeCtx: ctx, w, h, ridge, horizon } = this;
    const { side } = slope;
    const phase = side === 1 ? 2.3 : 0;
    const height = Math.min(h * .52, w * .49);
    const width = w * (side === 1 ? .48 : .45);
    ctx.save();
    ctx.translate(side === 1 ? w : 0, horizon - h * .012);
    ctx.scale(-side, 1);
    const farH = height * (.52 + .07 * Math.sin(time * .057 + phase));
    ctx.globalAlpha = .36;
    ctx.drawImage(ridge, -width * .025, -farH, width * 1.09, farH);
    ctx.globalAlpha = .86;
    const nearH = height * (side === 1 ? .93 : 1);
    const origin = width * (-.095 + .013 * Math.sin(time * .065 + phase));
    ctx.translate(origin, -nearH);
    // Piecewise shear bends the textured facets continuously across each seam.
    // The two long waves move at different rates, so adjacent peaks change shape.
    const bend = (u) => nearH * (1 - .75 * u) * (
      (.052 + .072 * energy) * Math.sin(phase + u * 7.6 + time * .115)
      + .055 * Math.sin(u * 12.3 - time * .081 - phase)
    );
    const slices = 22;
    const step = width / slices;
    const sourceStep = ridge.width / slices;
    let start = bend(0);
    for (let i = 0; i < slices; i++) {
      const end = bend((i + 1) / slices);
      ctx.save();
      ctx.transform(1, (end - start) / step, 0, 1, i * step, start);
      ctx.drawImage(ridge, i * sourceStep, 0, sourceStep, ridge.height, 0, 0, step + .55, nearH);
      ctx.restore();
      start = end;
    }
    ctx.restore();
    const tip = (side === 1 ? w : 0) - side * (origin + width);
    slope.fit(tip, width, horizon - h * .012, nearH, Math.min(h * .14, width * .30), this.ridgeHeights, bend);
  }

  drawCity(signal) {
    const { landscapeCtx: ctx, w, h, horizon, towers } = this;
    const scale = Math.min(h, w * .94);
    const tile = towers.width / 4;
    for (const [position, size, sprite, band] of TOWERS) {
      const energy = signal.bands[band];
      const height = scale * size;
      const width = height * tile / towers.height;
      const x = position * w - width / 2;
      const y = horizon - height;
      ctx.drawImage(towers, sprite * tile, 0, tile, towers.height, x, y, width, height);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = .35 * energy + .09 * signal.mid;
      ctx.drawImage(towers, sprite * tile, 0, tile, towers.height, x, y, width, height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
  }

  drawGrid(travel, signal) {
    const { ctx, w, h, horizon } = this;
    const ground = h - horizon;
    const center = w / 2;
    const grid = new Path2D();
    const phase = travel % 1;
    for (let row = 1; row <= 36; row++) {
      const depth = 2.55 / (row + .6 - phase);
      if (depth > 1) continue;
      const y = horizon + ground * depth;
      const halfWidth = Math.min(center, w * (.083 + depth * 1.03));
      grid.moveTo(center - halfWidth, y);
      grid.lineTo(center + halfWidth, y);
    }
    ctx.strokeStyle = "#ff2cb8";
    ctx.globalAlpha = .09 + signal.beat * .12;
    ctx.lineWidth = Math.max(2.6, h * .0057);
    ctx.stroke(grid);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = this.gridInk;
    ctx.lineWidth = Math.max(.85, h * (.00165 + .0007 * signal.bass));
    ctx.stroke(grid);
    // The light crossing the road travels with the same pulse as the mountain flanks.
    for (const { progress, strength } of signal.pulses) {
      const depth = .035 + .965 * progress ** 1.55;
      const y = horizon + ground * depth;
      const span = Math.min(center, w * (.065 + depth * 1.18));
      const glow = ctx.createLinearGradient(center - span, 0, center + span, 0);
      const intensity = strength * (1 - progress) * .83;
      glow.addColorStop(0, "transparent");
      glow.addColorStop(.24, `rgb(255 109 197 / ${intensity})`);
      glow.addColorStop(.5, `rgb(255 205 232 / ${intensity})`);
      glow.addColorStop(.76, `rgb(217 131 255 / ${intensity})`);
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(center - span, y, span * 2, Math.max(1.7, h * (.003 + depth * .004)));
    }
  }

  drawGlitch(time, amount, signal) {
    if (amount <= 0) return;
    const { canvas, ctx, w, h } = this;
    const period = 5.3 - amount * 3.8;
    const burst = Math.floor(time / period);
    const offset = (time % period) - period * (.15 + .45 * variation(burst));
    const duration = .10 + amount * .24 + signal.high * .06;
    if (time > this.previewGlitchUntil && (offset < 0 || offset > duration)) return;
    const phase = Math.floor(time * 13);
    const strength = amount * (.68 + .32 * signal.beat);
    const strips = 1 + Math.round(amount * 4);
    for (let i = 0; i < strips; i++) {
      const seed = phase + i * 57;
      const y = (.04 + .90 * variation(seed)) * h;
      const height = Math.max(2, h * (.003 + .029 * amount * variation(seed + 1)));
      const shift = (variation(seed + 2) > .5 ? 1 : -1) * w * strength * (.005 + .032 * variation(seed + 3));
      ctx.drawImage(canvas, 0, y * canvas.height / h, canvas.width, height * canvas.height / h,
        shift, y, w, height);
      ctx.fillStyle = `rgb(90 231 255 / ${strength * .38})`;
      ctx.fillRect(0, y, w, 1);
      ctx.fillStyle = `rgb(255 60 167 / ${strength * .32})`;
      ctx.fillRect(0, y + height, w, 1.5);
    }
  }

  updateLandscape(time, signal) {
    const { landscapeCtx: ctx, w, h } = this;
    ctx.drawImage(this.plate, 0, 0, w, h);

    ctx.fillStyle = "#d9edff";
    for (const star of this.stars) {
      const twinkle = .5 + .5 * Math.sin(time * 1.5 + star.phase);
      ctx.globalAlpha = (.12 + signal.high * .78) * twinkle;
      const size = .6 + signal.high * 1.5;
      ctx.fillRect(w * star.x, h * star.y, size, size);
      if (twinkle > .95) ctx.fillRect(w * star.x - size, h * star.y + size * .4, size * 3, .65);
    }
    ctx.globalAlpha = 1;
    for (const slope of this.slopes) this.drawMountains(time, signal.terrain, slope);
    this.drawCity(signal);
    this.lastLandscapeTime = time;
  }

  render(time, travel, signal, texture, glitch) {
    const { ctx, w, h } = this;
    // Slowly evolving facets can share a frame while the spectrum follows every audio update.
    if (time - this.lastLandscapeTime >= .1) this.updateLandscape(time, signal);
    ctx.drawImage(this.landscape, 0, 0, w, h);
    this.drawGrid(travel, signal);
    for (const slope of this.slopes) slope.draw(ctx, time, signal);
    this.drawGlitch(time, glitch, signal);
    if (texture > 0) {
      ctx.save();
      const offset = Math.floor(time * 12) % 96;
      ctx.translate(0, offset);
      ctx.fillStyle = this.grain;
      ctx.globalAlpha = texture * .78;
      ctx.fillRect(0, -offset, w, h);
      ctx.restore();
      // One faint rolling head-switch band, confined to a narrow part of the picture.
      const scanY = ((time * .064) % 1) * (h + 18) - 18;
      ctx.fillStyle = `rgb(224 203 255 / ${texture * (.035 + signal.high * .055)})`;
      ctx.fillRect(0, scanY, w, Math.max(2, h * .008));
    }
  }
}
