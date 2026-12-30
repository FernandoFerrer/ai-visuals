<div align="center">

# AI Visuals

### Experiments for the living screen.

Turn a camera feed into a canvas, let movement ripple through a living field, or let your music light a neon highway and a rainy Tokyo backstreet.

**Five interactive experiences · Live AI segmentation · Music-reactive animation**

[Explore the visuals](#the-visuals) · [Get started](#get-started) · [Configure](#configuration)

</div>

![Aura Flow concept artwork](static/aura-flow-concept.png)

AI Visuals is a collection of real-time visual experiments built for play, performance, and discovery. It combines browser-based graphics with Ultralytics YOLO segmentation, transforming everyday movement and sound into colorful, responsive scenes. Pick an experience, make it your own with live controls, and take it fullscreen.

## The visuals

### ◉ Retro-futuristic Deep Learning Segmentation

See the world through a new lens. Live camera images become fields of colorful AI-detected shapes, with **instance** and **semantic** segmentation modes. Choose a palette and the number of colors, tune the flash intensity and speed, add class labels or a logo, and explore live model telemetry in Nerd Mode.

[Open segmentation](http://127.0.0.1:5000/retro-futuristic-deep-learning-segmentation) · Camera + YOLO

### ⬡ The Hive

Step into a living hexagonal field. Objects detected by the camera disturb the cells around them, creating an evolving landscape of motion and color. Shape the experience with controls for density, interaction, animation, gradient flow, and camera visibility.

[Open The Hive](http://127.0.0.1:5000/the-hive) · Camera + YOLO

### ▰ Synthwave Arcade

Take a sunset drive between slowly shifting wireframe mountains. The inner slopes form terraces of translucent columns, each rising to a different part of the spectrum. Bass sends pulses down the open highway, while mids and treble light up the skyline and sky. Adjust sensitivity, cruise speed, VHS texture, and glitch effects, or enjoy the ambient preview without a microphone.

[Open Synthwave Arcade](http://127.0.0.1:5000/synthwave-arcade) · Microphone optional

### ≋ Aura Flow

Make your presence felt in a fluid field of soft color and shifting wakes. Camera segmentation interacts with the visual while you tune the aura palette, intensity, mask opacity, fluid interaction, and persistence.

[Open Aura Flow](http://127.0.0.1:5000/aura-flow) · Camera + YOLO

### ◇ Neo Tokyo

Take a slow, continuous walk through a winding Tokyo backstreet at night. Modeled plants, stools, and vending machines sit outside ramen bars and izakayas. Bass pulses through paper lanterns and shop windows, mids and highs shift the neon colors, and sharp beats add flicker to digital signs. The wet pavement reflects the changing lights.

Crossing cables and wall bundles frame paper globes, box lanterns, and cool glass lamps. Signs range from small shop plaques to neon towers above the rooftops. Floating lemon, koi, and sakura projections brighten with the music.

Choose **Midnight Drive**, **Electric Sakura**, **Tokyo Noir**, or **Digital Rain**, or let the music select coordinated palettes with smooth transitions. Adjust sensitivity, walking speed, and atmosphere, pause the walk, or enter fullscreen. The ambient walk works without a microphone and in silence. Microphone access starts only with **Enable microphone**; audio is analyzed locally, never recorded or transmitted, and released when leaving the visual.

[Open Neo Tokyo](http://127.0.0.1:5000/neo-tokyo) · Microphone optional · WebGL

## Get started

**You will need:**

- Python 3.12 and [uv](https://docs.astral.sh/uv/getting-started/installation/).
- A modern browser and a camera for the camera-based visuals; a microphone is optional for Synthwave Arcade and Neo Tokyo. Neo Tokyo needs WebGL and browser hardware acceleration.
- An NVIDIA GPU accessible to CUDA for the default camera configuration. CPU inference can be selected explicitly, though it may be slower.

From the project directory, start the app:

```bash
uv run python app.py
```

On Windows, you can instead double-click **`run_app.bat`**. The first run installs the project dependencies; the segmentation model is loaded when the first camera frame is processed and downloaded if it is not already available.

Open **[http://127.0.0.1:5000](http://127.0.0.1:5000)**, choose a visual, and allow camera or microphone access when prompted. Browser media access requires localhost or HTTPS. Use the fullscreen control in each experience to let the visual fill the screen.

Synthwave Arcade and Neo Tokyo can also run with only Flask installed:

```bash
uv run --no-project --with flask python app.py
```

## Configuration

Set these environment variables before starting the app:

| Variable | Default | What it does |
| --- | --- | --- |
| `YOLO_MODEL` | `yolo11n-seg.pt` | Selects an Ultralytics segmentation checkpoint. |
| `YOLO_DEVICE` | `cuda:0` | Selects the inference device, such as `cuda:1` or `cpu`. `auto` also requires CUDA. |
| `YOLO_IMGSZ` | `512` | Sets the inference size. Values are rounded down to a multiple of 32 and limited to 320–1280. Larger sizes can improve detail at the cost of speed. |
| `FLASK_DEBUG` | off | Set to `1`, `true`, or `yes` to enable Flask debug mode and its reloader. |

The Windows launcher defaults `YOLO_IMGSZ` to **384** for faster live segmentation, while respecting a value you have already set. For example, to run on CPU with a 512-pixel inference size in PowerShell:

```powershell
$env:YOLO_DEVICE = "cpu"
$env:YOLO_IMGSZ = "512"
uv run python app.py
```

Camera visuals require CUDA by default and report an error if it is unavailable; they do not silently fall back to CPU. The interface shows the selected GPU and CUDA version before the camera starts. The project configures CUDA 12.1 PyTorch wheels; if your setup cannot access the GPU, check your NVIDIA driver and consult the [PyTorch installation guide](https://pytorch.org/get-started/locally/).

## How it works

The Flask app serves the gallery and handles segmentation requests. For camera visuals, the browser reduces frames to a maximum dimension of 640 pixels and sends them to the local Flask server. YOLO returns mask polygons, which the browser scales and draws into the visual. GPU inference uses FP16; CPU inference uses full precision. Synthwave Arcade and Neo Tokyo share logarithmic frequency analysis using the browser's Web Audio API. Neo Tokyo normalizes and smooths live input with a silence gate, separate attack/release times, and transient detection.

Neo Tokyo uses native WebGL without a rendering library or external CDN. Fifteen street sections are recycled ahead of the camera; geometry buffers, generated facade textures, and materials are reused. A lower-resolution mirrored scene supplies matching wet-pavement reflections, and a final shader adds restrained bloom, rain, and atmosphere. Rendering resolution is capped, hidden tabs suspend animation, reduced-motion settings start the walk paused, and audio and graphics resources are cleaned up on exit. The scene restores after a browser back/forward-cache return or WebGL context restoration.

---

<div align="center"><strong>Make the screen come alive.</strong></div>
