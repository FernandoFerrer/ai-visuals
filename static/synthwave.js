import { BAND_COUNT, SynthwaveWorld } from "./synthwave-world.js";

const byId = (id) => document.getElementById(id);
const canvas = byId("world");
const stage = byId("stage");
const micButton = byId("microphone");
const micLevel = byId("micLevel");
const tapeStatus = byId("tapeStatus");
const timecode = byId("timecode");
const pauseButton = byId("pause");
const fullscreenButton = byId("fullscreen");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const signal = {
  bands: new Float32Array(BAND_COUNT), bass: 0, mid: 0, high: 0, beat: 0, terrain: .4, hue: 0, pulses: [],
};
const settings = { sensitivity: 1, speed: 1, texture: 55, glitch: 15 };
let microphone = null;
let world = null;
let paused = reducedMotion.matches;
let frame = 0;
let lastFrame = null;
let elapsed = 0;
let travel = 0;
let bassAverage = 0;
let previousOnset = 0;
let lastSecond = -1;

function updateStatus() {
  const live = Boolean(microphone?.analyser);
  const pending = microphone && !live;
  micButton.querySelector("span").textContent = pending ? "Cancel request" : live ? "Disable microphone" : "Enable microphone";
  micButton.setAttribute("aria-pressed", String(live));
  micLevel.hidden = !live || paused;
  if (!live) micLevel.value = 0;
  tapeStatus.dataset.state = paused ? "paused" : live ? "live" : "preview";
  if (pending) tapeStatus.textContent = "Waiting for mic";
  else if (paused) tapeStatus.textContent = live ? "Paused · Mic live" : "Paused preview";
  else tapeStatus.textContent = live ? "Live microphone" : "Ambient preview";
  const label = paused ? "Resume visuals" : "Pause visuals";
  pauseButton.setAttribute("aria-label", label);
  pauseButton.title = label;
  stage.classList.toggle("is-paused", paused);
}

function stopMicrophone(message = "") {
  const session = microphone;
  microphone = null;
  if (session) {
    session.stream?.getTracks().forEach((track) => track.stop());
    session.source?.disconnect();
    session.analyser?.disconnect();
    if (session.context && session.context.state !== "closed") session.context.close().catch(() => {});
    signal.pulses.length = 0;
  }
  byId("micMessage").textContent = message;
  updateStatus();
}

function microphoneError(error) {
  switch (error.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone access is blocked. Allow it in your browser’s site settings, then enable the microphone again.";
    case "NotFoundError":
      return "Connect a microphone, then choose Enable microphone again.";
    case "NotReadableError":
      return "The microphone is busy or unavailable. Check your input device and try again.";
    default:
      return "The microphone could not start. Check your input device and try again.";
  }
}

function frequencyRanges(context, analyser) {
  const hzPerBin = context.sampleRate / analyser.fftSize;
  const upperHz = Math.min(15000, context.sampleRate * .48);
  const edge = (i) => Math.round(40 * (upperHz / 40) ** (i / BAND_COUNT) / hzPerBin);
  return Array.from({ length: BAND_COUNT }, (_, i) => {
    const first = Math.max(1, edge(i));
    const end = Math.min(analyser.frequencyBinCount, Math.max(first + 1, edge(i + 1)));
    return [first, end];
  });
}

async function toggleMicrophone() {
  if (microphone) {
    stopMicrophone();
    return;
  }
  if (!window.isSecureContext) {
    stopMicrophone("Open this visualizer on localhost or HTTPS to enable the microphone.");
    return;
  }
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (!navigator.mediaDevices?.getUserMedia || !AudioEngine) {
    stopMicrophone("This browser does not support microphone analysis. Ambient preview is available.");
    return;
  }
  const session = {};
  microphone = session;
  byId("micMessage").textContent = "";
  updateStatus();
  try {
    session.context = new AudioEngine();
    // Resume inside the user gesture. A cancelled permission prompt can still resolve later.
    const resumed = session.context.resume();
    const captured = navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    }).then((stream) => {
      if (microphone !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      session.stream = stream;
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === "ended") throw new Error("Audio input disconnected");
      track.addEventListener("ended", () => {
        if (microphone === session) stopMicrophone("Microphone disconnected. Reconnect it to use live audio again.");
      }, { once: true });
    });
    await Promise.all([resumed, captured]);
    if (microphone !== session) return;
    const analyser = session.context.createAnalyser();
    analyser.fftSize = 4096;
    analyser.minDecibels = -88;
    analyser.maxDecibels = -28;
    analyser.smoothingTimeConstant = .24;
    session.source = session.context.createMediaStreamSource(session.stream);
    session.source.connect(analyser);
    session.analyser = analyser;
    session.bins = new Uint8Array(analyser.frequencyBinCount);
    session.ranges = frequencyRanges(session.context, analyser);
    session.level = 0;
    signal.bands.fill(0);
    signal.pulses.length = 0;
    signal.beat = bassAverage = previousOnset = 0;
    updateStatus();
    requestFrame();
  } catch (error) {
    if (microphone === session) stopMicrophone(microphoneError(error));
  }
}

