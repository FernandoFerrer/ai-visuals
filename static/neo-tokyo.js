import {
  BEAT_WAVE_SECONDS,
  NeoTokyoWorld,
  PALETTES,
} from "./neo-tokyo-world.js";
import { frequencyRanges } from "./audio-analysis.js";

const byId = (id) => document.getElementById(id);
const canvas = byId("world"),
  stage = byId("stage");
const micButton = byId("microphone"),
  micLevel = byId("micLevel");
const status = byId("walkStatus"),
  pauseButton = byId("pause");
const fullscreenButton = byId("fullscreen");
const paletteInput = byId("palette");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const settings = { sensitivity: 1, speed: 1, atmosphere: 60 };
const signal = { bass: 0, mid: 0, high: 0, energy: 0, beat: 0, waves: [] };
const bands = ["bass", "mid", "high"];
const continuousSignals = [...bands, "energy"];
const BAND_COUNT = 48;
const REGISTER_EDGES = [0, 12, 32, BAND_COUNT];
const ONSET_WEIGHTS = [0.55, 0.38, 0.32];
const clamp = (value) => Math.max(0, Math.min(1, value));
const ease = (value, target, dt, seconds) =>
  value + (target - value) * (1 - Math.exp(-dt / seconds));
let world = null,
  microphone = null,
  observer = null;
let paused = reducedMotion.matches,
  frame = 0,
  lastFrame = null;
let elapsed = 0,
  travel = -0.65;
let palette = 0,
  nextPalette = 0;
let fullscreenFallback = false,
  hudTimer;
let active = true,
  loading = false,
  loadError = "";

function updateStatus() {
  const live = Boolean(microphone?.analyser),
    pending = Boolean(microphone && !live);
  micButton.querySelector("span").textContent = pending
    ? "Cancel request"
    : live
      ? "Disable microphone"
      : "Enable microphone";
  micButton.setAttribute("aria-pressed", String(live));
  micButton.disabled = Boolean(loadError);
  micLevel.hidden = !live || paused;
  byId("sensitivityHint").hidden = live;
  if (!live) micLevel.value = 0;
  status.dataset.state = loadError
    ? "error"
    : paused
      ? "paused"
      : live
        ? "live"
        : "ambient";
  let message = live ? "Live microphone" : "Ambient walk";
  if (live && microphone.quiet) message = "Listening for sound";
  if (pending) message = "Waiting for microphone";
  if (paused) message = live ? "Walk paused · Mic live" : "Walk paused";
  if (loading) message = "Entering the city";
  if (loadError) message = "City unavailable";
  status.textContent = message;
  stage.classList.toggle("is-paused", paused);
  stage.setAttribute("aria-busy", String(loading));
  const label = paused ? "Resume walk" : "Pause walk";
  pauseButton.setAttribute("aria-label", label);
  pauseButton.title = label;
}

function stopMicrophone(message = "") {
  const session = microphone;
  microphone = null;
  for (const name of continuousSignals) signal[name] = 0;
  signal.beat = 0;
  signal.waves.length = 0;
  if (paletteInput.value === "auto") {
    palette = 0;
    world?.setPalette(palette);
    byId("paletteName").textContent = PALETTES[palette].name;
  }
  if (session) {
    session.stream?.getTracks().forEach((track) => track.stop());
    session.source?.disconnect();
    session.analyser?.disconnect();
    if (session.context && session.context.state !== "closed")
      session.context.close().catch(() => {});
  }
  byId("micMessage").textContent = message;
  updateStatus();
  requestFrame();
}

function microphoneError(error) {
  switch (error.name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone access is blocked. The ambient walk continues. Allow access in your browser's site settings to connect audio.";
    case "NotFoundError":
      return "No microphone was found. Connect an input device, then choose Enable microphone. The ambient walk continues.";
    case "NotReadableError":
      return "The microphone is busy or unavailable. Check your input device and try again. The ambient walk continues.";
    default:
      return "Audio could not start. Check your input device and try again. The ambient walk continues.";
  }
}

