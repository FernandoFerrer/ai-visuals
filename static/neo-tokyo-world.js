import { Geometry, makeSection, SECTION_LENGTH } from "./neo-tokyo-street.js";
import { makeSignAtlas } from "./neo-tokyo-signs.js";

// A bounded, textured street renderer. Both the street and its reflection use
// the same geometry and lighting; no camera images or audio leave the browser.
export const PALETTES = [
  {
    name: "Midnight Drive",
    colors: ["#080C24", "#182E81", "#0088CB", "#00E5D8", "#B454E8", "#FFB373"],
  },
  {
    name: "Electric Sakura",
    colors: ["#190B26", "#812275", "#FF349A", "#FF86CE", "#7858FF", "#FF76B2"],
  },
  {
    name: "Tokyo Noir",
    colors: ["#101820", "#63312B", "#D14632", "#FFAA51", "#FFE0A0", "#FF893E"],
  },
  {
    name: "Digital Rain",
    colors: ["#071B19", "#004B45", "#009D80", "#00FFAA", "#B0FFDE", "#76FFD1"],
  },
];

const SECTION_COUNT = 15;
const STRIDE = 10;
export const BEAT_WAVE_SECONDS = 1.08;
const rgb = (hex) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const paletteRGB = PALETTES.map(({ colors }) => colors.map(rgb));

const STREET_BEND = `
float streetCenter(float z) {
  return 1.55 * (1. - cos(z * .094)) + .31 * sin(z * .21);
}
`;