function bandLevel(bins, first, end) {
  let peak = 0;
  let total = 0;
  for (let bin = first; bin < end; bin++) {
    peak = Math.max(peak, bins[bin]);
    total += bins[bin];
  }
  // Keep a narrow overtone visible even in the wider logarithmic treble bands.
  const strength = (.86 * peak + .14 * total / (end - first)) / 255;
  return (Math.max(0, strength - .14) / .86) ** 1.05;
}

function registerLevel(first, end) {
  let peak = 0;
  let total = 0;
  for (let i = first; i < end; i++) {
    peak = Math.max(peak, signal.bands[i]);
    total += signal.bands[i];
  }
  return .67 * peak + .33 * total / (end - first);
}

function updateSignal(dt) {
  const live = microphone?.analyser;
  if (live) live.getByteFrequencyData(microphone.bins);
  const attack = 1 - Math.exp(-dt / .03);
  const release = 1 - Math.exp(-dt / .24);
  const previewKick = Math.exp(-(elapsed % .64) / .115);
  const previewOffbeat = Math.exp(-((elapsed + .32) % .64) / .10);
  let inputPeak = 0;
  let spectralEnergy = 0;
  let spectralWeight = 0;
  for (let i = 0; i < BAND_COUNT; i++) {
    let value;
    if (live) {
      const [first, end] = microphone.ranges[i];
      value = bandLevel(microphone.bins, first, end);
      inputPeak = Math.max(inputPeak, value);
    } else {
      // The silent preview animates the scenery until a real input is connected.
      value = .14 + .15 * (.5 + .5 * Math.sin(i * .44 + elapsed * 1.6))
        + .71 * previewKick * Math.exp(-i / 9)
        + .55 * previewOffbeat * (.5 + .5 * Math.sin(i * .24 - elapsed * 2.1)) * (i / (BAND_COUNT - 1));
    }
    const target = Math.min(1, Math.max(0, value * settings.sensitivity));
    const current = signal.bands[i];
    signal.bands[i] += (target - current) * (target > current ? attack : release);
    const energy = signal.bands[i] ** 2;
    spectralEnergy += energy;
    spectralWeight += energy * i / (BAND_COUNT - 1);
  }
  if (live) {
    const level = microphone.level;
    microphone.level += (inputPeak - level) * (inputPeak > level ? attack : release);
    const displayedLevel = Math.round(microphone.level * 40) / 40;
    if (micLevel.value !== displayedLevel) micLevel.value = displayedLevel;
  }
  signal.bass = registerLevel(0, 12);
  signal.mid = registerLevel(12, 34);
  signal.high = registerLevel(34, BAND_COUNT);
  // Timbre gently moves the glass between warmer rose and cooler cyan/violet.
  const hue = spectralEnergy > .015 ? 14 * (1 - 2 * spectralWeight / spectralEnergy) : 0;
  signal.hue += (hue - signal.hue) * (1 - Math.exp(-dt / 1.15));
  signal.terrain += (signal.bass - signal.terrain) * (1 - Math.exp(-dt / 5.5));
  bassAverage += (signal.bass - bassAverage) * (1 - Math.exp(-dt / .68));
  const attackAboveAverage = Math.max(0, signal.bass - bassAverage - .026);
  const onset = 1 - Math.exp(-attackAboveAverage * 5);
  signal.beat = Math.max(onset, signal.beat * Math.exp(-dt / .22));
  const { pulses } = signal;
  const latest = pulses.at(-1);
  if (onset > .24 && previousOnset <= .24 && (!latest || elapsed - latest.time > .20)) {
    pulses.push({ time: elapsed, strength: .50 + .50 * onset, progress: 0 });
  }
  previousOnset = onset;
  for (const pulse of pulses) pulse.progress = (elapsed - pulse.time) / 1.05;
  while (pulses[0]?.progress >= 1) pulses.shift();
}

