const $ = (id) => document.getElementById(id);
const stage = $("stage"), camera = $("camera"), capture = $("capture"), auraCanvas = $("auraCanvas");
const aura = auraCanvas.getContext("2d"), captureContext = capture.getContext("2d");
const fluid = window.AuraFluid;
const CAPTURE_MAX_DIMENSION = 640;
const RENDER_MAX_DIMENSION = 1440;
const MASK_RASTER_SCALE = .5;
const PALETTES = {
  seaglass: ["#7FCFC2", "#A7A1C6", "#D7A0AA", "#D6B57A"],
  dusk: ["#A7A1C6", "#D7A0AA", "#7FCFC2", "#D6B57A"],
  amber: ["#D6B57A", "#D7A0AA", "#A7A1C6", "#7FCFC2"],
};
let active = false, processing = false, tracks = [], nextTrackId = 1;
let frameWidth = 0, frameHeight = 0;
let projection, lastAmbient = 0, lastFrameTime, maskDrawn = false;

function controls() {
  return {
    colors: PALETTES[$("palette").value],
    intensity: +$("auraIntensity").value / 100,
    maskOpacity: +$("maskOpacity").value / 100,
    interaction: +$("interaction").value / 100,
    persistence: +$("persistence").value / 100,
    maxSegments: +$("maxSegments").value,
  };
}

function hexColor(hex) {
  return { r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) };
}

function fluidColor(hex) {
  const color = hexColor(hex);
  return { r: color.r / 255 * 1.1, g: color.g / 255 * 1.1, b: color.b / 255 * 1.1 };
}

function fitStage() {
  const bounds = stage.getBoundingClientRect();
  const scale = Math.min(window.devicePixelRatio || 1, 1.25, RENDER_MAX_DIMENSION / Math.max(bounds.width, bounds.height));
  const width = Math.max(1, Math.round(bounds.width * scale));
  const height = Math.max(1, Math.round(bounds.height * scale));
  if (auraCanvas.width !== width || auraCanvas.height !== height) {
    auraCanvas.width = width;
    auraCanvas.height = height;
    maskDrawn = false;
  }
  fluid?.resize(width, height);
  fitMask();
}

function fitMask() {
  if (!frameWidth || !frameHeight) return;
  const { width, height } = auraCanvas;
  const scale = Math.max(width / frameWidth, height / frameHeight);
  projection = { scale, x: (width - frameWidth * scale) / 2, y: (height - frameHeight * scale) / 2 };
}

function smoothContour(points, spacing) {
  const samples = [points[0]];
  let nextSample = spacing;
  for (let index = 0; index < points.length; index++) {
    const [x, y] = points[index];
    const [nextX, nextY] = points[(index + 1) % points.length];
    const dx = nextX - x, dy = nextY - y;
    const length = Math.hypot(dx, dy);
    for (; nextSample < length; nextSample += spacing) {
      samples.push([x + dx * nextSample / length, y + dy * nextSample / length]);
    }
    nextSample -= length;
  }
  const contour = samples.length >= 3 ? samples : points;
  const path = new Path2D();
  const [firstX, firstY] = contour[0];
  const [lastX, lastY] = contour.at(-1);
  path.moveTo((firstX + lastX) / 2, (firstY + lastY) / 2);
  for (let index = 0; index < contour.length; index++) {
    const [x, y] = contour[index];
    const [nextX, nextY] = contour[(index + 1) % contour.length];
    path.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
  }
  path.closePath();
  return path;
}

function objectFromMask({ points, class_id: classId }) {
  let signedArea = 0, x = 0, y = 0;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let index = 0; index < points.length; index++) {
    const [x1, y1] = points[index], [x2, y2] = points[(index + 1) % points.length];
    const cross = x1 * y2 - x2 * y1;
    signedArea += cross; x += (x1 + x2) * cross; y += (y1 + y2) * cross;
    left = Math.min(left, x1); right = Math.max(right, x1);
    top = Math.min(top, y1); bottom = Math.max(bottom, y1);
  }
  const area = Math.abs(signedArea) / 2;
  if (area < .001) return null;
  const size = Math.sqrt(area);
  const radius = Math.min(.30, .07 + size / Math.min(frameWidth, frameHeight) * .18);
  const glowWidth = Math.max(8, Math.min(24, size * .14));
  const path = smoothContour(points, glowWidth * .36);
  return { path, left, top, right, bottom, glowWidth, x: x / (3 * signedArea), y: y / (3 * signedArea), radius, classId };
}