const BEAT_WAVES = `
uniform vec4 uWaveDistance;
uniform vec4 uWaveStrength;
float beatWave(float depth) {
  if (dot(uWaveStrength, vec4(1.)) < .001) return 0.;
  vec4 delta = vec4(depth) - uWaveDistance;
  vec4 tail = smoothstep(vec4(-4.3), vec4(-.30), delta);
  vec4 front = 1. - smoothstep(vec4(.24), vec4(1.65), delta);
  vec4 pulses = uWaveStrength * tail * front;
  return max(max(pulses.x, pulses.y), max(pulses.z, pulses.w));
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
uniform vec4 uHologram; // center and animation style
uniform float uHologramMotion;
uniform float uBeat;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vPosition;
varying float vKind;
varying float vSeed;
varying float vDepth;
${STREET_BEND}
${BEAT_WAVES}
void main() {
  vec3 p = aPosition;
  if ((aKind > 10.5 && aKind < 13.5) || aKind > 22.5) {
    float time = uTime * uHologramMotion;
    float phase = time * .55 + aSeed * 4.1;
    float wave = beatWave(uHologram.z + uOffset);
    bool grounded = uHologram.w == 1.;
    float bounce = uHologramMotion * (.67 * uBeat + .68 * wave);
    vec3 local = p - uHologram.xyz;
    if (uHologram.w == 2. && local.y < .13)
      local.x += .13 * sin(phase * 2.9 + local.y * 3.8) * (.13 - local.y) * uHologramMotion;
    if (uHologram.w == 3. && local.y > .31)
      local.y += .14 * sin(phase * 2.) * abs(local.z) * uHologramMotion;
    local *= 1. + (grounded ? .018 : .17) * bounce;
    if (aKind != 13.) {
      float yaw = grounded ? -.23 + sin(phase) * .10 : sin(phase) * .63;
      local.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * local.xz;
    }
    p = uHologram.xyz + local;
    p.y += (grounded ? .023 : .14) * (sin(phase + .63) + bounce);
  }
  p.z += uOffset;
  if (aKind > 6.5 && aKind < 7.5) {
    p.x += sin(uTime * .49 + aUv.y * 4.1 + aSeed * 20.) * .14 * aUv.y;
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
uniform sampler2D uMaterials;
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uC;
uniform vec3 uShopLight;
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
uniform vec4 uHologram;
uniform float uHologramMotion;
varying vec2 vUv;
varying vec3 vColor;
varying vec3 vPosition;
varying float vKind;
varying float vSeed;
varying float vDepth;
${NOISE}
${BEAT_WAVES}
vec3 material(vec2 quadrant, vec2 uv) {
  return texture2D(uMaterials, quadrant * .5 + .002 + clamp(uv, 0., 1.) * .496).rgb;
}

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

vec4 projectionLight(float wave) {
  float phase = uTime * uHologramMotion;
  float scan = .5 + .5 * sin(vPosition.y * 102. - phase * 7.);
  float sweep = pow(.5 + .5 * sin(vPosition.y * 5.2 - phase * 1.7), 6.);
  float presence = exp(-max(vDepth - 8., 0.) * .021);
  float music = clamp(.67 * uAudio.z + .84 * uBeat + .76 * wave, 0., 1.);
  vec3 tint = mix(vColor, vSeed < .5 ? uA : uB, .22);
  tint = mix(tint, vec3(.91, 1., 1.), .13 * music);
  float alpha;
  if (vKind > 23.5) {
    vec4 portrait = texture2D(uSigns, vUv);
    vec3 face = portrait.rgb * (.98 + .08 * scan + .15 * music) + .043 * tint;
    return vec4(face, portrait.a * (.93 + .04 * scan) * presence);
  } else if (vKind > 22.5) {
    vec3 silk = material(vec2(1., 0.), vec2(fract(vUv.x * 2. + .17), vUv.y));
    float thread = smoothstep(.12, .76, max(silk.r, silk.g));
    tint = mix(tint * .43, mix(vec3(.69, 1., 1.), vec3(1., .48, .67), silk.r * .56), thread);
    alpha = .63 + .09 * scan + .11 * sweep + .09 * music;
  } else if (vKind < 11.5) {
    alpha = (uHologram.w == 0. || uHologram.w == 2. ? .16 : .40) + .10 * scan + .16 * sweep + .22 * music;
  } else if (vKind < 12.5) {
    alpha = .56 + .15 * scan + .14 * sweep + .29 * music;
  } else if (vKind < 13.5) {
    vec4 ink = texture2D(uSigns, vUv);
    alpha = ink.a * ink.r * (.70 + .15 * scan + .34 * music);
  } else {
    float halo = pow(sin(vUv.x * 3.14159), 2.);
    alpha = halo * smoothstep(0., .13, vUv.y) * (1. - smoothstep(.60, 1., vUv.y))
      * (.06 + .05 * sweep + .16 * music);
  }
  return vec4(min(vec3(1.), tint * (.83 + .21 * sweep + .43 * music)),
    min(.97, alpha) * presence);
}

void main() {
  float wave = beatWave(vDepth);
  if ((vKind > 10.5 && vKind < 14.5) || vKind > 22.5) {
    gl_FragColor = projectionLight(wave);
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
  float colorShift = clamp(.40 * uAudio.y + .44 * uAudio.z + .56 * uBeat + .75 * wave, 0., 1.);
  vec3 neon = mix(baseNeon, accent, colorShift);
  vec3 phosphor = mix(vColor, neon, .72);
  vec3 lantern = mix(vColor, uShopLight * max(vColor.r, max(vColor.g, vColor.b)), .53);
  float warmPulse = clamp(.83 * uAudio.x + .85 * uBeat + .73 * wave, 0., 1.);
  float glassPulse = clamp(.55 * uAudio.y + .81 * uAudio.z + .49 * uBeat + .72 * wave, 0., 1.);
  vec3 c;
  float alpha = 1.;
  if (vKind < .5) {
    vec3 surface = texture2D(uFacade, vUv).rgb;
    float window = windowMask(vUv);
    float warm = window * smoothstep(.055, .27, surface.r - surface.b) * smoothstep(.23, .72, surface.r);
    float glass = window * smoothstep(.03, .26, surface.b - surface.r) * smoothstep(.20, .79, max(surface.b, surface.g));
    c = surface * vColor;
    vec3 pane = mix(c, c.r * uShopLight, .69) * (.72 + .72 * warmPulse) + uShopLight * .12 * warmPulse;
    c = mix(c, pane, warm);
    c = mix(c, neon * (.40 + .69 * glassPulse) + surface * .22, .72 * glass);
  } else if (vKind < 1.5) {
    float grain = noise(vec2(vPosition.z + uTravel, vPosition.y) * vec2(12., 39.) + vPosition.x * 17.);
    c = vColor * (.73 + grain * .39);
  } else if (vKind < 2.5 || (vKind > 5.5 && vKind < 6.5)) {
    vec4 plate = texture2D(uSigns, vUv);
    if (plate.a < .46) discard;
    float ink = plate.r;
    float energy = .72 + .60 * uAudio.y + .39 * uAudio.z + 1.04 * uBeat + .95 * wave;
    c = vec3(.010, .013, .018) + phosphor * ink * energy;
    c += vec3(.87, .91, 1.) * smoothstep(.65, 1., ink) * (.065 + .18 * glassPulse);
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
    c = lantern * (.75 + .89 * warmPulse) + vec3(1., .63, .30) * (.035 + .22 * warmPulse);
    c *= rib * (.45 + .55 * edge) * (.93 + .14 * paper);
  } else if (vKind < 4.5) {
    float streetZ = vPosition.z + uTravel;
    float segment = floor(mod(streetZ, 6.) * 3.);
    float reach = abs((segment + .5) / 9. - 1.);
    float drive = clamp((cool ? uAudio.z : uAudio.y) + .62 * uBeat + .86 * wave, 0., 1.);
    float meter = smoothstep(reach - .10, reach + .06, drive) * drive;
    float gap = smoothstep(.015, .09, fract(streetZ * 3.));
    c = phosphor * (.23 + gap * (.17 + 1.75 * meter + .48 * wave));
  } else if (vKind < 5.5) {
    float shadow = .66 + .18 * noise(vUv * vec2(7., 17.));
    c = mix(vColor * .70, vec3(.93, .66, .35), warmPulse * .58) * shadow;
  } else if (vKind < 7.5) {
    vec2 uv = vUv;
    float width = .13 + .22 * uv.y;
    float curl = .09 * sin(uv.y * 9. - uTime * .85) * uv.y;
    float plume = 1. - smoothstep(.02, width, abs(uv.x - .5 + curl));
    float detail = fbm(uv * vec2(4., 7.) - vec2(uTime * .17, uTime * .56));
    alpha = plume * detail * sin(uv.y * 3.14159) * uAtmosphere * (.74 + .71 * warmPulse);
    c = mix(vColor, neon, .16) * (.69 + .33 * warmPulse);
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
    c = vColor * (.59 + .80 * glassPulse) * glass;
  } else if (vKind < 16.5) {
    vec2 inset = min(vUv, 1. - vUv);
    float pane = smoothstep(.030, .067, min(inset.x, inset.y));
    float mullion = smoothstep(.015, .034, abs(vUv.y - .51));
    c = mix(vec3(.073, .045, .023), lantern * (.60 + 1.07 * warmPulse), pane * mullion);
  } else if (vKind < 17.5) {
    float hoodLight = exp(-2. * abs(vUv.x - .26)) * (.68 + .64 * vUv.y);
    c = material(vec2(0., 1.), vUv) * (.76 + hoodLight * (.60 + .75 * warmPulse));
    c += uShopLight * .15 * hoodLight * (.37 + .68 * warmPulse);
  } else if (vKind < 20.5) {
    if (uAtmosphere < .001 || vDepth > 51.) discard;
    bool lowMist = vKind > 19.5;
    bool paper = vKind < 18.5;
    vec2 p = vUv * 2. - 1.;
    float drift = uTime * uHologramMotion;
    vec2 sampleAt = vec2(vPosition.x * 1.23 + (vPosition.z + uTravel) * .59,
                         vPosition.y * (lowMist ? 2.8 : 1.7)) + vSeed * 16.;
    float cloud = fbm(sampleAt + vec2(-.18, -.09) * drift);
    p.y += (cloud - .5) * (lowMist ? .96 : .47);
    float density = (1. - smoothstep(.09, 1., dot(p, p))) * smoothstep(.16, .78, cloud);
    density *= smoothstep(0., .20, 1. - abs(2. * vUv.y - 1.));
    float pulse = paper ? warmPulse : glassPulse;
    vec3 source = paper ? lantern : phosphor;
    vec3 scattered = mix(source, lowMist ? uB : vec3(.87, .92, 1.), lowMist ? .28 : .13);
    c = scattered * (.69 + .44 * pulse);
    alpha = density * uAtmosphere * (lowMist ? .52 : .44) * (1. + 1.23 * pulse + .46 * wave);
    alpha *= smoothstep(.15, 1.4, vDepth) * (1. - smoothstep(25., 51., vDepth));
    gl_FragColor = vec4(c, min(.66, alpha));
    return;
  } else if (vKind < 21.5) {
    vec2 grain = fract(vec2((vPosition.z + uTravel) * .32 + vPosition.x * .21,
                             vPosition.y * .73 + vPosition.x * .38));
    c = material(vec2(1., 1.), grain) * (.45 + vColor * 1.04);
  } else {
    vec3 brushed = material(vec2(0.), vec2(fract(vUv.x + .21), vUv.y));
    c = brushed * (.58 + vColor * .72 + .26 * warmPulse);
    c += brushed.b * brushed.b * mix(vec3(.19, .15, .12), neon, .48) * (.55 + glassPulse);
  }
  if (vKind < 1.5 || (vKind > 7.5 && vKind < 10.5) || vKind > 20.5) {
    bool left = vPosition.x < 0.;
    vec3 lightVector = vPosition - (left ? uLeftLamp : uRightLamp);
    vec3 lampTint = left ? uLeftTint : uRightTint;
    float falloff = 1. / (1. + 2.9 * dot(lightVector, lightVector));
    float surface = .26 + max(c.r, max(c.g, c.b));
    c += surface * falloff * (.18 + .60 * warmPulse) * lampTint * .78;
    float spill = exp(-abs(lightVector.y - .96) - abs(lightVector.z * .56));
    c += (.038 + .24 * wave) * surface * spill * neon * (1. + glassPulse);
  }
  float fog = 1. - exp(-max(vDepth - 4., 0.) * (.010 + .040 * uAtmosphere));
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
uniform vec3 uA;
uniform vec3 uFog;
uniform float uAtmosphere;
varying vec2 vUv;
void main() {
  vec2 uv = vUv;
  float aspect = uResolution.x / uResolution.y;
  uv.x = (uv.x - .5) * max(1., aspect / 1.5) + .5;
  uv.y = (uv.y - .5) * min(1., 1.5 / aspect) + .5;
  if (uMirror < 0.) uv.y = 1. - uv.y;
  vec3 c = texture2D(uImage, uv).rgb;
  c *= mix(vec3(1.), .54 + .91 * uA, .40);
  gl_FragColor = vec4(c * .79 + uFog * uAtmosphere * .41, 1.);
}`;

