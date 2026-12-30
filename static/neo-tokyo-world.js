import { Geometry, makeSection, SECTION_LENGTH } from "./neo-tokyo-street.js";
import { makeSignAtlas } from "./neo-tokyo-signs.js";

// A bounded, textured street renderer. Both the street and its reflection use
// the same geometry and lighting; no camera images or audio leave the browser.
export const PALETTES = [
  {
    name: "Midnight Drive",
    colors: ["#080C24", "#182E81", "#0088CB", "#00E5D8", "#B454E8"],
  },
  {
    name: "Electric Sakura",
    colors: ["#190B26", "#812275", "#FF349A", "#FF86CE", "#7858FF"],
  },
  {
    name: "Tokyo Noir",
    colors: ["#101820", "#63312B", "#D14632", "#FFAA51", "#FFE0A0"],
  },
  {
    name: "Digital Rain",
    colors: ["#071B19", "#004B45", "#009D80", "#00FFAA", "#B0FFDE"],
  },
];

const SECTION_COUNT = 15;
const STRIDE = 10;
const rgb = (hex) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const STREET_BEND = `
float streetCenter(float z) {
  return 1.55 * (1. - cos(z * .094)) + .31 * sin(z * .21);
}
`;

const VERTEX = `
attribute vec3 aPosition;
attribute vec2 aUv;
attribute vec3 aColor;
attribute float aKind;
attribute float aSeed;
uniform mat4 uProjection;
uniform vec3 uCamera;
uniform float uOffset;
uniform float uMirror;
uniform float uTime;
uniform float uTravel;
uniform float uStreet;
uniform vec3 uHologram;
uniform float uHologramMotion;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vPosition;
varying float vKind;
varying float vSeed;
varying float vDepth;
${STREET_BEND}
void main() {
  vec3 p = aPosition;
  if (aKind > 10.5 && aKind < 13.5) {
    float time = uTime * uHologramMotion;
    float phase = time * .55 + aSeed * 4.1;
    if (aKind < 12.5) {
      float yaw = sin(phase) * .63;
      vec2 relative = p.xz - uHologram.xz;
      p.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * relative + uHologram.xz;
    }
    p.y += .14 * sin(phase + .63);
  }
  p.z += uOffset;
  if (aKind > 6.5 && aKind < 7.5) {
    p.x += sin(uTime * .26 + p.y * 1.8 + aSeed * 20.) * .16 * p.y;
  }
  vPosition = p;
  p.x += uStreet * (streetCenter(uTravel + p.z) - streetCenter(uTravel));
  p.y *= uMirror;
  vec3 eye = p - uCamera;
  vDepth = eye.z;
  gl_Position = uProjection * vec4(eye.xy, -eye.z, 1.);
  vUv = aUv;
  vColor = aColor;
  vKind = aKind;
  vSeed = aSeed;
}`;

const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
             mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}
float fbm(vec2 p) { return .57 * noise(p) + .28 * noise(p * 2.03) + .15 * noise(p * 4.07); }
`;

const FRAGMENT = `
precision highp float;
uniform sampler2D uFacade;
uniform sampler2D uSigns;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform vec3 uFog;
uniform vec4 uAudio;
uniform float uTime;
uniform float uAtmosphere;
uniform float uBeat;
uniform float uGlitch;
uniform float uTravel;
uniform float uMirror;
uniform vec3 uLeftLamp;
uniform vec3 uRightLamp;
uniform vec3 uLeftTint;
uniform vec3 uRightTint;
uniform float uHologramMotion;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vPosition;
varying float vKind;
varying float vSeed;
varying float vDepth;
${NOISE}
float windowArea(vec2 uv, vec2 lower, vec2 upper) {
  vec2 low = smoothstep(lower - .012, lower + .012, uv);
  vec2 high = 1. - smoothstep(upper - .012, upper + .012, uv);
  return low.x * low.y * high.x * high.y;
}