function updateTracks({ width, height, masks }) {
  if (frameWidth !== width || frameHeight !== height) {
    frameWidth = width;
    frameHeight = height;
    tracks = [];
    fitMask();
  }
  const now = performance.now();
  const remaining = new Set(tracks.filter((track) => now - track.lastSeen < 1600));
  const objects = masks.filter((mask) => mask.points.length >= 3).map(objectFromMask).filter(Boolean);
  for (const object of objects) {
    let match = null, nearest = Math.min(frameWidth, frameHeight) * .24;
    for (const track of remaining) {
      const distance = Math.hypot(track.targetX - object.x, track.targetY - object.y);
      if (distance < nearest && (track.classId === object.classId || distance < nearest * .58)) { nearest = distance; match = track; }
    }
    if (!match) {
      match = { id: nextTrackId++, x: object.x, y: object.y, radius: object.radius, vx: 0, vy: 0, opacity: 0, lastSplat: 0 };
      tracks.push(match);
    } else {
      const elapsed = Math.max(.08, (now - match.lastSeen) / 1000);
      const observedX = (object.x - match.targetX) / elapsed, observedY = (object.y - match.targetY) / elapsed;
      match.vx += (observedX - match.vx) * .32;
      match.vy += (observedY - match.vy) * .32;
    }
    remaining.delete(match);
    match.targetX = object.x; match.targetY = object.y; match.mask = object;
    match.targetRadius = object.radius; match.classId = object.classId;
    match.lastSeen = now;
    paintAura(match);
  }
  $("status").textContent = objects.length ? `${objects.length} presence${objects.length === 1 ? "" : "s"} shaping the field` : "The field is at rest";
}

// Cache the feathered mask in camera space. The animation loop only composites it.
function paintAura(track) {
  if (!track.sprite) track.sprite = document.createElement("canvas").getContext("2d");
  const sprite = track.sprite;
  const { path, left, top, right, bottom, glowWidth } = track.mask;
  const padding = glowWidth * 2.5;
  const scale = MASK_RASTER_SCALE;
  track.spriteX = left - padding;
  track.spriteY = top - padding;
  // Round the backing size to avoid reallocating it for small contour changes.
  const width = Math.ceil((right - left + padding * 2) * scale / 16) * 16;
  const height = Math.ceil((bottom - top + padding * 2) * scale / 16) * 16;
  if (sprite.canvas.width !== width || sprite.canvas.height !== height) {
    sprite.canvas.width = width;
    sprite.canvas.height = height;
  } else {
    sprite.resetTransform();
    sprite.clearRect(0, 0, width, height);
  }
  sprite.setTransform(scale, 0, 0, scale, -track.spriteX * scale, -track.spriteY * scale);
  if (cfg.maskOpacity > 0) {
    sprite.globalAlpha = cfg.maskOpacity;
    sprite.filter = `blur(${Math.max(.8, glowWidth * scale * .15)}px)`;
    sprite.fillStyle = "#05070a";
    sprite.fill(path);
  }

  const colorIndex = (track.id - 1) % cfg.colors.length;
  const color = cfg.colors[colorIndex], accent = cfg.colors[(colorIndex + 1) % cfg.colors.length];
  const gradient = sprite.createLinearGradient(left, top, right, bottom);
  gradient.addColorStop(0, color);
  gradient.addColorStop(.4, color + "9c");
  gradient.addColorStop(.72, accent + "ce");
  gradient.addColorStop(1, color + "af");
  sprite.globalAlpha = .35 + cfg.intensity * 2.5;
  sprite.filter = `blur(${glowWidth * scale * .5}px)`;
  sprite.strokeStyle = gradient;
  sprite.lineWidth = glowWidth;
  sprite.lineJoin = "round";
  sprite.stroke(path);
}

function drawAura(track) {
  const { x, y, scale } = projection;
  aura.setTransform(scale, 0, 0, scale, x + (track.x - track.targetX) * scale, y + (track.y - track.targetY) * scale);
  aura.globalAlpha = track.opacity;
  const { canvas } = track.sprite;
  aura.drawImage(canvas, track.spriteX, track.spriteY, canvas.width / MASK_RASTER_SCALE, canvas.height / MASK_RASTER_SCALE);
}

function injectFluid(track, now, cfg) {
  const speed = Math.hypot(track.vx, track.vy);
  if (speed < 10 || now - track.lastSplat < 86) return;
  const color = fluidColor(cfg.colors[(track.id - 1) % cfg.colors.length]);
  const force = Math.min(720, speed * (1.5 + cfg.interaction * 3.8));
  const directionX = track.vx / speed, directionY = track.vy / speed;
  const x = Math.max(0, Math.min(1, (track.x * projection.scale + projection.x) / auraCanvas.width));
  const y = Math.max(0, Math.min(1, 1 - (track.y * projection.scale + projection.y) / auraCanvas.height));
  fluid.splat(x, y, directionX * force, -directionY * force, color, track.radius * (.7 + cfg.interaction * .6));
  if (speed > 170) {
    const leadingX = Math.max(0, Math.min(1, x + directionX * track.radius * .42)), leadingY = Math.max(0, Math.min(1, y - directionY * track.radius * .42));
    fluid.splat(leadingX, leadingY, directionX * force * .32, -directionY * force * .32, color, track.radius * .58);
  }
  track.lastSplat = now;
}