async function toggleMicrophone() {
  if (microphone) {
    stopMicrophone();
    return;
  }
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  if (
    !window.isSecureContext ||
    !navigator.mediaDevices?.getUserMedia ||
    !AudioEngine
  ) {
    stopMicrophone(
      "Open Neo Tokyo on localhost or HTTPS in a browser with microphone support. The ambient walk is available.",
    );
    return;
  }
  const session = {};
  microphone = session;
  byId("micMessage").textContent = "";
  updateStatus();
  try {
    // AudioContext resume belongs to the click, not the later permission result.
    session.context = new AudioEngine();
    const resumed = session.context.resume();
    const captured = navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      })
      .then((stream) => {
        if (microphone !== session || !active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        session.stream = stream;
        const track = stream.getAudioTracks()[0];
        if (!track || track.readyState === "ended")
          throw new Error("Audio input disconnected");
        track.addEventListener(
          "ended",
          () => {
            if (microphone === session)
              stopMicrophone(
                "Microphone disconnected. The ambient walk continues; reconnect your input to enable audio again.",
              );
          },
          { once: true },
        );
      });
    await Promise.all([resumed, captured]);
    if (microphone !== session || !active) return;
    const analyser = session.context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0;
    session.source = session.context.createMediaStreamSource(session.stream);
    session.source.connect(analyser);
    // Deliberately never connect to the audio destination: no feedback/monitoring.
    session.analyser = analyser;
    session.bins = new Float32Array(analyser.frequencyBinCount);
    session.wave = new Float32Array(analyser.fftSize);
    session.ranges = frequencyRanges(session.context, analyser, BAND_COUNT);
    session.peaks = new Float32Array(BAND_COUNT);
    session.background = new Float32Array(BAND_COUNT).fill(-84);
    session.referenceDb = -53;
    session.volumeDb = -72;
    session.fluxAverage = 0;
    session.previousFlux = 0;
    session.pulse = 0;
    session.lastOnset = -1;
    session.lastSound = elapsed;
    session.musicTime = 0;
    session.quiet = false;
    session.muted = false;
    nextPalette = elapsed;
    updateStatus();
    requestFrame();
  } catch (error) {
    if (microphone === session) stopMicrophone(microphoneError(error));
  }
}

function readSpectrum(session, targets, gate, gainDb, dt) {
  const { bins, ranges, peaks, background } = session;
  let maxPeak = -120;
  for (let i = 0; i < BAND_COUNT; i++) {
    const [start, end] = ranges[i];
    let peak = -120;
    for (let bin = start; bin < end; bin++) peak = Math.max(peak, bins[bin]);
    peaks[i] = peak;
    maxPeak = Math.max(maxPeak, peak);
  }
  const reference = Math.max(-60, Math.min(-22, maxPeak + 3));
  session.referenceDb = ease(
    session.referenceDb,
    reference,
    dt,
    reference > session.referenceDb ? 0.48 : 3.2,
  );

  // Detect new spectral energy inside each register. A kick or snare can add
  // energy to a quiet band even when the loudest note hasn't changed at all.
  const smoothing = 1 - Math.exp(-dt / 0.15);
  let flux = 0;
  for (let register = 0; register < bands.length; register++) {
    const start = REGISTER_EDGES[register],
      end = REGISTER_EDGES[register + 1];
    let strongest = -120,
      maxRise = 0,
      totalRise = 0;
    for (let i = start; i < end; i++) {
      strongest = Math.max(strongest, peaks[i]);
      // Measure the rise in dB before normalization. Even a loud, sustained mix
      // leaves headroom for a new drum hit in one part of the spectrum.
      const db = Math.max(-84, peaks[i]);
      const audible = clamp((db + gainDb + 76) / 22) * gate;
      const rise = clamp((db - background[i] - 1.3) / 16) * audible;
      maxRise = Math.max(maxRise, rise);
      totalRise += rise;
      background[i] += (db - background[i]) * smoothing;
    }
    const accent = 0.69 * maxRise + 0.31 * totalRise / (end - start);
    const sustain = clamp((strongest - session.referenceDb + gainDb + 34) / 34) ** 1.3 * gate;
    targets[bands[register]] = clamp((0.42 * sustain + 0.84 * accent) * settings.sensitivity);
    flux += ONSET_WEIGHTS[register] * accent;
  }
  return flux;
}