// Project the glow onto glass and open service windows within each atlas tile.
float windowMask(vec2 uv) {
  vec2 p = fract(uv * 2.);
  if (uv.y > .5 && uv.x < .5) {
    return max(windowArea(p, vec2(.31, .245), vec2(.825, .414)),
      windowArea(p, vec2(.29, .816), vec2(.679, .924)));
  }
  if (uv.y > .5) {
    return max(windowArea(p, vec2(.137, .183), vec2(.666, .419)),
      windowArea(p, vec2(.71, .227), vec2(.859, .419)));
  }
  if (uv.x < .5) {
    return max(windowArea(p, vec2(.274, .712), vec2(.655, .950)),
      windowArea(p, vec2(.678, .236), vec2(.834, .425)));
  }
  return max(windowArea(p, vec2(.172, .232), vec2(.774, .421)),
    windowArea(p, vec2(.232, .715), vec2(.578, .840)));
}

vec4 projectionLight() {
  float phase = uTime * uHologramMotion;
  float scan = .5 + .5 * sin(vPosition.y * 102. - phase * 7.);
  float sweep = pow(.5 + .5 * sin(vPosition.y * 5.2 - phase * 1.7), 6.);
  float presence = exp(-max(vDepth - 8., 0.) * .021);
  float music = clamp(.72 * uAudio.z + .55 * uBeat, 0., 1.);
  vec3 tint = mix(vColor, vec3(1., .96, .91), .13 + .21 * music);
  float alpha;
  if (vKind < 11.5) {
    alpha = .12 + .10 * scan + .15 * sweep + .11 * music;
  } else if (vKind < 12.5) {
    alpha = .62 + .18 * scan + .14 * sweep + .12 * music;
  } else if (vKind < 13.5) {
    vec4 ink = texture2D(uSigns, vUv);
    alpha = ink.a * ink.r * (.79 + .18 * scan + .11 * music);
  } else {
    float halo = pow(sin(vUv.x * 3.14159), 2.);
    alpha = halo * smoothstep(0., .13, vUv.y) * (1. - smoothstep(.60, 1., vUv.y))
      * (.07 + .05 * sweep + .05 * music);
  }
  return vec4(min(vec3(1.), tint * (.84 + .25 * sweep + .26 * music)),
    min(.97, alpha) * presence);
}