function requestFrame() {
  if (!frame && world && !document.hidden) frame = requestAnimationFrame(draw);
}

function draw(now) {
  frame = 0;
  const dt = lastFrame === null ? 0 : Math.min(.12, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!paused) {
    elapsed += dt;
    updateSignal(dt);
    const motion = reducedMotion.matches ? .35 : 1;
    travel += dt * settings.speed * motion * (.72 + signal.bass * .95 + signal.beat * 1.4);
  }
  world.render(elapsed, travel, signal, settings.texture / 100, settings.glitch / 100);
  const second = Math.floor(elapsed);
  if (second !== lastSecond) {
    const parts = [Math.floor(second / 3600), Math.floor(second / 60) % 60, second % 60];
    timecode.textContent = parts.map((part) => String(part).padStart(2, "0")).join(":");
    lastSecond = second;
  }
  if (!paused) requestFrame();
}

function setPaused(value) {
  paused = value;
  lastFrame = null;
  updateStatus();
  revealHud();
  requestFrame();
}

for (const name of Object.keys(settings)) {
  const input = byId(name);
  const output = byId(`${name}Value`);
  const sync = (event) => {
    const value = input.valueAsNumber;
    settings[name] = value;
    output.value = name === "texture" || name === "glitch" ? `${value}%` : `${value.toFixed(1)}×`;
    if (name === "glitch" && world && event) world.previewGlitchUntil = elapsed + .3;
    input.setAttribute("aria-valuetext", output.value);
    input.style.setProperty("--fill", `${100 * (value - input.min) / (input.max - input.min)}%`);
    requestFrame();
  };
  input.addEventListener("input", sync);
  sync();
}

let fullscreenFallback = false;
let hudTimer;
function revealHud() {
  clearTimeout(hudTimer);
  stage.classList.remove("is-quiet");
  if (stage.classList.contains("is-expanded") && !paused) {
    hudTimer = setTimeout(() => stage.classList.add("is-quiet"), 2800);
  }
}

function updateFullscreen() {
  const expanded = Boolean(document.fullscreenElement === stage || fullscreenFallback);
  stage.classList.toggle("is-expanded", expanded);
  const label = expanded ? "Exit fullscreen" : "Enter fullscreen";
  fullscreenButton.setAttribute("aria-label", label);
  fullscreenButton.title = label;
  revealHud();
}

fullscreenButton.addEventListener("click", async () => {
  if (document.fullscreenElement === stage) await document.exitFullscreen();
  else if (fullscreenFallback) fullscreenFallback = false;
  else if (document.fullscreenEnabled && stage.requestFullscreen) {
    try { await stage.requestFullscreen(); }
    catch { fullscreenFallback = true; }
  } else fullscreenFallback = true;
  updateFullscreen();
});
document.addEventListener("fullscreenchange", updateFullscreen);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && fullscreenFallback) {
    fullscreenFallback = false;
    updateFullscreen();
  }
});
stage.addEventListener("pointermove", revealHud);
stage.addEventListener("pointerdown", revealHud);
stage.addEventListener("focusin", revealHud);
micButton.addEventListener("click", toggleMicrophone);
pauseButton.addEventListener("click", () => setPaused(!paused));
reducedMotion.addEventListener("change", (event) => { if (event.matches) setPaused(true); });

function suspendFrames() {
  cancelAnimationFrame(frame);
  frame = 0;
  lastFrame = null;
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) suspendFrames();
  else requestFrame();
});
window.addEventListener("pagehide", () => {
  suspendFrames();
  clearTimeout(hudTimer);
  stopMicrophone();
});
window.addEventListener("pageshow", requestFrame);

async function start() {
  updateStatus();
  try {
    const scene = new SynthwaveWorld(canvas);
    await scene.load();
    world = scene;
    const observer = new ResizeObserver(() => {
      world.resize();
      requestFrame();
    });
    observer.observe(canvas);
    updateSignal(1);
    requestFrame();
  } catch (error) {
    stopMicrophone("The visualizer could not load. Reload the page to try again.");
    console.error(error);
  }
}
start();