function updateSignal(dt) {
  while (
    signal.waves.length &&
    elapsed - signal.waves[0].time >= BEAT_WAVE_SECONDS
  )
    signal.waves.shift();
  const session = microphone?.analyser ? microphone : null;
  const targets = { bass: 0, mid: 0, high: 0, energy: 0, beat: 0 };
  if (session) {
    session.analyser.getFloatFrequencyData(session.bins);
    session.analyser.getFloatTimeDomainData(session.wave);
    let sum = 0;
    for (const sample of session.wave) sum += sample * sample;
    const levelDb = 10 * Math.log10(Math.max(1e-12, sum / session.wave.length));
    const gainDb = 20 * Math.log10(settings.sensitivity);
    const gate = clamp((levelDb + gainDb + 66) / 14);
    const spectralFlux = readSpectrum(session, targets, gate, gainDb, dt);
    const { bass, mid, high } = targets;
    targets.energy =
      0.55 * Math.max(bass, mid, high) + (0.45 * (bass + mid + high)) / 3;
    const volumeRise = clamp((levelDb - session.volumeDb) / 15) * gate;
    session.volumeDb = ease(session.volumeDb, Math.max(-72, levelDb), dt, 0.23);
    const flux = spectralFlux + 0.31 * volumeRise;
    const threshold = Math.max(0.065, 0.035 + session.fluxAverage * 1.42) / Math.sqrt(settings.sensitivity);
    session.fluxAverage = ease(session.fluxAverage, flux, dt, 0.68);
    session.pulse = ease(session.pulse, 0, dt, 0.14);
    if (
      flux > threshold &&
      flux > session.previousFlux + 0.003 &&
      elapsed - session.lastOnset > 0.29
    ) {
      session.pulse = clamp((0.65 + (flux - threshold) * 1.24) * settings.sensitivity);
      session.lastOnset = elapsed;
      signal.waves.push({
        time: elapsed,
        origin: travel,
        strength: session.pulse,
      });
    }
    session.previousFlux = flux;
    targets.beat = session.pulse;

    if (targets.energy > 0.12) {
      session.lastSound = elapsed;
      session.musicTime += dt;
    }
    const quiet = elapsed - session.lastSound > 1.55;
    if (session.quiet !== quiet) {
      session.quiet = quiet;
      updateStatus();
    }
    const level = Math.round(clamp((levelDb + gainDb + 65) / 48) * 40) / 40;
    if (micLevel.value !== level) micLevel.value = level;
    const muted =
      session.context.state != "running" ||
      session.stream.getAudioTracks().every((track) => track.muted);
    if (muted !== session.muted) {
      session.muted = muted;
      byId("micMessage").textContent = muted
        ? "Audio input is suspended. The ambient walk continues; disable and enable the microphone to reconnect."
        : "";
    }
  }
  // The onset envelope already has a release. Send its attack to the lights this frame.
  signal.beat = targets.beat;
  for (const name of continuousSignals) {
    signal[name] = ease(
      signal[name],
      targets[name],
      dt,
      targets[name] > signal[name] ? 0.027 : 0.14,
    );
  }
  if (
    paletteInput.value === "auto" &&
    session?.musicTime > 2.3 &&
    elapsed > nextPalette &&
    signal.energy > 0.12
  ) {
    palette = musicPalette();
    nextPalette = elapsed + 8;
    byId("paletteName").textContent = PALETTES[palette].name;
  }
}

function musicPalette() {
  if (signal.high > Math.max(signal.mid, signal.bass) * 1.12) return 1;
  if (signal.bass > signal.mid * 1.35) return 2;
  if (signal.mid > signal.bass * 1.3) return 3;
  return 0;
}

function requestFrame() {
  if (!frame && world && active && !document.hidden)
    frame = requestAnimationFrame(draw);
}