void main() {
  if (vKind > 10.5 && vKind < 14.5) {
    gl_FragColor = projectionLight();
    return;
  }
  if (vKind > 8.5 && vKind < 9.5) {
    if (uMirror < 0.) discard;
    float contact = 1. - smoothstep(.10, .50, length(vUv - .5));
    gl_FragColor = vec4(.008, .006, .005, contact * vSeed);
    return;
  }
  bool cool = vSeed < .34;
  vec3 baseNeon = cool ? uA : vSeed < .70 ? uB : uC;
  vec3 accent = cool ? uB : uA;
  float colorShift = clamp(.43 * uAudio.y + .58 * uAudio.z + .42 * uBeat, 0., .84);
  vec3 neon = mix(baseNeon, accent, colorShift);
  float warmPulse = clamp(.61 * uAudio.x + .68 * uBeat + .21 * uAudio.w, 0., 1.);
  float glassPulse = clamp(.32 * uAudio.y + .66 * uAudio.z + .47 * uBeat, 0., 1.);
  vec3 c;
  float alpha = 1.;
  if (vKind < .5) {
    vec3 surface = texture2D(uFacade, vUv).rgb;
    float window = windowMask(vUv);
    float warm = window * smoothstep(.055, .27, surface.r - surface.b) * smoothstep(.23, .72, surface.r);
    float glass = window * smoothstep(.03, .26, surface.b - surface.r) * smoothstep(.20, .79, max(surface.b, surface.g));
    c = surface * vColor;
    vec3 pane = c * (.65 + .52 * warmPulse) + (1. - c) * vec3(.29, .25, .16) * warmPulse;
    c = mix(c, pane, warm);
    c = mix(c, neon * (.41 + .54 * glassPulse) + surface * .27, .57 * glass);
  } else if (vKind < 1.5) {
    float grain = noise(vec2(vPosition.z + uTravel, vPosition.y) * vec2(12., 39.) + vPosition.x * 17.);
    c = vColor * (.73 + grain * .39);
  } else if (vKind < 2.5 || (vKind > 5.5 && vKind < 6.5)) {
    vec4 plate = texture2D(uSigns, vUv);
    if (plate.a < .46) discard;
    float ink = plate.r;
    float energy = .79 + .50 * uAudio.y + .48 * uAudio.z + .49 * uBeat;
    vec3 phosphor = mix(vColor, neon, .21 + .36 * colorShift);
    c = vec3(.010, .013, .018) + phosphor * ink * energy;
    c += vec3(.87, .91, 1.) * smoothstep(.65, 1., ink) * (.068 + .17 * glassPulse);
    if (vKind > 5.5) {
      // Break up a few rows of the digital display on strong percussion.
      float row = floor(vUv.y * 112.);
      float fault = smoothstep(.62, .92, hash(vec2(row, floor(uTime * 8.))));
      vec2 shifted = vUv + vec2(.014 * uGlitch * fault, 0.);
      float echo = texture2D(uSigns, shifted).r;
      c = c * (.78 + .13 * sin(vUv.y * 860.) - .39 * uGlitch * fault)
        + uGlitch * fault * accent * echo;
    }
  } else if (vKind < 3.5) {
    float rib = .90 + .10 * pow(.5 + .5 * sin(vUv.y * 112.), 3.);
    float edge = smoothstep(0., .13, vUv.y) * smoothstep(0., .13, 1. - vUv.y);
    float paper = noise(vUv * vec2(85., 144.));
    float lit = clamp(.23 + .66 * warmPulse + .04 * sin(uTime * 1.3 + vSeed * 12.), 0., 1.);
    c = mix(vColor * .71, mix(vColor * 1.27, vec3(1., .92, .78), .26), lit);
    c *= rib * (.45 + .55 * edge) * (.93 + .14 * paper);
  } else if (vKind < 4.5) {
    float wave = .5 + .5 * sin((vPosition.z + uTravel) * 4.1 - uTime * (1.8 + uAudio.w * 1.4));
    float dye = max(vColor.r, max(vColor.g, vColor.b)) - min(vColor.r, min(vColor.g, vColor.b));
    c = mix(neon, vColor, dye) * (.34 + .18 * wave + uBeat * (.42 + .83 * wave) + .42 * uAudio.y);
  } else if (vKind < 5.5) {
    float shadow = .66 + .18 * noise(vUv * vec2(7., 17.));
    c = mix(vColor * .70, vec3(.93, .66, .35), warmPulse * .58) * shadow;
  } else if (vKind < 7.5) {
    vec2 uv = vUv;
    float plume = exp(-pow((uv.x - .5 + .10 * sin(uv.y * 6. - uTime * .3)) * 3.7, 2.));
    float detail = fbm(uv * vec2(5., 7.) - vec2(uTime * .1, uTime * .22));
    alpha = plume * detail * sin(uv.y * 3.14159) * (.06 + uAtmosphere * (.24 + uAudio.w * .30));
    c = mix(vec3(.37, .39, .42), neon * .42, .20);
    if (alpha < .008) discard;
  } else if (vKind < 8.5) {
    float vein = 1. - smoothstep(.013, .097, abs(vUv.x - .5));
    float wax = smoothstep(.72, 1., noise(vUv * vec2(7., 19.) + vSeed * 83.));
    c = vColor * (.68 + .27 * vein + .20 * wax);
  } else if (vKind < 10.5) {
    // Broad, rain-softened highlights on rounded lacquer and glazed ceramic.
    float grain = noise(vUv * vec2(34., 142.));
    float sheen = pow(.5 + .5 * cos(vUv.x * 6.283 + 1.3), 9.);
    c = vColor * (.78 + .23 * grain) + vec3(.21, .15, .12) * sheen * (.21 + .26 * warmPulse);
  } else if (vKind < 15.5) {
    float glass = .62 + .38 * pow(abs(sin(vUv.x * 3.14159)), .65);
    c = vColor * (.66 + .44 * glassPulse) * glass;
  } else {
    vec2 inset = min(vUv, 1. - vUv);
    float pane = smoothstep(.030, .067, min(inset.x, inset.y));
    float mullion = smoothstep(.015, .034, abs(vUv.y - .51));
    c = mix(vec3(.073, .045, .023), vColor * (.67 + .53 * warmPulse), pane * mullion);
  }
  if (vKind < 1.5 || (vKind > 7.5 && vKind < 10.5)) {
    bool left = vPosition.x < 0.;
    vec3 lightVector = vPosition - (left ? uLeftLamp : uRightLamp);
    vec3 lampTint = left ? uLeftTint : uRightTint;
    float falloff = 1. / (1. + 2.9 * dot(lightVector, lightVector));
    float surface = .26 + max(c.r, max(c.g, c.b));
    c += surface * falloff * (.18 + .40 * warmPulse) * lampTint * .78;
    c += .038 * surface * exp(-abs(lightVector.y - .96) - abs(lightVector.z * .62)) * neon * (1. + glassPulse);
  }
  float fog = 1. - exp(-max(vDepth - 5., 0.) * (.019 + .014 * uAtmosphere + .012 * uAudio.w));
  c = mix(c, uFog, min(.94, fog));
  gl_FragColor = vec4(c, alpha);
}`;

const FULLSCREEN_VERTEX = `
attribute vec2 aPosition;
varying vec2 vUv;
void main() { vUv = aPosition * .5 + .5; gl_Position = vec4(aPosition, 0., 1.); }
`;

const SKY_FRAGMENT = `
precision mediump float;
uniform sampler2D uImage;
uniform vec2 uResolution;
uniform float uMirror;
varying vec2 vUv;
void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / uResolution.y;
  uv.x = (uv.x - .5) * max(1., aspect / 1.5) + .5;
  uv.y = (uv.y - .5) * min(1., 1.5 / aspect) + .5;
  if (uMirror < 0.) uv.y = 1. - uv.y;
  vec3 c = texture2D(uImage, uv).rgb;
  gl_FragColor = vec4(c * .78, 1.);
}`;

const GROUND_FRAGMENT = `
precision highp float;
uniform sampler2D uReflection;
uniform vec2 uResolution;
uniform float uTime;
uniform float uAtmosphere;
uniform float uTravel;
uniform vec3 uFog;
varying vec3 vPosition;
varying float vDepth;
${NOISE}
${STREET_BEND}
void main() {
  vec2 p = vPosition.xz + vec2(0., uTravel);
  p.x -= streetCenter(p.y) - streetCenter(uTravel);
  float row = floor(p.y / .43);
  vec2 stones = vec2(p.x / .69 + mod(row, 2.) * .5, p.y / .43);
  vec2 cell = fract(stones);
  float grout = smoothstep(.014, .042, min(min(cell.x, 1. - cell.x), min(cell.y, 1. - cell.y)));
  float grain = noise(p * 103.);
  float aggregate = noise(p * 14.);
  float puddle = smoothstep(.25, .75, fbm(p * 1.9));
  float ripple = sin(p.y * 86. + sin(p.x * 14.) * 2. + uTime * 1.3);
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 warp = vec2((noise(p * vec2(18., 117.)) - .5) * (.014 - .008 * puddle),
                  ripple * .0015 + (noise(p * 39.) - .5) * .004);
  vec3 reflection = texture2D(uReflection, clamp(uv + warp, .001, .999)).rgb * .42;
  reflection += texture2D(uReflection, clamp(uv + warp + vec2(.0018, .001), .001, .999)).rgb * .29;
  reflection += texture2D(uReflection, clamp(uv + warp - vec2(.0018, .001), .001, .999)).rgb * .29;
  float curb = smoothstep(1.98, 2.03, abs(p.x));
  vec3 base = mix(vec3(.043, .049, .053), vec3(.069, .065, .061), curb);
  base *= (.53 + grain * .21 + aggregate * .25) * (.47 + .53 * grout);
  float sheen = (.39 + .55 * puddle + .07 * grain) * (.76 + .24 * grout) * (1. - .31 * curb);
  vec3 c = base + reflection * sheen;
  float grate = (1. - smoothstep(.057, .066, abs(abs(p.x) - 1.97))) * step(.67, fract(p.y / 2.8));
  c *= 1. - grate * (.38 + .43 * step(.42, fract(p.y * 21.)));
  vec2 lid = vec2(p.x - .64, mod(p.y + 1.4, 17.6) - 8.8);
  float radius = length(lid);
  float iron = 1. - smoothstep(.32, .345, radius);
  float rim = smoothstep(.280, .287, radius) * (1. - smoothstep(.300, .308, radius));
  float ridges = smoothstep(.2, .7, sin(lid.x * 110.) * sin(lid.y * 110.));
  c = mix(c, c * (.46 + .25 * ridges) + (.024 + rim * .041), iron);
  float fog = 1. - exp(-max(vDepth - 6., 0.) * (.025 + .012 * uAtmosphere));
  c = mix(c, uFog, min(.95, fog));
  gl_FragColor = vec4(c, 1.);
}`;

const POST_FRAGMENT = `
precision highp float;
uniform sampler2D uScene;
uniform vec2 uResolution;
uniform float uTime;
uniform float uAtmosphere;
uniform float uEnergy;
varying vec2 vUv;
${NOISE}
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }

