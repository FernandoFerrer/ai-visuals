const STATIONS = 64;
const FRAME_INTERVAL = 1 / 30;
// Distance from the inner tip, measured in widths of the original ridge art.
const COLUMN_START = .35;
const COLUMN_END = .62;
const SLOPE_EXTENT = 1;
const clamp = (x) => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => a + (b - a) * t;

function smooth(start, end, value) {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

function columnAmount(x, v) {
  const inner = 1 - smooth(COLUMN_START, COLUMN_END, x);
  const foothill = 1 - smooth(.15, .46, v);
  return Math.max(inner, foothill);
}

export function ridgeProfile(image) {
  const sample = document.createElement("canvas");
  sample.width = STATIONS + 1;
  sample.height = 96;
  const ctx = sample.getContext("2d");
  ctx.drawImage(image, 0, 0, sample.width, sample.height);
  const { data } = ctx.getImageData(0, 0, sample.width, sample.height);
  const heights = Array.from({ length: sample.width }, (_, x) => {
    let y = 0;
    while (y < sample.height && data[4 * (y * sample.width + x) + 3] < 100) y++;
    return 1 - y / sample.height;
  });
  // Follow the broad shoulders of the ridge art rather than each hairline edge.
  return heights.map((_, i) => {
    let sum = 0;
    for (let k = -4; k <= 4; k++) sum += heights[Math.max(0, Math.min(STATIONS, i + k))] * (5 - Math.abs(k));
    return sum / 25;
  });
}

export function variation(seed) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

// Lay out a single bed of interlocking joints. Depth runs from the vanishing
// point towards the viewer. Across runs from the road up into the mountain.
function makeColumns(side, bandCount) {
  const across = 17, up = 3;
  const phase = side < 0 ? 1.35 : 3.8;
  const sites = Array.from({ length: across * up }, (_, i) => ({
    x: i % across + .5 + (Math.floor(i / across) % 2 - .5) * .38 + (variation(i + side * 71) - .5) * .56,
    y: Math.floor(i / across) + .5 + (variation(i * 3 + side * 23) - .5) * .69,
  }));
  return sites.map((site, index) => {
    let corners = [[0, 0], [across, 0], [across, up], [0, up]];
    for (const other of sites) {
      if (other === site) continue;
      const dx = other.x - site.x, dy = other.y - site.y;
      const limit = (dx * (other.x + site.x) + dy * (other.y + site.y)) / 2;
      const clipped = [];
      let a = corners[corners.length - 1];
      let da = a[0] * dx + a[1] * dy - limit;
      for (const b of corners) {
        const db = b[0] * dx + b[1] * dy - limit;
        if ((da <= 0) !== (db <= 0)) {
          const t = da / (da - db);
          clipped.push([mix(a[0], b[0], t), mix(a[1], b[1], t)]);
        }
        if (db <= 0) clipped.push(b);
        a = b;
        da = db;
      }
      corners = clipped;
    }
    const footprint = corners.map(([d, v]) => groundPoint(d / across, v / up, phase));
    const center = groundPoint(site.x / across, site.y / up, phase);
    const rounded = [];
    for (let i = 0; i < footprint.length; i++) {
      const a = footprint[i], prev = footprint[(i + footprint.length - 1) % footprint.length];
      const next = footprint[(i + 1) % footprint.length];
      // Round the exposed columns. The outer rock keeps its shared vertices.
      const radius = (.21 + .10 * variation(index + i)) * a.column;
      if (radius < .006) { rounded.push(a); continue; }
      const entry = between(a, prev, radius), exit = between(a, next, radius);
      for (let k = 0; k <= 4; k++) {
        const t = k / 4;
        rounded.push(between(between(entry, a, t), between(a, exit, t), t));
      }
    }
    // Sample longer edges so they follow the curvature of the parent hillside.
    const rim = [];
    for (let i = 0; i < rounded.length; i++) {
      const a = rounded[i], b = rounded[(i + 1) % rounded.length];
      rim.push(a);
      const steps = Math.ceil(Math.abs(b.x - a.x) * 55);
      for (let j = 1; j < steps; j++) rim.push(between(a, b, j / steps));
    }
    // The projected footprint winds from left to right along the visible faces.
    const left = rim.reduce((i, pt, j) => pt.x < rim[i].x ? j : i, 0);
    const right = rim.reduce((i, pt, j) => pt.x > rim[i].x ? j : i, 0);
    const front = [rim[left]];
    for (let i = left; i !== right;) {
      i = (i + 1) % rim.length;
      front.push(rim[i]);
    }
    const shade = variation(index + side * 83);
    // Continue the inner spectrum in reverse along the foreground shelf, so
    // the outer terraces follow individual notes throughout the register.
    const along = (center.x - .025) / .40;
    const register = clamp(1 - Math.abs(1 - along) + (center.v - .5) * .09);
    const band = (side < 0 ? 1 - register : register) * (bandCount - 1);
    const jointX = mix(front[0].x, front[front.length - 1].x, .27);
    const joint = front.find(pt => pt.x >= jointX) || front[0];
    return { center, rim, front, shade, band, joint, catchLight: shade < .44 };
  }).filter(cell => cell.front[0].x < SLOPE_EXTENT && cell.rim.some(pt => pt.column > .05))
    .sort((a, b) => a.center.depth - b.center.depth);
}

function groundPoint(distance, v, phase) {
  const p = distance ** 1.48;
  const toe = (1 - v) * (.66 * Math.sin(p * 12.5 + phase) + .34 * Math.sin(p * 20.8 - phase));
  const x = p * (.89 + .54 * v + .057 * toe);
  return { p, v, x, depth: p * (1 - .68 * v - .11 * toe), column: columnAmount(x, v) };
}

function between(a, b, t) {
  const x = mix(a.x, b.x, t);
  return { p: mix(a.p, b.p, t), v: mix(a.v, b.v, t), x,
    depth: mix(a.depth, b.depth, t), column: columnAmount(x, mix(a.v, b.v, t)) };
}

function localBand(bands, band) {
  let peak = 0;
  for (let i = Math.max(0, Math.floor(band - 2)); i <= Math.min(bands.length - 1, Math.ceil(band + 2)); i++) {
    peak = Math.max(peak, bands[i] * Math.max(0, 1 - .27 * Math.abs(i - band)));
  }
  return peak;
}

function pulseAt(p, pulses) {
  let energy = 0;
  for (const { progress, strength } of pulses) {
    const distance = (p - progress) / .16;
    energy = Math.max(energy, strength * (1 - progress) * Math.exp(-distance * distance));
  }
  return energy;
}

function closedPath(points) {
  const path = new Path2D();
  for (const pt of points) path.lineTo(pt.capX, pt.top);
  path.closePath();
  return path;
}

export class SpectrumSlope {
  constructor(side, bandCount) {
    this.side = side;
    this.columns = makeColumns(side, bandCount);
    this.layer = document.createElement("canvas");
    this.ctx = this.layer.getContext("2d");
    this.lastTime = -1;
  }

  fit(tip, width, base, mountainHeight, toeDepth, profile, bend) {
    const resized = this.width !== width;
    this.tip = tip;
    this.width = width;
    this.extent = SLOPE_EXTENT * width;
    this.top = base - mountainHeight * 1.4;
    this.bottom = base + toeDepth * 1.06;
    this.needsRedraw = true;
    for (const cell of this.columns) {
      const { center, shade } = cell;
      if (resized) {
        const { front } = cell;
        const left = front[0].x, span = Math.max(.0001, front[front.length - 1].x - left);
        const turn = this.ctx.createLinearGradient(width * left, 0, width * (left + span), 0);
        for (let i = 1; i < front.length; i++) {
          const a = front[i - 1], b = front[i];
          const dx = b.x - a.x, dz = b.depth - a.depth;
          const facing = dz / (Math.hypot(dx, dz) || 1);
          const at = clamp(((a.x + b.x) * .5 - left) / span);
          turn.addColorStop(at, facing > 0
            ? `rgb(130 173 229 / ${facing * .27})` : `rgb(13 7 50 / ${-facing * .49})`);
        }
        cell.turnLight = turn;
      }
      const scale = mountainHeight * center.p ** .87;
      // The foreground shelf stays low beneath the classic mountain silhouettes.
      const foreground = smooth(.40, .88, center.x) * (1 - smooth(.21, .5, center.v));
      cell.rest = scale * (.23 + .66 * center.v + .22 * shade) * (1 - .48 * foreground);
      cell.range = mountainHeight * center.p ** .68 * (.68 + .23 * shade) * (1 - .72 * foreground);
      cell.bevel = width * center.p ** .86 * (.009 + .006 * shade) * center.column;
      for (const pt of cell.rim) {
        const u = 1 - clamp(pt.x);
        const at = u * STATIONS, i = Math.min(STATIONS - 1, Math.floor(at));
        const silhouette = mix(profile[i], profile[i + 1], at - i);
        const ridge = mountainHeight * mix(clamp(pt.x) ** .94, silhouette, .67);
        const drift = bend(u);
        const ground = base + toeDepth * pt.depth + drift * pt.p * .15;
        const rock = mix(ground, base - ridge + drift, .23 + .75 * pt.v);
        pt.ground = mix(rock, ground, .18 + .82 * pt.column);
        const tilt = scale * ((pt.v - center.v) * (.10 + .08 * shade) + (pt.p - center.p) * .10);
        // All neighbours converge onto the same bent ridge surface at the sides.
        // Inwards each joint opens into a nearly level, independently lifted cap.
        pt.rest = mix(rock, ground - cell.rest - tilt, pt.column);
        pt.screenX = width * pt.x;
        pt.capX = mix(pt.screenX, width * center.x, .037 * pt.column);
      }
    }
  }

  drawColumn(cell, signal) {
    const { ctx } = this;
    const { rim, front, shade, center, bevel } = cell;
    const level = localBand(signal.bands, cell.band);
    const pulse = pulseAt(center.p, signal.pulses);
    const energy = clamp(.90 * level ** .87 + .16 * signal.bass + .09 * signal.mid + .24 * signal.beat + .28 * pulse);
    const lift = cell.range * energy;
    let crest = Infinity, foot = -Infinity, capEnd = -Infinity;
    for (const pt of rim) {
      pt.top = pt.rest - lift * pt.column;
      crest = Math.min(crest, pt.top);
      capEnd = Math.max(capEnd, pt.top);
      foot = Math.max(foot, pt.ground);
    }

    const light = energy * center.column, glass = center.column;
    const opacity = .20 + .80 * glass;
    const hueShift = signal.hue || 0;
    const inner = front[0].screenX, outer = front[front.length - 1].screenX;
    const cool = (1 - smooth(.12, .48, center.v)) * (.44 + .40 * shade) * glass;
    const hue = 263 + 54 * glass + shade * 8 - 117 * cool + hueShift;
    const wall = new Path2D();
    for (const pt of front) wall.lineTo(pt.screenX, pt.top + bevel);
    for (let i = front.length - 1; i >= 0; i--) wall.lineTo(front[i].screenX, front[i].ground);
    wall.closePath();

    const body = ctx.createLinearGradient(0, crest, 0, Math.max(crest + 1, foot));
    body.addColorStop(0, `hsl(${hue - 4} 73% ${36 + light * 18}% / ${.84 * opacity})`);
    body.addColorStop(.14, `hsl(${279 - 57 * cool + hueShift} 68% ${20 + light * 13}% / ${.82 * opacity})`);
    body.addColorStop(.59, `hsl(${248 - 21 * cool + hueShift * .7} 59% ${13 + light * 8}% / ${.76 * opacity})`);
    body.addColorStop(1, `hsl(${216 + 20 * shade - 24 * cool + hueShift * .7} 71% ${25 + light * 14}% / ${.86 * opacity})`);
    ctx.fillStyle = body;
    ctx.fill(wall);
    ctx.fillStyle = cell.turnLight;
    ctx.fill(wall);

    // Refracted light pools at a few joints. The windows remain visible behind
    // the entire bank, even where several translucent columns overlap.
    if (cell.catchLight) {
      const joint = cell.joint;
      const radius = Math.max(2, (outer - inner) * (.44 + .34 * light));
      const pool = ctx.createRadialGradient(joint.screenX, joint.ground, 0, joint.screenX, joint.ground, radius);
      pool.addColorStop(0, `hsl(${173 + hueShift * .65} 92% 70% / ${glass * (.47 + .40 * light)})`);
      pool.addColorStop(.28, `hsl(${190 + hueShift * .65} 71% 53% / ${glass * (.18 + .19 * light)})`);
      pool.addColorStop(1, "rgb(74 153 240 / 0)");
      ctx.fillStyle = pool;
      ctx.fill(wall);
      const seam = ctx.createLinearGradient(0, joint.top, 0, joint.ground);
      seam.addColorStop(0, `rgb(236 176 242 / ${glass * .34})`);
      seam.addColorStop(.56, "rgb(142 174 244 / 0)");
      seam.addColorStop(1, `rgb(160 255 245 / ${glass * (.44 + light * .48)})`);
      ctx.strokeStyle = seam;
      ctx.lineWidth = Math.max(.45, this.width * (.00055 + .0013 * center.p));
      ctx.beginPath();
      ctx.moveTo(joint.screenX, joint.top + bevel);
      ctx.lineTo(joint.screenX, joint.ground);
      ctx.stroke();
    }

    const cap = closedPath(rim);
    const sky = ctx.createLinearGradient(inner, crest, Math.max(inner + 1, outer), capEnd);
    const brightness = 27 + glass * 15 + shade * 5 + light * 13;
    sky.addColorStop(0, `hsl(${hue + 15 - 60 * cool} 85% ${brightness + 18}% / ${.97 * opacity})`);
    sky.addColorStop(.46, `hsl(${hue + 2} 70% ${brightness + 2}% / ${.92 * opacity})`);
    sky.addColorStop(1, `hsl(${hue - 32} 57% ${brightness - 7}% / ${.86 * opacity})`);
    ctx.fillStyle = sky;
    ctx.fill(cap);

    const lip = new Path2D();
    for (const pt of front) lip.lineTo(pt.capX, pt.top);
    const bevelFace = new Path2D(lip);
    for (let i = front.length - 1; i >= 0; i--) {
      const pt = front[i];
      bevelFace.lineTo(pt.screenX, pt.top + bevel);
    }
    bevelFace.closePath();
    const reflection = ctx.createLinearGradient(inner, 0, Math.max(inner + 1, outer), 0);
    const glint = (cool > .32 ? 173 : 347) + hueShift;
    reflection.addColorStop(0, `hsl(${glint} 90% 87% / ${glass * (.78 + light * .21)})`);
    reflection.addColorStop(.43, `hsl(${glint} 90% 87% / ${glass * (.40 + light * .30)})`);
    reflection.addColorStop(1, `rgb(147 170 255 / ${glass * (.17 + light * .22)})`);
    ctx.fillStyle = reflection;
    ctx.fill(bevelFace);
    ctx.lineJoin = "round";
    const rimWidth = Math.max(.7, this.width * (.0008 + .0012 * center.p));
    ctx.strokeStyle = reflection;
    ctx.lineWidth = 3.8 * rimWidth;
    ctx.globalAlpha = .19;
    ctx.stroke(lip);
    ctx.globalAlpha = 1;
    ctx.lineWidth = rimWidth;
    ctx.stroke(lip);
  }

  paint(time, signal) {
    const { ctx, layer, width, extent, top } = this;
    const height = this.bottom - top;
    const ratio = Math.min(1.6, window.devicePixelRatio || 1);
    const w = Math.min(1080, Math.max(1, Math.ceil(extent * ratio)));
    const h = Math.min(720, Math.max(1, Math.ceil(height * ratio)));
    if (w !== layer.width) layer.width = w;
    if (h !== layer.height) layer.height = h;
    ctx.resetTransform();
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(w / extent, 0, 0, h / height, 0, -top * h / height);
    for (const cell of this.columns) this.drawColumn(cell, signal);
    const edge = ctx.createLinearGradient(0, 0, width, 0);
    edge.addColorStop(0, "transparent");
    edge.addColorStop(.036, "rgba(255,255,255,.75)");
    edge.addColorStop(COLUMN_START, "rgba(255,255,255,.83)");
    edge.addColorStop(1, "rgba(255,255,255,.83)");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = edge;
    ctx.fillRect(0, top, extent, height);
    ctx.globalCompositeOperation = "source-over";
    this.lastTime = time;
    this.needsRedraw = false;
  }

  draw(ctx, time, signal) {
    if (this.needsRedraw || time - this.lastTime >= FRAME_INTERVAL) this.paint(time, signal);
    ctx.save();
    ctx.translate(this.tip, 0);
    ctx.scale(this.side, 1);
    ctx.drawImage(this.layer, 0, this.top, this.extent, this.bottom - this.top);
    ctx.restore();
  }
}