function seedAmbient(now, cfg) {
  if (lastAmbient && now - lastAmbient < 9000) return;
  const phase = now * .00006;
  [[.27, .42], [.68, .58], [.46, .24]].forEach(([x, y], index) => {
    const color = fluidColor(cfg.colors[index]);
    fluid.splat(x + Math.sin(phase + index) * .04, y + Math.cos(phase + index * 1.7) * .03, 18 * Math.cos(phase + index), 12 * Math.sin(phase + index), color, .13);
  });
  lastAmbient = now;
}

let cfg;

function refreshControls() {
  const previous = cfg;
  cfg = controls();
  if (previous && (previous.maskOpacity !== cfg.maskOpacity || previous.intensity !== cfg.intensity || previous.colors !== cfg.colors)) {
    tracks.forEach(paintAura);
  }
  fluid?.configure({ DENSITY_DISSIPATION: .975 + cfg.persistence * .024 });
}

function render(now) {
  const elapsedFrames = Math.min((now - (lastFrameTime ?? now)) / (1000 / 60), 3);
  lastFrameTime = now;
  if (maskDrawn) {
    aura.resetTransform();
    aura.clearRect(0, 0, auraCanvas.width, auraCanvas.height);
    maskDrawn = false;
  }
  const opacityEasing = 1 - .93 ** elapsedFrames;
  for (const track of tracks) {
    const age = now - track.lastSeen;
    const easing = 1 - (age > 220 ? .945 : .82) ** elapsedFrames;
    track.x += (track.targetX - track.x) * easing; track.y += (track.targetY - track.y) * easing;
    track.radius += (track.targetRadius - track.radius) * easing;
    track.opacity += ((age > 1100 ? 0 : 1) - track.opacity) * opacityEasing;
    drawAura(track);
    maskDrawn = true;
    if (fluid && age < 450) injectFluid(track, now, cfg);
  }
  if (tracks.length) tracks = tracks.filter((track) => now - track.lastSeen < 1800 || track.opacity > .02);
  if (fluid) {
    seedAmbient(now, cfg);
    fluid.update(now);
  }
  requestAnimationFrame(render);
}

async function loadDeviceStatus() {
  try {
    const response = await fetch("/gpu-status"), data = await response.json();
    if (!response.ok || !data.accelerated) throw Error(data.error || data.message || "GPU acceleration is unavailable.");
    $("deviceStatus").textContent = `GPU active: ${data.name} (${data.device}, CUDA ${data.cuda_version})`; $("deviceStatus").className = "device-status active";
  } catch (error) {
    $("deviceStatus").textContent = `GPU unavailable: ${error.message}`; $("deviceStatus").className = "device-status unavailable"; $("startCamera").disabled = true;
  }
}

async function infer() {
  if (!active || processing || !camera.videoWidth) return;
  processing = true;
  try {
    const scale = Math.min(1, CAPTURE_MAX_DIMENSION / Math.max(camera.videoWidth, camera.videoHeight));
    const width = Math.round(camera.videoWidth * scale), height = Math.round(camera.videoHeight * scale);
    if (capture.width !== width || capture.height !== height) {
      capture.width = width;
      capture.height = height;
    }
    captureContext.drawImage(camera, 0, 0, width, height);
    const response = await fetch("/segment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image: capture.toDataURL("image/jpeg", .72), mode: "instance", max_segments: cfg.maxSegments }) });
    const data = await response.json(); if (!response.ok) throw Error(data.error);
    updateTracks(data);
  } catch (error) { $("status").textContent = `Segmentation unavailable: ${error.message}`; }
  processing = false; setTimeout(infer, 0);
}

$("startCamera").onclick = async () => {
  if (!navigator.mediaDevices?.getUserMedia) { $("status").textContent = "Camera requires HTTPS or http://localhost."; return; }
  try {
    camera.srcObject = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); await camera.play();
    active = true; $("emptyState").style.display = "none"; $("startCamera").textContent = "Camera running"; $("startCamera").disabled = true; $("status").textContent = "Listening to the field…"; infer();
  } catch (error) {
    const messages = { NotAllowedError: "Camera permission was blocked. Allow it in your browser's site settings, then reload.", NotFoundError: "No camera was found. Connect or enable one, then try again.", NotReadableError: "Your camera is in use by another application. Close it and try again.", SecurityError: "Camera requires HTTPS or http://localhost (not a local IP address)." };
    $("status").textContent = messages[error.name] || `Camera error: ${error.message}`;
  }
};

for (const id of ["auraIntensity", "maskOpacity", "interaction", "persistence", "maxSegments"]) {
  $(id).oninput = (event) => {
    $(`${id}Value`).textContent = id === "maxSegments" ? event.target.value : `${event.target.value}%`;
    refreshControls();
  };
}
$("palette").onchange = refreshControls;
const mirror = $("mirrorVisuals");
function updateMirror() {
  stage.classList.toggle("is-mirrored", mirror.checked);
}
mirror.onchange = updateMirror;
$("fullscreen").onclick = () => document.fullscreenElement === stage ? document.exitFullscreen() : stage.requestFullscreen?.();
new ResizeObserver(fitStage).observe(stage);
window.addEventListener("resize", fitStage);
refreshControls();
updateMirror();
fitStage();
requestAnimationFrame(render);
loadDeviceStatus();