vec3 sceneColor(vec2 uv) {
  vec3 c = texture2D(uScene, uv).rgb;
  vec2 pixel = 1. / uResolution;
  vec3 north = texture2D(uScene, uv + vec2(0., pixel.y)).rgb;
  vec3 south = texture2D(uScene, uv - vec2(0., pixel.y)).rgb;
  vec3 east = texture2D(uScene, uv + vec2(pixel.x, 0.)).rgb;
  vec3 west = texture2D(uScene, uv - vec2(pixel.x, 0.)).rgb;
  float center = luma(c), n = luma(north), s = luma(south), e = luma(east), w = luma(west);
  float contrast = max(max(n, s), max(max(e, w), center)) - min(min(n, s), min(min(e, w), center));
  float edge = smoothstep(.045, .18, contrast);
  float subpixel = abs((n + s + e + w) * .25 - center) / max(.001, contrast);
  vec3 neighbors = abs(n - s) > abs(e - w) ? north + south : east + west;
  return mix(c, neighbors * .5, edge * smoothstep(.08, .47, subpixel) * .36);
}

void main() {
  vec3 c = sceneColor(vUv);
  // Small bright-pass bloom, with a fixed tap count at every display size.
  vec3 glow = vec3(0.);
  for (int i = 0; i < 12; i++) {
    float angle = float(i) * 2.399963;
    vec2 delta = vec2(cos(angle), sin(angle)) * (4. + float(i) * 1.5) / uResolution;
    vec3 tap = texture2D(uScene, vUv + delta).rgb;
    glow += max(tap - .53, 0.);
  }
  c += glow * (.090 + .041 * uEnergy);
  // Fine screen-space rain, not large bright streaks that obscure the street.
  vec2 p = vUv * vec2(uResolution.x * .30, uResolution.y * .14);
  p.x += vUv.y * 12.;
  float column = floor(p.x);
  float speed = .8 + hash(vec2(column, 17.)) * .7;
  float rain = pow(max(0., 1. - abs(fract(p.x) - .5) * 2.), 12.);
  rain *= pow(max(0., sin(p.y * .72 + uTime * 13. * speed + hash(vec2(column, 3.)) * 99.)), 30.);
  c += vec3(.18, .24, .28) * rain * uAtmosphere * .24;
  float mist = fbm(vUv * vec2(7., 4.) + vec2(uTime * .018, 0.));
  c += vec3(.034, .047, .058) * mist * uAtmosphere * (.5 + .5 * uEnergy) * (1. - vUv.y);
  float vignette = smoothstep(.25, .92, length((vUv - .5) * vec2(1., .8)));
  c *= 1. - .23 * vignette;
  c += (hash(gl_FragCoord.xy + mod(floor(uTime * 12.), 200.)) - .5) / 255.;
  gl_FragColor = vec4(c, 1.);
}`;

function program(gl, vertex, fragment) {
  const shaders = [];
  const result = gl.createProgram();
  try {
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(result, shader);
    }
    gl.linkProgram(result);
    if (!gl.getProgramParameter(result, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(result));
    return result;
  } catch (error) {
    gl.deleteProgram(result);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

function loadImage(name) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load Neo Tokyo ${name}.`));
    img.src = new URL(`./neo-tokyo/${name}.png`, import.meta.url).href;
  });
}

