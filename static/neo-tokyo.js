import { NeoTokyoWorld, PALETTES } from "./neo-tokyo-world.js";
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
const signal = { bass: 0, mid: 0, high: 0, energy: 0, beat: 0 };
const bands = ["bass", "mid", "high"];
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
  travel = 0;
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
  if (session) {
    session.stream?.getTracks().forEach((track) => track.stop());
    session.source?.disconnect();
    session.analyser?.disconnect();
    if (session.context && session.context.state !== "closed")
      session.context.close().catch(() => {});
  }
  byId("micMessage").textContent = message;
  updateStatus();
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
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.14;
    session.source = session.context.createMediaStreamSource(session.stream);
    session.source.connect(analyser);
    // Deliberately never connect to the audio destination: no feedback/monitoring.
    session.analyser = analyser;
    session.bins = new Float32Array(analyser.frequencyBinCount);
    session.wave = new Float32Array(analyser.fftSize);
    const ranges = frequencyRanges(session.context, analyser, 48);
    session.ranges = [
      [ranges[0][0], ranges[11][1]], // 40 to about 175 Hz
      [ranges[12][0], ranges[31][1]], // 175 Hz to about 2 kHz
      [ranges[32][0], ranges[47][1]],
    ];
    session.referenceDb = -53;
    session.beatAverage = 0;
    session.previousDrive = 0;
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

function updateSignal(dt) {
  const session = microphone?.analyser ? microphone : null;
  const targets = { bass: 0, mid: 0, high: 0, energy: 0, beat: 0 };
  if (session) {
    session.analyser.getFloatFrequencyData(session.bins);
    session.analyser.getFloatTimeDomainData(session.wave);
    let sum = 0;
    for (const sample of session.wave) sum += sample * sample;
    const levelDb = 10 * Math.log10(Math.max(1e-12, sum / session.wave.length));
    const gainDb = 12 * Math.log10(settings.sensitivity);
    const gate = clamp((levelDb + gainDb + 66) / 16);
    // Float dB bins preserve quiet signals that fall below a byte analyzer's range.
    const peaks = session.ranges.map(([start, end]) => {
      let peak = -120;
      for (let bin = start; bin < end; bin++)
        peak = Math.max(peak, session.bins[bin]);
      return peak;
    });
    const reference = Math.max(-60, Math.min(-22, Math.max(...peaks) + 3));
    session.referenceDb = ease(
      session.referenceDb,
      reference,
      dt,
      reference > session.referenceDb ? 0.48 : 3.2,
    );
    bands.forEach((name, i) => {
      targets[name] =
        clamp((peaks[i] - session.referenceDb + gainDb + 36) / 36) ** 1.3 *
        gate;
    });
    const { bass, mid, high } = targets;
    targets.energy =
      0.55 * Math.max(bass, mid, high) + (0.45 * (bass + mid + high)) / 3;
    const drive = 0.53 * bass + 0.27 * mid + 0.2 * high;
    const onset = drive - session.beatAverage;
    session.beatAverage = ease(session.beatAverage, drive, dt, 0.6);
    session.pulse = ease(session.pulse, 0, dt, 0.135);
    if (
      onset > 0.085 &&
      drive - session.previousDrive > 0.008 &&
      elapsed - session.lastOnset > 0.27
    ) {
      session.pulse = clamp(0.3 + onset * 2.3);
      session.lastOnset = elapsed;
    }
    session.previousDrive = drive;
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
    const level = Math.round(clamp((levelDb + 65) / 42) * 40) / 40;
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
  for (const name of Object.keys(targets)) {
    const attack = name === "beat" ? 0.038 : 0.08;
    const release = name === "beat" ? 0.12 : 0.31;
    signal[name] = ease(
      signal[name],
      targets[name],
      dt,
      targets[name] > signal[name] ? attack : release,
    );
  }
  if (
    paletteInput.value === "auto" &&
    session?.musicTime > 2.3 &&
    elapsed > nextPalette &&
    signal.energy > 0.12
  ) {
    const candidate =
      signal.high > Math.max(signal.mid, signal.bass) * 1.12
        ? 1
        : signal.bass > signal.mid * 1.35
          ? 2
          : signal.mid > signal.bass * 1.3
            ? 3
            : 0;
    palette = candidate;
    nextPalette = elapsed + 8;
    byId("paletteName").textContent = PALETTES[palette].name;
  }
}

function requestFrame() {
  if (!frame && world && active && !document.hidden)
    frame = requestAnimationFrame(draw);
}

function draw(now) {
  frame = 0;
  const dt = lastFrame === null ? 0 : Math.min(0.08, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!paused) {
    elapsed += dt;
    travel += dt * 0.4 * settings.speed * (reducedMotion.matches ? 0.4 : 1);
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
  if (event.target.value !== "auto") palette = Number(event.target.value);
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