const GROUND_FRAGMENT = `
precision highp float;
uniform sampler2D uReflection;
uniform vec2 uResolution;
uniform float uTime;
uniform float uAtmosphere;
uniform float uTravel;
uniform vec3 uFog;
uniform vec3 uA;
uniform vec3 uB;
uniform vec4 uAudio;
uniform float uBeat;
varying vec3 vPosition;
varying float vDepth;
${NOISE}
${STREET_BEND}
${BEAT_WAVES}
void main() {
  float wave = beatWave(vDepth);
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
                  ripple * (.0015 + .0042 * wave) + (noise(p * 39.) - .5) * .004);
  vec3 reflection = texture2D(uReflection, clamp(uv + warp, .001, .999)).rgb * .42;
  reflection += texture2D(uReflection, clamp(uv + warp + vec2(.0018, .001), .001, .999)).rgb * .29;
  reflection += texture2D(uReflection, clamp(uv + warp - vec2(.0018, .001), .001, .999)).rgb * .29;
  float curb = smoothstep(1.98, 2.03, abs(p.x));
  vec3 base = mix(vec3(.043, .049, .053), vec3(.069, .065, .061), curb);
  base *= (.53 + grain * .21 + aggregate * .25) * (.47 + .53 * grout);
  float sheen = (.39 + .55 * puddle + .07 * grain) * (.76 + .24 * grout) * (1. - .31 * curb);
  float downbeat = (.66 * uBeat + .43 * uAudio.x) * exp(-max(vDepth - 2., 0.) * .12);
  vec3 c = base + reflection * sheen * (1. + .98 * wave + .48 * downbeat);
  // The passing light catches the puddles and breaks up along the stone joints.
  vec3 spill = mix(uA, uB, smoothstep(-1.65, 1.65, p.x));
  float wetStone = (.33 + .47 * puddle + .20 * grain) * (.32 + .68 * grout);
  c += spill * (1.05 * wave + .46 * downbeat) * wetStone * (.39 - .16 * curb);
  float grate = (1. - smoothstep(.057, .066, abs(abs(p.x) - 1.97))) * step(.67, fract(p.y / 2.8));
  c *= 1. - grate * (.38 + .43 * step(.42, fract(p.y * 21.)));
  vec2 lid = vec2(p.x - .64, mod(p.y + 1.4, 17.6) - 8.8);
  float radius = length(lid);
  float iron = 1. - smoothstep(.32, .345, radius);
  float rim = smoothstep(.280, .287, radius) * (1. - smoothstep(.300, .308, radius));
  float ridges = smoothstep(.2, .7, sin(lid.x * 110.) * sin(lid.y * 110.));
  c = mix(c, c * (.46 + .25 * ridges) + (.024 + rim * .041), iron);
  float fog = 1. - exp(-max(vDepth - 6., 0.) * (.013 + .038 * uAtmosphere));
  c = mix(c, uFog, min(.95, fog));
  gl_FragColor = vec4(c, 1.);
}`;