export class NeoTokyoWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: true,
      powerPreference: "high-performance",
    });
    if (!this.gl)
      throw new Error(
        "Neo Tokyo needs WebGL. Enable hardware acceleration in your browser and reload.",
      );
    this.buffers = [];
    this.textures = [];
    this.programs = [];
    this.targets = [];
    this.sections = [];
    this.palette = PALETTES[0].colors.map(rgb);
    this.disposed = false;
  }

  async load() {
    const [facades, skyline] = await Promise.all([
      loadImage("facades-v2"),
      loadImage("skyline"),
    ]);
    if (this.disposed) return;
    const gl = this.gl;
    this.sceneProgram = this.makeProgram(VERTEX, FRAGMENT);
    this.skyProgram = this.makeProgram(FULLSCREEN_VERTEX, SKY_FRAGMENT);
    this.groundProgram = this.makeProgram(VERTEX, GROUND_FRAGMENT);
    this.postProgram = this.makeProgram(FULLSCREEN_VERTEX, POST_FRAGMENT);
    this.facade = this.texture(facades);
    this.skyline = this.texture(skyline);
    this.signs = this.texture(makeSignAtlas());
    this.fullscreen = this.buffer(
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    );
    const floor = new Geometry();
    floor.quad([
      [-12, 0, -2],
      [12, 0, -2],
      [12, 0, 110],
      [-12, 0, 110],
    ]);
    this.floor = this.upload(floor);
    for (let i = 0; i < SECTION_COUNT; i++) {
      const generated = makeSection(i);
      this.sections.push({
        index: i,
        solid: this.upload(generated.solid),
        effects: this.upload(generated.effects),
        lamps: generated.lamps,
        hologram: generated.hologram,
      });
    }
    gl.disable(gl.CULL_FACE);
    this.resize();
  }

  makeProgram(vertex, fragment) {
    const result = {
      program: program(this.gl, vertex, fragment),
      attributes: {},
      uniforms: {},
    };
    const gl = this.gl;
    for (const name of ["aPosition", "aUv", "aColor", "aKind", "aSeed"])
      result.attributes[name] = gl.getAttribLocation(result.program, name);
    for (const name of [
      "uProjection",
      "uCamera",
      "uOffset",
      "uMirror",
      "uTime",
      "uAtmosphere",
      "uBeat",
      "uGlitch",
      "uTravel",
      "uStreet",
      "uLeftLamp",
      "uRightLamp",
      "uLeftTint",
      "uRightTint",
      "uHologram",
      "uHologramMotion",
      "uA",
      "uB",
      "uC",
      "uFog",
      "uAudio",
      "uFacade",
      "uSigns",
      "uImage",
      "uResolution",
      "uReflection",
      "uScene",
      "uEnergy",
    ])
      result.uniforms[name] = gl.getUniformLocation(result.program, name);
    this.programs.push(result);
    return result;
  }

  buffer(data) {
    const gl = this.gl,
      buffer = gl.createBuffer();
    this.buffers.push(buffer);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  }

  upload(geometry) {
    return {
      buffer: this.buffer(new Float32Array(geometry.data)),
      count: geometry.data.length / STRIDE,
    };
  }

  texture(source) {
    const gl = this.gl,
      texture = gl.createTexture();
    this.textures.push(texture);
    // Power-of-two uploads allow mipmaps in WebGL 1. This keeps fine timber,
    // windows and signs stable when seen at a shallow angle down the alley.
    const limit = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    const width = Math.min(limit, 2 ** Math.ceil(Math.log2(source.width)));
    const height = Math.min(limit, 2 ** Math.ceil(Math.log2(source.height)));
    if (source.width !== width || source.height !== height) {
      const upload = document.createElement("canvas");
      upload.width = width;
      upload.height = height;
      upload.getContext("2d").drawImage(source, 0, 0, width, height);
      source = upload;
    }
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    const filtering = gl.getExtension("EXT_texture_filter_anisotropic");
    if (filtering)
      gl.texParameterf(
        gl.TEXTURE_2D,
        filtering.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, gl.getParameter(filtering.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
      );
    return texture;
  }

  target(width, height) {
    const gl = this.gl,
      texture = gl.createTexture(),
      framebuffer = gl.createFramebuffer(),
      depth = gl.createRenderbuffer();
    const result = { texture, framebuffer, depth, width, height };
    this.targets.push(result);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    for (const parameter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, parameter, gl.LINEAR);
    for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, parameter, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0,
    );
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(
      gl.RENDERBUFFER,
      gl.DEPTH_COMPONENT16,
      width,
      height,
    );
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      depth,
    );
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error("Could not allocate the Neo Tokyo reflection buffer.");
    return result;
  }

  clearTargets() {
    const gl = this.gl;
    for (const item of this.targets) {
      gl.deleteTexture(item.texture);
      gl.deleteFramebuffer(item.framebuffer);
      gl.deleteRenderbuffer(item.depth);
    }
    this.targets.length = 0;
  }

  resize() {
    if (this.disposed) return;
    const w = Math.max(1, this.canvas.clientWidth),
      h = Math.max(1, this.canvas.clientHeight);
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      1.5,
      Math.sqrt(1700000 / (w * h)),
    );
    const width = Math.max(1, Math.round(w * ratio)),
      height = Math.max(1, Math.round(h * ratio));
    if (
      this.canvas.width === width &&
      this.canvas.height === height &&
      this.scene
    )
      return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.clearTargets();
    this.scene = this.target(width, height);
    this.reflection = this.target(
      Math.max(1, Math.round(width * 0.55)),
      Math.max(1, Math.round(height * 0.55)),
    );
    const near = 0.08,
      far = 120,
      f = 1 / Math.tan(Math.PI / 6);
    this.projection = new Float32Array([
      f / (w / h),
      0,
      0,
      0,
      0,
      f,
      0,
      0,
      0,
      0.1,
      (far + near) / (near - far),
      -1,
      0,
      0,
      (2 * far * near) / (near - far),
      0,
    ]);
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
  }

  bindTexture(program, name, texture, unit) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(program.uniforms[name], unit);
  }

  useGeometry(program, geometry) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, geometry.buffer);
    for (const [name, size, offset] of [
      ["aPosition", 3, 0],
      ["aUv", 2, 3],
      ["aColor", 3, 5],
      ["aKind", 1, 8],
      ["aSeed", 1, 9],
    ]) {
      const location = program.attributes[name];
      if (location < 0) continue;
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(
        location,
        size,
        gl.FLOAT,
        false,
        STRIDE * 4,
        offset * 4,
      );
    }
    gl.drawArrays(gl.TRIANGLES, 0, geometry.count);
  }

  full(program) {
    const gl = this.gl,
      location = program.attributes.aPosition;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fullscreen);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  common(program, mirror, time, travel, audio, atmosphere) {
    const gl = this.gl,
      u = program.uniforms;
    gl.useProgram(program.program);
    gl.uniformMatrix4fv(u.uProjection, false, this.projection);
    gl.uniform3f(
      u.uCamera,
      Math.sin(travel * 0.73) * 0.045,
      1.62 + Math.sin(travel * 4.7) * 0.013,
      0,
    );
    gl.uniform1f(u.uMirror, mirror);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uTravel, travel);
    gl.uniform1f(u.uStreet, program === this.sceneProgram ? 1 : 0);
    gl.uniform1f(u.uBeat, audio.beat);
    gl.uniform1f(u.uAtmosphere, atmosphere);
    gl.uniform3fv(u.uFog, this.fog);
    gl.uniform4f(u.uAudio, audio.bass, audio.mid, audio.high, audio.energy);
  }

  render(
    time,
    travel,
    audio,
    settings,
    paletteIndex,
    dt,
    reducedMotion = false,
  ) {
    if (this.disposed || !this.scene || this.gl.isContextLost()) return;
    const gl = this.gl;
    const target = PALETTES[paletteIndex].colors;
    const blend = 1 - Math.exp(-dt / 1.85);
    let paletteMoving = false;
    for (let i = 0; i < 5; i++) {
      const color = rgb(target[i]);
      for (let j = 0; j < 3; j++) {
        this.palette[i][j] += (color[j] - this.palette[i][j]) * blend;
        if (Math.abs(color[j] - this.palette[i][j]) > 0.002)
          paletteMoving = true;
      }
    }
    this.fog = this.palette[0].map(
      (v, i) => v * 0.38 + [0.015, 0.026, 0.038][i],
    );
    const atmosphere = settings.atmosphere / 100;
    const glitch = reducedMotion
      ? 0
      : Math.max(0, audio.beat - 0.22) * (0.44 + 0.56 * audio.high);
    // Each slot is reused in place. Only sections fully behind the camera are rebuilt.
    const first = Math.floor((travel - 3) / SECTION_LENGTH);
    for (const section of this.sections) {
      const index =
        first +
        ((((section.index - first) % SECTION_COUNT) + SECTION_COUNT) %
          SECTION_COUNT);
      if (section.index !== index) {
        const generated = makeSection(index);
        for (const name of ["solid", "effects"]) {
          gl.bindBuffer(gl.ARRAY_BUFFER, section[name].buffer);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array(generated[name].data),
            gl.STATIC_DRAW,
          );
          section[name].count = generated[name].data.length / STRIDE;
        }
        section.index = index;
        section.lamps = generated.lamps;
        section.hologram = generated.hologram;
      }
    }
    const ordered = this.sections.slice().sort((a, b) => b.index - a.index);
    for (const mirror of [-1, 1]) {
      const output = mirror < 0 ? this.reflection : this.scene;
      gl.bindFramebuffer(gl.FRAMEBUFFER, output.framebuffer);
      gl.viewport(0, 0, output.width, output.height);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.clearColor(0.008, 0.014, 0.024, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.skyProgram.program);
      gl.uniform2f(
        this.skyProgram.uniforms.uResolution,
        output.width,
        output.height,
      );
      gl.uniform1f(this.skyProgram.uniforms.uMirror, mirror);
      this.bindTexture(this.skyProgram, "uImage", this.skyline, 0);
      this.full(this.skyProgram);
      gl.enable(gl.DEPTH_TEST);
      const p = this.sceneProgram;
      this.common(p, mirror, time, travel, audio, atmosphere);
      gl.uniform1f(p.uniforms.uGlitch, glitch);
      gl.uniform1f(p.uniforms.uHologramMotion, reducedMotion ? 0 : 1);
      gl.uniform3fv(p.uniforms.uA, this.palette[3]);
      gl.uniform3fv(p.uniforms.uB, this.palette[4]);
      gl.uniform3fv(p.uniforms.uC, this.palette[2]);
      this.bindTexture(p, "uFacade", this.facade, 0);
      this.bindTexture(p, "uSigns", this.signs, 1);
      for (const section of ordered) {
        const offset = section.index * SECTION_LENGTH - travel;
        const [left, right] = section.lamps;
        const [leftX, leftY, leftZ] = left.position;
        const [rightX, rightY, rightZ] = right.position;
        gl.uniform1f(p.uniforms.uOffset, offset);
        gl.uniform3f(p.uniforms.uLeftLamp, leftX, leftY, leftZ + offset);
        gl.uniform3f(p.uniforms.uRightLamp, rightX, rightY, rightZ + offset);
        gl.uniform3fv(p.uniforms.uLeftTint, left.tint);
        gl.uniform3fv(p.uniforms.uRightTint, right.tint);
        this.useGeometry(p, section.solid);
      }
      if (mirror > 0) {
        const ground = this.groundProgram;
        this.common(ground, 1, time, travel, audio, atmosphere);
        gl.uniform1f(ground.uniforms.uOffset, 0);
        gl.uniform2f(ground.uniforms.uResolution, output.width, output.height);
        this.bindTexture(ground, "uReflection", this.reflection.texture, 2);
        // The floor texture travels with the camera while the geometry stays bounded.
        this.useGeometry(ground, this.floor);
      }
      this.common(p, mirror, time, travel, audio, atmosphere);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      for (const section of ordered) {
        if (!section.effects.count) continue;
        if (section.hologram)
          gl.uniform3fv(p.uniforms.uHologram, section.hologram);
        gl.uniform1f(
          p.uniforms.uOffset,
          section.index * SECTION_LENGTH - travel,
        );
        this.useGeometry(p, section.effects);
      }
      gl.depthMask(true);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    const post = this.postProgram;
    gl.useProgram(post.program);
    gl.uniform2f(
      post.uniforms.uResolution,
      this.canvas.width,
      this.canvas.height,
    );
    gl.uniform1f(post.uniforms.uTime, time);
    gl.uniform1f(post.uniforms.uAtmosphere, atmosphere);
    gl.uniform1f(post.uniforms.uEnergy, audio.energy);
    this.bindTexture(post, "uScene", this.scene.texture, 3);
    this.full(post);
    return paletteMoving;
  }

  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    this.clearTargets();
    for (const buffer of this.buffers) gl.deleteBuffer(buffer);
    for (const texture of this.textures) gl.deleteTexture(texture);
    for (const item of this.programs) gl.deleteProgram(item.program);
    this.buffers.length =
      this.textures.length =
      this.programs.length =
      this.sections.length =
        0;
  }
}