function draw(now) {
  frame = 0;
  const dt = lastFrame === null ? 0 : Math.min(0.25, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!paused) {
    elapsed += dt;
    travel += Math.min(dt, 0.08) * 0.4 * settings.speed * (reducedMotion.matches ? 0.4 : 1);
    updateSignal(dt);
  }
  const paletteMoving = world.render(
    elapsed,
    travel,
    signal,
    settings,
    palette,
    dt,
    reducedMotion.matches,
  );
  if (!paused || paletteMoving) requestFrame();
}

function setPaused(value) {
  paused = value;
  lastFrame = null;
  updateStatus();
  revealHud();
  requestFrame();
}

for (const name of Object.keys(settings)) {
  const input = byId(name),
    output = byId(`${name}Value`);
  const sync = () => {
    const value = input.valueAsNumber;
    settings[name] = value;
    output.value = name === "atmosphere" ? `${value}%` : `${value.toFixed(1)}×`;
    input.setAttribute("aria-valuetext", output.value);
    input.style.setProperty(
      "--fill",
      `${(100 * (value - input.min)) / (input.max - input.min)}%`,
    );
    requestFrame();
  };
  input.addEventListener("input", sync);
  sync();
}
paletteInput.addEventListener("change", (event) => {
  palette = event.target.value === "auto" ? musicPalette() : Number(event.target.value);
  world?.setPalette(palette);
  nextPalette = elapsed + 1;
  byId("paletteName").textContent = PALETTES[palette].name;
  requestFrame();
});

function revealHud() {
  clearTimeout(hudTimer);
  stage.classList.remove("is-quiet");
  if (stage.classList.contains("is-expanded") && !paused)
    hudTimer = setTimeout(() => stage.classList.add("is-quiet"), 2800);
}
function updateFullscreen() {
  const expanded = document.fullscreenElement === stage || fullscreenFallback;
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
    try {
      await stage.requestFullscreen();
    } catch {
      fullscreenFallback = true;
    }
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
for (const event of ["pointermove", "pointerdown", "focusin"])
  stage.addEventListener(event, revealHud);
micButton.addEventListener("click", toggleMicrophone);
pauseButton.addEventListener("click", () => setPaused(!paused));
reducedMotion.addEventListener("change", (event) => {
  if (event.matches) setPaused(true);
});

function suspendFrames() {
  cancelAnimationFrame(frame);
  frame = 0;
  lastFrame = null;
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) suspendFrames();
  else requestFrame();
});
function dispose() {
  active = false;
  suspendFrames();
  clearTimeout(hudTimer);
  observer?.disconnect();
  observer = null;
  stopMicrophone();
  world?.destroy();
  world = null;
}
window.addEventListener("pagehide", dispose);
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    active = true;
    loadError = "";
    start();
  }
});
canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  dispose();
  loadError =
    "The graphics context was interrupted. Waiting for the browser to restore it.";
  byId("micMessage").textContent = loadError;
  updateStatus();
});
canvas.addEventListener("webglcontextrestored", () => {
  active = true;
  loadError = "";
  start();
});

async function start() {
  if (loading) return;
  loading = true;
  loadError = "";
  updateStatus();
  let scene;
  try {
    scene = new NeoTokyoWorld(canvas);
    // Keep ownership during loading so navigation can dispose partially loaded resources.
    world = scene;
    await scene.load();
    if (!active || scene.disposed) return;
    scene.setPalette(palette);
    observer = new ResizeObserver(() => {
      scene.resize();
      requestFrame();
    });
    observer.observe(canvas);
    byId("micMessage").textContent = "";
    requestFrame();
  } catch (error) {
    if (!active || scene?.disposed) return;
    scene?.destroy();
    world = null;
    loadError =
      error.message || "The city could not load. Reload the page to try again.";
    byId("micMessage").textContent = loadError;
    console.error(error);
  } finally {
    loading = false;
    updateStatus();
    if (active && scene?.disposed && !world && !loadError) start();
  }
}
start();