const BLOOM_FRAGMENT = `
precision mediump float;
uniform sampler2D uScene;
uniform vec2 uStep;
uniform float uExtract;
varying vec2 vUv;
vec3 bright(vec2 uv) {
  vec3 c = texture2D(uScene, uv).rgb;
  return c * smoothstep(.49, .96, max(c.r, max(c.g, c.b)));
}
void main() {
  vec3 c;
  if (uExtract > .5) {
    c = .25 * (bright(vUv + uStep) + bright(vUv - uStep)
            + bright(vUv + vec2(uStep.x, -uStep.y)) + bright(vUv + vec2(-uStep.x, uStep.y)));
  } else {
    c = texture2D(uScene, vUv).rgb * .227027;
    c += (texture2D(uScene, vUv + 1.384615 * uStep).rgb
        + texture2D(uScene, vUv - 1.384615 * uStep).rgb) * .316216;
    c += (texture2D(uScene, vUv + 3.230769 * uStep).rgb
        + texture2D(uScene, vUv - 3.230769 * uStep).rgb) * .070270;
  }
  gl_FragColor = vec4(c, 1.);
}`;

const POST_FRAGMENT = `
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uResolution;
uniform float uTime;
uniform float uAtmosphere;
uniform float uEnergy;
uniform float uBeat;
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
  vec3 glow = texture2D(uBloom, vUv).rgb;
  c += glow * (1. - .69 * c) * (.36 + .14 * uEnergy + .37 * uBeat);
  // Fine screen-space rain, not large bright streaks that obscure the street.
  vec2 p = vUv * vec2(uResolution.x * .30, uResolution.y * .14);
  p.x += vUv.y * 12.;
  float column = floor(p.x);
  float speed = .8 + hash(vec2(column, 17.)) * .7;
  float rain = pow(max(0., 1. - abs(fract(p.x) - .5) * 2.), 12.);
  rain *= pow(max(0., sin(p.y * .72 + uTime * 13. * speed + hash(vec2(column, 3.)) * 99.)), 30.);
  c += vec3(.18, .24, .28) * rain * uAtmosphere * .39;
  c = min(c, .80) + .20 * (1. - exp(-5. * max(c - .80, 0.)));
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

function loadImage(filename) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load Neo Tokyo ${filename}.`));
    img.src = new URL(`./neo-tokyo/${filename}`, import.meta.url).href;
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
    this.waveDistance = new Float32Array(4);
    this.waveStrength = new Float32Array(4);
    this.setPalette(0);
    this.disposed = false;
  }

  async load() {
    const [facades, skyline, materials, portrait] = await Promise.all([
      loadImage("facades-v2.png"),
      loadImage("skyline.png"),
      loadImage("shop-materials.webp"),
      loadImage("parasol-host.webp"),
    ]);
    if (this.disposed) return;
    const gl = this.gl;
    this.sceneProgram = this.makeProgram(VERTEX, FRAGMENT);
    this.skyProgram = this.makeProgram(FULLSCREEN_VERTEX, SKY_FRAGMENT);
    this.groundProgram = this.makeProgram(VERTEX, GROUND_FRAGMENT);
    this.bloomProgram = this.makeProgram(FULLSCREEN_VERTEX, BLOOM_FRAGMENT);
    this.postProgram = this.makeProgram(FULLSCREEN_VERTEX, POST_FRAGMENT);
    this.facade = this.texture(facades);
    this.skyline = this.texture(skyline);
    this.materials = this.texture(materials);
    this.signs = this.texture(makeSignAtlas(portrait));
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
      "uWaveDistance",
      "uWaveStrength",
      "uA",
      "uB",
      "uC",
      "uShopLight",
      "uFog",
      "uAudio",
      "uFacade",
      "uMaterials",
      "uSigns",
      "uImage",
      "uResolution",
      "uReflection",
      "uScene",
      "uBloom",
      "uStep",
      "uExtract",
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

  target(width, height, withDepth = true) {
    const gl = this.gl,
      texture = gl.createTexture(),
      framebuffer = gl.createFramebuffer(),
      depth = withDepth ? gl.createRenderbuffer() : null;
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
    if (depth) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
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
    const blurWidth = Math.ceil(width / 5), blurHeight = Math.ceil(height / 5);
    this.bloom = this.target(blurWidth, blurHeight, false);
    this.blur = this.target(blurWidth, blurHeight, false);
    const near = 0.08,
      far = 120,
      f = Math.min(1 / Math.tan(Math.PI / 6), 1.24 * w / h);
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

  setPalette(index) {
    this.palette = paletteRGB[index].map((color) => [...color]);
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
    gl.uniform3fv(u.uA, this.palette[3]);
    gl.uniform3fv(u.uB, this.palette[4]);
    gl.uniform4f(u.uWaveDistance, ...this.waveDistance);
    gl.uniform4f(u.uWaveStrength, ...this.waveStrength);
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
    const target = paletteRGB[paletteIndex];
    const blend = 1 - Math.exp(-dt / 1.85);
    let paletteMoving = false;
    for (let i = 0; i < target.length; i++) {
      const color = target[i];
      for (let j = 0; j < 3; j++) {
        this.palette[i][j] += (color[j] - this.palette[i][j]) * blend;
        if (Math.abs(color[j] - this.palette[i][j]) > 0.002)
          paletteMoving = true;
      }
    }
    const atmosphere = settings.atmosphere / 100;
    this.fog = this.palette[1].map(
      (v, i) => v * (0.19 + 0.27 * atmosphere) + this.palette[0][i] * 0.24 + [0.012, 0.021, 0.027][i],
    );
    const lighting = reducedMotion
      ? { ...audio, beat: audio.beat * 0.30, bass: audio.bass * 0.62, mid: audio.mid * 0.62, high: audio.high * 0.62 }
      : audio;
    this.waveStrength.fill(0);
    if (!reducedMotion) {
      const waves = audio.waves ?? [];
      for (
        let i = 0;
        i < Math.min(this.waveStrength.length, waves.length);
        i++
      ) {
        const wave = waves[i];
        const age = time - wave.time;
        if (age < 0 || age >= BEAT_WAVE_SECONDS) continue;
        // Start beside the camera, then let the light move on in world space.
        this.waveDistance[i] = wave.origin - travel + 3.15 + age * 18.5;
        const fade = 1 - (age / BEAT_WAVE_SECONDS) ** 1.65;
        this.waveStrength[i] = wave.strength * Math.min(1, age / 0.045) * fade;
      }
    }
    const glitch = reducedMotion
      ? 0
      : Math.min(
          0.82,
          Math.max(0, audio.beat - 0.19) * (0.58 + 0.53 * audio.high),
        );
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
      gl.uniform3fv(this.skyProgram.uniforms.uA, this.palette[3]);
      gl.uniform3fv(this.skyProgram.uniforms.uFog, this.fog);
      gl.uniform1f(this.skyProgram.uniforms.uAtmosphere, atmosphere);
      this.bindTexture(this.skyProgram, "uImage", this.skyline, 0);
      this.full(this.skyProgram);
      gl.enable(gl.DEPTH_TEST);
      const p = this.sceneProgram;
      this.common(p, mirror, time, travel, lighting, atmosphere);
      gl.uniform1f(p.uniforms.uGlitch, glitch);
      gl.uniform1f(p.uniforms.uHologramMotion, reducedMotion ? 0 : 1);
      gl.uniform3fv(p.uniforms.uC, this.palette[2]);
      gl.uniform3fv(p.uniforms.uShopLight, this.palette[5]);
      this.bindTexture(p, "uFacade", this.facade, 0);
      this.bindTexture(p, "uSigns", this.signs, 1);
      this.bindTexture(p, "uMaterials", this.materials, 4);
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
        this.common(ground, 1, time, travel, lighting, atmosphere);
        gl.uniform1f(ground.uniforms.uOffset, 0);
        gl.uniform2f(ground.uniforms.uResolution, output.width, output.height);
        this.bindTexture(ground, "uReflection", this.reflection.texture, 2);
        // The floor texture travels with the camera while the geometry stays bounded.
        this.useGeometry(ground, this.floor);
      }
      this.common(p, mirror, time, travel, lighting, atmosphere);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      for (const section of ordered) {
        if (!section.effects.count) continue;
        if (section.hologram)
          gl.uniform4fv(p.uniforms.uHologram, section.hologram);
        gl.uniform1f(
          p.uniforms.uOffset,
          section.index * SECTION_LENGTH - travel,
        );
        this.useGeometry(p, section.effects);
      }
      gl.depthMask(true);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    // Blur only the extracted lights at one fifth resolution. Thin sign strokes
    // keep their sharp core while the surrounding mist picks up a continuous halo.
    const blur = this.bloomProgram;
    const { width, height } = this.bloom;
    gl.useProgram(blur.program);
    gl.viewport(0, 0, width, height);
    for (const [source, dest, dx, dy, extract] of [
      [this.scene, this.bloom, .25 / width, .25 / height, 1],
      [this.bloom, this.blur, 1 / width, 0, 0],
      [this.blur, this.bloom, 0, 1 / height, 0],
    ]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dest.framebuffer);
      this.bindTexture(blur, "uScene", source.texture, 3);
      gl.uniform2f(blur.uniforms.uStep, dx, dy);
      gl.uniform1f(blur.uniforms.uExtract, extract);
      this.full(blur);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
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
    gl.uniform1f(post.uniforms.uBeat, lighting.beat);
    this.bindTexture(post, "uScene", this.scene.texture, 3);
    this.bindTexture(post, "uBloom", this.bloom.texture, 5);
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
