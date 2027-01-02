/**
 * The two small programs of a lit room (room-lit.ts). One draws what is alive in it, each in a quad of its own no larger than itself: a candle's flame, the open hearth's fire and the soup over it.
 * The other draws the room's air in one quad over the whole room. Both take numbers alone each frame: no picture is sent to the card.
 */
/** The side of the noise tile the air is read from, texels; it meets itself at every edge. tools/src/room-light makes it. */
export const AIR_TILE = 64;

const HEAD = `precision highp float;
varying vec2 outTexCoord;
uniform float uTime;
float rand (vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise (vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rand(i), rand(i + vec2(1.0, 0.0)), f.x), mix(rand(i + vec2(0.0, 1.0)), rand(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

/** The room's file of light at a place counted from its upper corner: the card holds a picture's rows from the bottom up. */
const PICTURE = `vec4 picture (vec2 at) { return texture2D(uPictures, vec2(at.x, 1.0 - at.y)); }
`;

/** What `uKind` says is drawn. */
export const ALIVE = { candle: 0, hearth: 1, soup: 2 } as const;

/** The flames' own colours, as the camp fire's (flame-outline.ts FLAME_COLOURS), and the soup's from the painting. */
const TONE = `const vec3 RED = vec3(0.72, 0.17, 0.10);
const vec3 ORANGE = vec3(0.95, 0.43, 0.12);
const vec3 GOLD = vec3(1.0, 0.74, 0.22);
const vec3 PALE = vec3(1.0, 0.94, 0.72);
`;

/**
 * `uSize`: the quad in art px. `uBurn`: light, height, lean, level (room-burn.ts). `uFoot`: where the flame stands in the quad, art px, and its full height and half width.
 * Colours step from one to the next as the painting's do, on a grid of half an art px; the shape itself moves by the screen's pixel.
 */
export const ALIVE_SHADER = `${HEAD}${TONE}uniform float uKind;
uniform vec2 uSize;
uniform vec4 uBurn;
uniform vec4 uFoot;
uniform vec4 uPot;
uniform float uSeed;
// what stands before the fire, cut from the painting, in the room's file of light
uniform sampler2D uPictures;
uniform vec4 uBefore;
${PICTURE}vec3 heatTone (float h) {
  vec3 c = mix(RED, ORANGE, smoothstep(0.10, 0.36, h));
  c = mix(c, GOLD, smoothstep(0.40, 0.66, h));
  return mix(c, PALE, smoothstep(0.66, 0.92, h));
}
vec4 candle (vec2 p) {
  float tall = uFoot.z * uBurn.y;
  float v = (uFoot.y - p.y) / tall;
  float up = clamp(v, 0.0, 1.0);
  float bend = uBurn.z * 3.4 * up * up + up * (3.2 * (noise(vec2(uTime * 6.5 - up * 1.6, uSeed)) - 0.5) + 0.85 * sin(uTime * 9.3 + uSeed - up * 2.0 + 2.0 * sin(uTime * 1.9 + uSeed)));
  float x = p.x - uFoot.x - bend;
  // a drop: round at the wick, thin at the tip, thinner the taller it is pulled
  float wide = uFoot.w * 2.05 * sqrt(up) * pow(1.0 - up, 0.72) * mix(1.12, 0.9, clamp(uBurn.y, 0.0, 1.0));
  float in_ = (wide - abs(x)) / uFoot.w;
  float body = v > 0.0 && v < 1.0 ? smoothstep(0.0, 0.3, in_) : 0.0;
  // its bright heart climbs and sinks as the wick gives it more or less
  float core = smoothstep(0.34, 0.6, in_ + 0.18 * (0.5 - abs(up - 0.34)) + 0.62 * (noise(vec2(up * 1.7 - uTime * 4.7, uSeed + 7.0)) - 0.5));
  vec3 c = mix(ORANGE, GOLD, smoothstep(0.1, 0.34, in_));
  c = mix(c, PALE, core);
  c = mix(c, vec3(0.55, 0.42, 0.55), (1.0 - smoothstep(0.0, 0.16, up)) * 0.55);
  float a = body * (0.55 + 0.45 * smoothstep(0.02, 0.2, up)) * (1.0 - 0.35 * smoothstep(0.72, 1.0, up));
  // its wick
  float wick = step(abs(p.x - uFoot.x - 0.2), 0.45) * step(-1.6, v * tall) * step(v * tall, 1.1);
  c = mix(c, vec3(0.16, 0.08, 0.07), wick);
  a = max(a, wick);
  // the air right round it shines
  vec2 off = (p - vec2(uFoot.x + bend * 0.5, uFoot.y - tall * 0.45)) / vec2(7.0, 8.5);
  float halo = pow(max(0.0, 1.0 - length(off)), 2.0) * 0.34 * uBurn.x;
  return vec4(c * a + vec3(1.0, 0.62, 0.24) * halo, a);
}
vec4 hearth (vec2 p) {
  vec2 q = (p - uPot.xy) / uPot.zw;
  float lean = uBurn.z * (1.0 - 0.5 * smoothstep(0.6, 1.0, abs(uBurn.z)));
  float x = p.x - uFoot.x;
  float side = abs(x) / uFoot.w;
  // the logs lie as a shallow bowl: the fire comes out of its middle lowest
  float foot = uFoot.y - 3.0 * side * side + 1.6 * (noise(vec2(p.x * 0.45, uTime * 1.6 + uSeed)) - 0.5);
  float over = foot - p.y;
  float full = uFoot.z * uBurn.y;
  float v = over / full;
  float up = clamp(v, 0.0, 1.3);
  // every size of a tongue goes with the fire's own height, or a low fire is one lump: s is 1 for a fire of 11 px
  float s = 11.0 / uFoot.z;
  // a tongue that comes to the pot's bottom lies over along it
  x -= lean * 3.2 * up / s + clamp(x / 5.0, -1.0, 1.0) * smoothstep(1.3, 1.0, q.y) * up;
  // air drawn in from both sides, and eddies that carry a tongue aside as it climbs
  x += (noise(vec2(p.x * 0.13 * s + uSeed, over * 0.12 * s - uTime * 2.6)) - 0.5) * 2.4 * up / s;
  // low over the whole bed, a little higher in its middle
  float u = x / (uFoot.w * (1.06 - 0.3 * up));
  // each tongue has its own place on the bed and its own height, which comes and goes; a low fire's do so fast
  float own = smoothstep(0.24, 0.72, noise(vec2(x * 0.36 * s + 3.0 + 0.5 * sin(uTime * 0.7), uTime * 2.3)));
  float lick = noise(vec2(x * 0.7 * s + 11.0, over * 0.2 * s - uTime * 6.0));
  float h = (1.0 - u * u * u * u) * (0.1 + 0.24 * uBurn.w + 0.74 * own) * (1.0 - 0.25 * u * u) - 0.94 * up + (lick - 0.5) * (0.42 + 0.5 * up);
  // it lets go of the logs: thin over them, so they are seen glowing under it
  h -= 0.24 * (1.0 - smoothstep(0.1, 0.34 * full, over));
  h *= smoothstep(-1.0, 1.0, over) * smoothstep(1.2, 0.95, v);
  // it licks the pot's bottom and does not climb its sides, and it stays between the stones
  h *= smoothstep(0.5, 0.86, q.y) * smoothstep(uFoot.w * 1.4, uFoot.w * 1.15, abs(p.x - uFoot.x));
  float before = picture(uBefore.xy + (floor(p) + 0.5) / uSize * uBefore.zw).a;
  float a = smoothstep(0.05, 0.34, h) * (0.72 + 0.28 * smoothstep(0.2, 0.6, h));
  vec3 c = heatTone(h);
  // the glowing marks of the painted wood swell and sink by themselves, each in its own time; its dark sides stay dark
  float ember = before * 2.0 * smoothstep(0.35, 0.8, noise(floor(p / 3.0) * 1.7 + vec2(0.0, uTime * 0.35)));
  float near = length(vec2((p.x - uFoot.x) / (uFoot.w * 1.45), (p.y - uFoot.y + 0.45 * uFoot.z) / 12.0));
  float glow = pow(max(0.0, 1.0 - near), 1.6) * 0.13 * uBurn.x * smoothstep(1.0, 6.0, over);
  // the hollow between the logs is a bed of coals: it glows dull red, brighter and darker in patches that wander
  float bed = 1.0 - smoothstep(0.35, 1.0, length(vec2((p.x - uFoot.x) / (uFoot.w * 0.72), (p.y - uFoot.y + 4.0) / 6.5)));
  bed *= (0.45 + 0.55 * smoothstep(10.0, 3.0, over)) * (0.2 + 0.8 * smoothstep(0.3, 0.75, noise(vec2(p.x * 0.42 + 5.0, p.y * 0.5 - uTime * 0.3))));
  // and the whole of it breathes: it swells and sinks over some seconds, no patch with the next, deepest when little wood is left and the flames hide none of it
  float swell = 0.5 + 0.34 * sin(uTime * 0.95 + p.x * 0.035) + 0.16 * sin(uTime * 0.57 + p.x * 0.1 + p.y * 0.2);
  float breath = mix(1.0, 0.38 + 1.24 * swell * swell * (3.0 - 2.0 * swell), 0.9 - 0.45 * uBurn.w);
  ember *= breath;
  bed *= breath;
  vec3 coals = vec3(1.0, 0.42, 0.12) * glow + vec3(0.72, 0.22, 0.04) * ember * (0.55 + 0.4 * uBurn.w) + vec3(0.5, 0.11, 0.02) * bed * (0.45 + 0.4 * uBurn.w);
  vec4 fire = vec4(c * a + coals * (1.0 - a), a);
  // no flame is ever before the pot; its bottom and its lower sides take the light from under them instead, the more the fire gives
  float under = smoothstep(0.2, 1.0, q.y) * smoothstep(0.5, 1.0, length(q)) * (0.8 + 0.4 * noise(vec2(p.x * 0.12, uTime * 2.3)));
  float from = clamp(1.0 + 0.5 * uBurn.z * q.x, 0.5, 1.5);
  vec4 pot = vec4(vec3(0.74, 0.29, 0.075) * under * from * uBurn.x, 0.0);
  return before > 0.75 ? pot : fire;
}
// the soup lies down in its pot: uFoot is its middle and its two half widths
vec4 soup (vec2 p) {
  vec2 q = (p - uFoot.xy) / uFoot.zw;
  float d = length(q);
  float a = smoothstep(1.03, 0.97, d);
  if (a <= 0.0) return vec4(0.0);
  float heat = uBurn.x;
  float drift = uTime * 0.22 * heat;
  vec2 w = (p - uFoot.xy) * vec2(1.0, 1.75);
  float swirl = noise(w * 0.22 + vec2(drift, 3.0 - drift * 0.6)) * 0.6 + noise(w * 0.5 + vec2(9.0 - drift, drift)) * 0.4;
  vec3 c = mix(vec3(0.42, 0.20, 0.075), vec3(0.72, 0.41, 0.15), floor(swirl * 5.0 + 0.5) / 5.0);
  // what swims in it: five pieces, no two alike in size, shape or colour, each carried its own slow way and sinking a little and coming up by itself
  for (int i = 0; i < 5; i++) {
    float n = float(i);
    vec3 is = i == 0 ? vec3(-4.3, -1.5, 2.3) : i == 1 ? vec3(0.9, 2.4, 1.45) : i == 2 ? vec3(5.6, 0.9, 1.75) : i == 3 ? vec3(1.9, -2.6, 1.0) : vec3(-2.7, 2.9, 0.95);
    vec3 lump = i == 0 ? vec3(0.78, 0.58, 0.28) : i == 1 ? vec3(0.76, 0.33, 0.10) : i == 2 ? vec3(0.64, 0.40, 0.17) : i == 3 ? vec3(0.72, 0.56, 0.30) : vec3(0.42, 0.40, 0.14);
    vec2 at = is.xy + vec2(3.2, 1.8) * (vec2(noise(vec2(uTime * 0.13 * heat + n * 9.1, n)), noise(vec2(n + 4.0, uTime * 0.11 * heat + n * 5.3))) - 0.5);
    vec2 r = (w - at) / is.z;
    r.x *= 0.78;
    float l = length(r) * (1.0 + 0.5 * (noise(r * 1.3 + n * 3.7) - 0.5));
    float sunk = 0.55 * noise(vec2(uTime * 0.21 * heat + n * 2.3, n * 1.9));
    c = mix(c, c * 0.55, smoothstep(1.6, 1.0, length(r - vec2(0.1, 0.5))) * 0.7 * (1.0 - sunk));
    c = mix(c, lump * (0.72 + 0.34 * step(r.y + 0.3 * r.x, -0.12)), smoothstep(1.06, 0.84, l) * (1.0 - sunk));
  }
  // bubbles: each place has its turns, more of them the hotter the fire; one swells, shines and is gone
  for (int i = 0; i < 5; i++) {
    float n = float(i);
    float turn = uTime * (0.34 + 0.07 * n) + n * 0.37;
    float k = floor(turn), t = fract(turn);
    if (rand(vec2(k, n * 7.0 + 1.0)) > 0.15 + 0.75 * heat) continue;
    vec2 at = vec2(rand(vec2(k, n)) * 13.0 - 6.5, rand(vec2(n, k + 5.0)) * 7.0 - 3.5);
    float size = 0.5 + 1.25 * smoothstep(0.0, 0.7, t);
    float l = length(w - at);
    float live = step(t, 0.72);
    float ring = smoothstep(size + 0.45, size, l);
    c = mix(c, c * 0.62, ring * live * 0.9);
    c = mix(c, vec3(0.93, 0.66, 0.34), smoothstep(size, size - 0.5, l) * live * 0.75);
    // the ring it leaves
    float gone = (t - 0.72) / 0.28;
    c += vec3(0.16, 0.10, 0.05) * smoothstep(0.55, 0.0, abs(l - size - 2.2 * gone)) * (1.0 - live) * (1.0 - gone);
  }
  // down in the pot: the near lip and the walls keep their shade on it, and the far edge takes the light
  float near = smoothstep(0.15, 1.0, q.y + 0.10 * (1.0 - q.x * q.x));
  c *= 1.0 - 0.72 * near;
  c *= 1.0 - 0.5 * smoothstep(0.68, 1.0, d);
  float far = smoothstep(0.80, 0.90, d) * smoothstep(0.99, 0.93, d) * smoothstep(-0.25, -0.75, q.y);
  c += vec3(0.50, 0.34, 0.17) * far * (0.75 + 0.25 * heat);
  return vec4(c * a, a);
}
void main () {
  vec2 p = vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uSize;
  // on half an art px, so an edge is as crisp as the painting's
  vec2 g = (floor(p * 2.0) + 0.5) * 0.5;
  gl_FragColor = uKind < 0.5 ? candle(g) : uKind < 1.5 ? hearth(g) : soup(g);
}`;

/** How many flames the air knows at most: the fire, a lantern and two candles. */
export const AIR_FLAMES = 4;
/**
 * The room's air: a veil that is thicker the farther back a place lies, the lit haze of each flame, as strong as the flame is now, and by day the sun's ray from the window to its patch. Its cloud is a
 * tile of noise read twice, drifting, pushed by an opened door and rising over a fire.
 */
export const AIR_SHADER = `precision highp float;
varying vec2 outTexCoord;
uniform sampler2D uPictures;
uniform float uTime;
uniform vec2 uSize;
uniform vec4 uBack;
uniform vec4 uDark;
uniform float uWall;
uniform vec4 uNoise;
uniform float uNight;
uniform float uGust;
uniform float uFlash;
uniform vec4 uFlame[${AIR_FLAMES}];
uniform vec4 uReach[${AIR_FLAMES}];
uniform vec4 uPot;
uniform vec4 uGlass;
uniform vec4 uLow;
uniform vec4 uSun;
${PICTURE}vec3 tile (vec2 q) { return picture(uNoise.xy + fract(q) * uNoise.zw).rgb; }
float band (float n) { return smoothstep(0.0, 0.5, n) * smoothstep(1.0, 0.5, n); }
void main () {
  vec2 p = vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uSize;
  float back = picture(uBack.xy + p / uSize * uBack.zw).a;
  vec2 way = vec2(uTime * 2.3 + uGust * 16.0, -uTime * 1.1);
  float a = tile((p + way) / ${(AIR_TILE * 3.1).toFixed(1)}).r;
  float b = tile((p * vec2(1.0, 1.35) - way * 1.7 + 40.0 * a) / ${(AIR_TILE * 1.45).toFixed(1)}).g;
  float cloud = 0.62 * a + 0.38 * b;
  vec3 add = vec3(0.0);
  float lit = 0.0;
  if (uNight > 0.0) {
    // warm air climbs in wisps: the light is seen in them; the same for every flame, so worked out once
    float rise = tile((p + vec2(way.x * 0.6 + 9.0 * a, uTime * 7.0)) / ${(AIR_TILE * 1.9).toFixed(1)}).b;
    float wisp = smoothstep(0.30, 0.78, 0.62 * rise + 0.38 * cloud);
    for (int i = 0; i < ${AIR_FLAMES}; i++) {
      vec4 f = uFlame[i], r = uReach[i];
      vec2 off = (p - f.xy) / vec2(r.x, p.y < f.y ? r.y : r.z);
      float q = length(off);
      if (q >= 1.0 || f.z <= 0.0) continue;
      float n = 1.0 - q * q * (3.0 - 2.0 * q);
      float thick = pow(n, 1.35) * mix(1.0, i == 0 ? 0.12 + 1.75 * wisp : 0.55 + 0.8 * wisp, min(1.0, q * (i == 0 ? 2.6 : 1.6))) * f.z * r.w * uNight;
      lit += n * f.z;
      // whitest at the flame, a deeper amber where it thins: light in air, so it only adds
      vec2 pot = (p - uPot.xy) / uPot.zw;
      if (i == 0) thick *= 0.15 + 0.85 * smoothstep(0.85, 1.35, length(pot));
      add += mix(vec3(1.0, 0.44, 0.13), vec3(1.0, 0.64, 0.30), n) * thick * (1.0 - 0.5 * thick);
    }
  }
  // the veil: soft, cooler than the boards behind it, gone by the front of the room and where a flame lights the air. By night it is as dark as the place it hangs in, so it softens and lifts nothing
  float bank = smoothstep(0.30, 0.68, cloud);
  float veil = back * mix(0.35 + 1.3 * cloud, 0.25 + 1.5 * bank, uNight) * mix(0.06, 0.29 * smoothstep(0.0, 46.0, p.y), uNight) * (1.0 - 0.9 * min(1.0, 1.6 * lit));
  vec3 tone = mix(vec3(0.60, 0.64, 0.68), picture(uDark.xy + p / uSize * uDark.zw).rgb * mix(vec3(0.50, 0.345, 0.195), vec3(0.33, 0.25, 0.20), smoothstep(uWall + 6.0, uWall - 2.0, p.y)), uNight);
  add += tone * (1.0 + 0.40 * uNight * bank) * veil;
  // a stroke outside is seen in the air too, most by the glass
  if (uFlash > 0.0) { float w = max(0.0, 1.0 - length((p - uGlass.xy) * vec2(0.9, 1.0)) / 290.0); add += vec3(0.42, 0.50, 0.66) * uFlash * (0.12 + 0.88 * w * w) * (0.35 + cloud) * 0.24; }
  float keep = 1.0 - veil;
  if (uSun.w > 0.0) {
    // from the glass down to the patch: its middle, its half width and its edges go from the one to the other
    float s = (p.y - uGlass.y) / (uLow.y - uGlass.y);
    if (s > 0.0 && s < 1.0) {
      float mid = mix(uGlass.x, 0.5 * (uLow.x + uLow.z), s);
      float half_ = mix(uGlass.z, 0.5 * (uLow.z - uLow.x), s);
      float u = (p.x - mid) / half_;
      // the two panes' light, and the bar between them
      float side = smoothstep(1.06, 0.8, abs(u)) * mix(1.0, smoothstep(0.02, 0.2, abs(u)), 0.55);
      float along = smoothstep(0.0, 0.10, s) * mix(1.0, 0.42, s) * smoothstep(1.0, 0.84, s);
      float ray = side * along * (0.55 + 0.9 * cloud) * uSun.w;
      add += uSun.rgb * ray * (1.0 - 0.3 * ray);
      keep *= 1.0 - 0.3 * ray;
    }
  }
  gl_FragColor = vec4(add, 1.0 - keep);
}`;
