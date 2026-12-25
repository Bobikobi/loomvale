/**
 * The lake by day (picked by the owner 24.12, record frame valley-day-lake-1224): the water's own colour as one ramp of close teal tones, laid over the painted water by a stippled cover
 * that lets the painter's warm bed through at the bank. The body stands on slow basins and patches, two sets of thin wisps cross on it, short chains of light ride it and a broken line rolls in to the bank.
 *
 * It is text for the still water's one shader (waterstill.ts), with the numbers of DAY written in as constants: no pass, no texture and no uniform of its own.
 * Every part is times (1 - uNightK) and skipped whole at full night, where the approved night's water runs as it was; through dusk the one turns into the other.
 * The picture is these numbers: waterday.test.ts holds them, and a change to one is a new look for the owner.
 */
type V2 = readonly [number, number];
type V3 = readonly [number, number, number];

/** The day's numbers. Lengths in art pixels, times in seconds, colours as shares of the hour's light (0 to 1). */
export type DayNumbers = {
  /** the ramp's three colours, light to deep, and how many tones it is cut into */
  ramp: { shal: V3; mid: V3; deep: V3; tones: number };
  /** how much of the painting the colour covers: `bank` at the bank over a warm bed, whole past `to`; `murk` is the plate's red over its blue from which a bed is warm */
  cover: { bank: number; from: number; to: number; murk: V2 };
  /** the place on the ramp: `shal` at the bank to `deep` over the distances `drop`, moved by `shoal` where a light patch lies, the tones' cut grained by `grain`; a body of strength `whole` has all of the drop */
  depth: { shal: number; deep: number; drop: V2; shoal: number; grain: number; whole: number };
  /** the basins that stand still (their length and strength), the fine tear, and the drift of all that rides the wind (art px a second) */
  body: { basin: number; basinK: number; tear: number; drift: number };
  patch: { size: V2; sharp: number; k: number };
  /** what the painting's own brightness leaves in the tone: strength, the brightness that counts as 1, and the bounds */
  own: { k: number; mean: number; lo: number; hi: number };
  /** the wisps: two sets (length and thickness, strength, slant in radians), the fine mottle and the light thread where they meet */
  weave: { a: V2; aSlant: number; b: V2; bSlant: number; k: number; mottle: number; thread: number };
  /** a second hue of the same lightness in broad fields */
  tint: { rgb: V3; k: number };
  /** where the chains gather: the least and the most of them, and the cut on patches and basins */
  gather: { lo: number; hi: number; cut: number };
  /** the chains of light: places in a row, how many places are lit, half length, slope, life, strength, and `bright` times that in what it adds of the hour's light */
  chain: { cell: V2; share: number; len: number; slope: number; life: number; k: number; bright: number };
  /** the line that rolls in to the bank: how far out it starts, the lines' distance and speed, the gaps' length, how much of it stands, how far it strays, the share of the bank that has one; `foam` is the bank foam's strength */
  shore: { reach: number; every: number; speed: number; gap: number; stands: number; stray: number; bank: number; k: number; foam: number };
  /**
   * The colour the lake is held to through the hour's light and grade (dayTint): the hue in degrees and the saturation of its middle colour on the screen, `high` by a high sun, and by a low one `dusk` and `dawn`. A low sun's hue
   * leaves the high one by `turn` degrees for each unit of mean light under 1, at most `most`: from teal toward the night's blue in the evening, and back from it in the morning.
   */
  hue: { high: V2; dusk: { sat: number; turn: number; most: number }; dawn: { sat: number; turn: number; most: number } };
  /** by a low sun (whole where uNoon is 0, none from `gone`) the red of the pale wisps is at most `red` of their green: a warm light lifts them most, and they lay on the lake as a grey veil at 17:30 */
  low: { gone: number; red: number };
};

export const DAY: DayNumbers = {
  ramp: { shal: [0.426, 0.584, 0.542], mid: [0.256, 0.451, 0.429], deep: [0.127, 0.339, 0.345], tones: 16 },
  cover: { bank: 0.25, from: 6, to: 22, murk: [-0.02, 0.1] },
  depth: { shal: 0.42, deep: 0.75, drop: [4, 11], shoal: 3, grain: 1, whole: 0.7 },
  body: { basin: 170, basinK: 0.04, tear: 0.05, drift: 2.2 },
  patch: { size: [52, 30], sharp: 8, k: 0.05 },
  own: { k: 0.12, mean: 0.38, lo: 0.7, hi: 1.6 },
  weave: { a: [19, 3], aSlant: 0.42, b: [12, 2.5], bSlant: -0.3, k: 0.15, mottle: 0.16, thread: 0.2 },
  tint: { rgb: [0.258, 0.39, 0.412], k: 0.75 },
  gather: { lo: 0.04, hi: 1, cut: 0.65 },
  chain: { cell: [34, 22], share: 1, len: 8, slope: 0.45, life: 5, k: 1.6, bright: 3 },
  shore: { reach: 22, every: 10, speed: 2, gap: 37, stands: 0.55, stray: 5, bank: 0.6, k: 0.9, foam: 1.2 },
  hue: { high: [179.515, 0.64], dusk: { sat: 0.55, turn: 18, most: 12 }, dawn: { sat: 0.66, turn: 45, most: 18 } },
  low: { gone: 0.6, red: 0.44 },
};

/** a number as the shader's text: never without a point */
const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(Number(n.toFixed(5))));
const v = (a: readonly number[]): string => `vec${a.length}(${a.map(f).join(', ')})`;
const LUMA = 'vec3(0.2126, 0.7152, 0.0722)';
/** a colour this near its target (dayTint: 1 is 10 degrees of hue, or 0.1 of saturation) keeps the light as it is */
const D_NEAR = 0.06;

/**
 * How much of the painting the day's colour covers at this pixel (`wCover`, 0 at full night), for both passes. Under a whole cover nothing of the painting shows: the darks' pass ends there.
 * Reads `a`, `dS`, `dA`, `uvCell`; `rim` is the distance up to which the bank's outline is smooth.
 */
export function dayCover(D: DayNumbers, rim: number): string {
  return `  // the lake by day (waterday.ts)
  float wCover = 0.0;
  float wDS = 0.0; // the bank's distance in art px; past the smooth rim the field is one texel to 4 art px, so its steps are grained
  vec3 wOwn = vec3(0.0);
  if (uNightK < 1.0) {
    float wGs = hash(a + 5.9);
    wDS = (dS + (wGs - 0.5) * 1.2 * smoothstep(${f(rim - 1)}, ${f(rim + 1)}, dA)) * uFieldCell / uArt;
    wOwn = texture2D(uPlate, uvCell).rgb;
    // low at the bank where the painter drew a warm bed under shallow water, whole over painted blue water; stippled, never a soft blend
    float wCv = mix(${f(D.cover.bank)}, 1.0, smoothstep(${f(D.cover.from)}, ${f(D.cover.to)}, wDS));
    wCv = mix(max(wCv, smoothstep(0.0, ${f(D.cover.from + 4)}, wDS)), wCv, smoothstep(${f(D.cover.murk[0])}, ${f(D.cover.murk[1])}, wOwn.r - wOwn.b));
    wCover = clamp(floor(wCv * 4.0 + fract(wGs * 5.3 + 0.31)) / 4.0, 0.0, 1.0) * smoothstep(0.0, 0.75, dS) * (1.0 - uNightK);
    if (uPass < 0.5 && wCover >= 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  }
`;
}

/**
 * The day's colour (`wCol`), its rolling line (`wCrest`) and its chains of light (`wChain`), for the lights' pass alone (after the darks' pass has returned).
 * Reads `a`, `t`, `W`, `dS`, `dT`, `nf`, `strength`, `sMid`, `flow` and what dayCover left; `thing` is the edge of the wet band round what stands in the water.
 */
export function dayBody(D: DayNumbers, thing: V2): string {
  const { ramp, depth, body, patch, own, weave, tint, gather, chain, shore } = D;
  const cs = (r: number): string => `vec2(${f(Math.cos(r))}, ${f(Math.sin(r))})`;
  return `  vec3 wCol = vec3(0.0);
  float wCrest = 0.0;
  float wChain = 0.0;
  if (uNightK < 1.0) {
    vec2 wDrift = normalize(W) * ${f(body.drift)} * t;
    // grain: white noise per art px and per two
    float wG = 0.6 * hash(a + 3.7) + 0.4 * hash(floor(a * 0.5) + 9.1);
    // basins: the body's own deeps and shoals, two bent sines that stand still
    float wBasin = 0.5 + 0.25 * (sin(TAU * dot(a, vec2(0.83, 0.56)) / ${f(body.basin)} + 1.3) + sin(TAU * dot(a, vec2(-0.42, 0.91)) / ${f(body.basin * 0.61)} + 4.1 + 1.9 * sin(TAU * dot(a, vec2(0.3, 0.2)) / ${f(body.basin)})));
    // patches: one lookup that rides the drift, cut near its middle into a crisp light side and dark side
    vec2 wB1 = a - wDrift;
    float wPn = vnoise(wB1 / ${v(patch.size)} + 61.3 + 1.7 * vec2(wBasin, -wBasin));
    float wKind = min(1.0, strength / ${f(depth.whole)}); // a lake or a river has the whole drop; a stream or a pool stays shallow
    float wIn = smoothstep(0.0, ${f(D.cover.to)}, wDS);
    float wDrop = smoothstep(${f(depth.drop[0])}, ${f(depth.drop[1])}, wDS - ${f(depth.shoal)} * (2.0 * wPn - 1.0)) * wKind; // a light patch is a shoal: the drop comes later under it
    float wZ = mix(${f(depth.shal)}, ${f(depth.deep)}, wDrop)
      + (${f(body.basinK)} * (2.0 * wBasin - 1.0) - ${f(patch.k)} * clamp((wPn - 0.5) * ${f(patch.sharp)}, -0.5, 0.5) + ${f(body.tear)} * (2.0 * nf - 1.0)) * wIn
      - ${f(own.k)} * (clamp(dot(wOwn, ${LUMA}) / ${f(own.mean)}, ${f(own.lo)}, ${f(own.hi)}) - 1.0);
    // the weave: two sets of thin wisps that cross on a slant, one with the drift and one a little against it, and a fine mottle
    vec2 wC1 = ${cs(weave.aSlant)};
    vec2 wV1 = vec2(dot(wB1, wC1), wB1.y * wC1.x - wB1.x * wC1.y);
    wV1.y += 2.2 * sin(wV1.x * ${f(1.7 / weave.a[0])} + 1.5 * TAU * wPn);
    float wN1 = vnoise(wV1 / ${v(weave.a)} + vec2(11.3, 5.9 + 0.10 * t));
    vec2 wB2 = a + 0.35 * wDrift;
    vec2 wC2 = ${cs(weave.bSlant)};
    vec2 wV2 = vec2(dot(wB2, wC2), wB2.y * wC2.x - wB2.x * wC2.y);
    wV2.y += 1.8 * sin(wV2.x * ${f(1.9 / weave.b[0])} + 1.1 * TAU * wPn + 2.0);
    float wN2 = vnoise(wV2 / ${v(weave.b)} + vec2(37.1, 21.7 - 0.08 * t));
    float wN3 = vnoise(wB1 / vec2(2.1, 1.5) + vec2(3.3, 8.1));
    float wThread = smoothstep(0.80, 1.0, 1.0 - abs(2.0 * wN1 - 1.0)) * smoothstep(0.45, 0.75, wN2);
    wZ -= (${f(2 * weave.k)} * (wN1 - 0.5 + 0.8 * (wN2 - 0.5)) + ${f(2 * weave.mottle)} * (wN3 - 0.5) + ${f(weave.thread)} * wThread) * wIn;
    // the tone: the place on the ramp cut into its few tones, the cut grained
    float wQt = clamp(floor(wZ * ${f(ramp.tones)} + (wG - 0.5) * ${f(depth.grain)} + 0.5) / ${f(ramp.tones)}, 0.0, 1.0);
    wCol = wQt < 0.5 ? mix(${v(ramp.shal)}, ${v(ramp.mid)}, wQt * 2.0) : mix(${v(ramp.mid)}, ${v(ramp.deep)}, wQt * 2.0 - 1.0);
    float wHue = smoothstep(0.30, 0.70, 0.55 * wPn + 0.45 * wN2 + 0.10 * (wG - 0.5));
    wCol = mix(wCol, ${v(tint.rgb)} * (dot(wCol, ${LUMA}) / dot(${v(tint.rgb)}, ${LUMA})), ${f(tint.k)} * wHue * wIn);
    wCol *= 1.0 - 0.07 * (1.0 - smoothstep(${f(thing[0])}, ${f(thing[1])}, dT)); // the wet band round what stands in the water
    // lines that roll in to the bank, from the bank's own smooth distance. Two bent sines of unlike length cut the gaps, a wide lookup leaves whole stretches of the bank without a line, and the line strays from the bank's curve
    float wDb = dS * uFieldCell / uArt;
    if (wDb > 3.0 && wDb < ${f(shore.reach)}) {
      float wG1 = sin(TAU * (a.x * 0.9 + a.y * 1.1) / ${f(shore.gap)} + 5.0 * wPn);
      float wG2 = sin(TAU * (a.y - a.x * 0.7) / ${f(0.43 * shore.gap)} + 1.7 + 9.0 * wPn);
      float wRp = fract((wDb + ${f(shore.stray)} * (2.0 * wPn - 1.0) + 1.2 * wG1) / ${f(shore.every)} + t * ${f(shore.speed / shore.every)});
      if (wRp < ${f(1.3 / shore.every)} && 0.6 * wG1 + 0.4 * wG2 > ${f(1 - 2 * shore.stands)} && wN3 > 0.36)
        wCrest = (0.55 + 0.45 * step(0.5, fract(wG * 7.9 + 0.17))) * smoothstep(${f(0.96 - shore.bank)}, ${f(1.04 - shore.bank)}, vnoise(a / vec2(46.0, 30.0) + vec2(71.0, 13.0)))
          * (1.0 - smoothstep(${f(0.35 * shore.reach)}, ${f(shore.reach)}, wDb)) * smoothstep(3.0, 7.0, wDb);
    }
    // chains: a few specks of 1 and 2 cells along a short slanting arc, as the back of one ripple catches the sun; two sets of places, each chain with its own life. They gather on the patches' tops and ride them
    float wGather = mix(${f(gather.lo)}, ${f(gather.hi)}, smoothstep(${f(gather.cut - 0.05)}, ${f(gather.cut + 0.05)}, 0.5 * wPn + 0.5 * wBasin));
    vec2 wCs = ${v(chain.cell)};
    for (int i = 0; i < 2; i++) {
      float fi = float(i);
      vec2 wCc = floor((wB1 + fi * 0.5 * wCs) / wCs);
      float wCt = t / ${f(chain.life)} + 7.0 * hash(wCc + vec2(5.5 + 31.0 * fi, 5.5));
      float wCk = floor(wCt);
      if (hash(wCc + vec2(wCk * 1.3 + 31.0 * fi, wCk * 2.1 + 3.1)) >= ${f(chain.share)} * wGather) continue;
      float wCh = hash(wCc + vec2(wCk * 1.7 + 9.7, 9.7 + 31.0 * fi));
      // the chain's middle rides the drift and falls on whole cells by its own fraction, so no two chains step on the same frame
      vec2 wCd = a - floor((wCc - fi * 0.5 + 0.5 + vec2(0.24 * (wCh - 0.5), 0.2 * (fract(wCh * 17.0) - 0.5))) * wCs + vec2(fract(wCh * 29.0), fract(wCh * 53.0)) + wDrift);
      float wCl = ${f(chain.len)} * (0.45 + 0.55 * fract(wCh * 41.0));
      float wCm = ${f(chain.slope)} * (1.7 * fract(wCh * 7.3) - 0.35);
      float wCn = floor(wCd.x * 0.5);
      float wCq = hash(vec2(wCn + wCc.x * 13.0 + 1.1, wCc.y * 7.0 + wCk + 31.0 * fi));
      float wCy = floor(wCm * wCd.x - 0.035 * wCd.x * wCd.x + 0.5 + 1.6 * (wCq - 0.5));
      float wCo = wCd.x - 2.0 * wCn; // 0 or 1: the left or the right cell of a pair
      float wCv2 = pow(max(sin(3.14159 * fract(wCt)), 0.0), 0.5) * (0.45 + 0.75 * fract(wCq * 91.0));
      if (abs(wCd.x) <= wCl && wCd.y == wCy && fract(wCq * 23.0) < 0.62 && !(fract(wCq * 57.0) < 0.55 && wCo > 0.5)) wChain = max(wChain, wCv2);
      // a fainter speck two cells beside the chain here and there
      if (abs(wCd.x + 1.0) <= 1.2 * wCl && wCd.y == wCy + (fract(wCh * 63.0) > 0.4 ? -2.0 : 2.0) && fract(wCq * 131.0) < 0.30 && wCo < 0.5) wChain = max(wChain, 0.42 * wCv2);
    }
    wChain *= sMid * flow * ${f(chain.k)};
  }
`;
}

/** The day's colour as the hour's light takes it, after dayBody and for the lights' pass alone: the wisps' red by a low sun, then the hour's own tint (`uDay`, dayTint). */
export function dayHue(D: DayNumbers): string {
  return `    wCol.r = mix(wCol.r, min(wCol.r, ${f(D.low.red)} * wCol.g), 1.0 - smoothstep(0.0, ${f(D.low.gone)}, uNoon));
    wCol *= uDay;
`;
}

type Rgb = [number, number, number];
const lumaOf = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

/** The hue in degrees and the saturation (1 less the least channel over the most) of a colour. */
export function hueSat(c: readonly number[]): V2 {
  const [r, g, b] = c as Rgb;
  const top = Math.max(r, g, b, 1e-6);
  const span = Math.max(top - Math.min(r, g, b), 1e-6);
  const h = top === r ? ((g - b) / span) * 60 : top === g ? 120 + (60 * (b - r)) / span : 240 + (60 * (r - g)) / span;
  return [(h + 360) % 360, span / top];
}

/** How far the sun is low: 1 where burnOf's high sun is 0, none from `low.gone` (the same curve the shader takes in dayHue). */
const lowSun = (D: DayNumbers, noon: number): number => {
  const t = Math.min(1, Math.max(0, noon / D.low.gone));
  return 1 - t * t * (3 - 2 * t);
};

/** The lake's middle colour before its light: half way down the ramp to the deep, with half of the second hue. `noon` is burnOf's high sun. */
export function dayMiddle(D: DayNumbers, noon: number): Rgb {
  const { ramp, tint, low } = D;
  const c = [0, 1, 2].map((i) => (ramp.mid[i]! + ramp.deep[i]!) / 2);
  const k = lumaOf(c) / lumaOf(tint.rgb);
  const m = c.map((x, i) => x + (tint.rgb[i]! * k - x) * tint.k * 0.5) as Rgb;
  m[0] += (Math.min(m[0], low.red * m[1]) - m[0]) * lowSun(D, noon);
  return m;
}

/** What the lake's middle colour is held to at an hour: `light` the flat ground light, `noon` the high sun, `east` that the sun stands in the east. */
export function dayTarget(D: DayNumbers, light: readonly number[], noon: number, east: boolean): V2 {
  const { high, dusk, dawn } = D.hue;
  const low = east ? dawn : dusk;
  const mean = (light[0]! + light[1]! + light[2]!) / 3;
  const k = lowSun(D, noon);
  return [high[0] + Math.min(low.most, Math.max(0, 1 - mean) * low.turn) * k, high[1] + (low.sat - high[1]) * k];
}

/**
 * The hour's own tint of the day's colour. The light's colour and the grade of the picture change with the hour, the season and the weather, and each turned the lake its own way: a grey veil at 17:30, slate blue at 19:30, green-grey at
 * 11:30. This looks through both (`seen`: a colour before the grade to the colour on the screen) and finds the multiplier that lays the lake's middle colour on its target, its brightness kept. At 13:00, the hour the look was picked at,
 * the colour is on its target and the tint is exactly 1. A few dozen sums, once when the hour's light is laid.
 */
export function dayTint(D: DayNumbers, h: { light: readonly number[]; noon: number; dir: readonly number[] }, seen: (c: Rgb) => readonly number[]): Rgb {
  const lit = dayMiddle(D, h.noon).map((x, i) => x * h.light[i]!) as Rgb;
  const want = dayTarget(D, h.light, h.noon, h.dir[0]! > 0);
  const luma = lumaOf(lit);
  const tintOf = (r: number, b: number): Rgb => {
    const t: Rgb = [Math.exp(r), 1, Math.exp(b)];
    const k = luma / lumaOf(lit.map((x, i) => x * t[i]!));
    return [t[0] * k, k, t[2] * k];
  };
  // how far a tint is from the target: 10 degrees of hue weigh as 0.1 of saturation
  const off = (r: number, b: number): V2 => {
    const t = tintOf(r, b);
    const [hue, sat] = hueSat(seen(lit.map((x, i) => x * t[i]!) as Rgb));
    return [((((hue - want[0] + 540) % 360) - 180) / 10), (sat - want[1]) * 10];
  };
  const far = (e: V2): number => Math.hypot(e[0], e[1]);
  let r = 0;
  let b = 0;
  let e = off(r, b);
  if (far(e) < D_NEAR) return [1, 1, 1];
  // Newton's steps on two unknowns, each halved until it helps
  for (let n = 0; n < 12 && far(e) > 0.005; n++) {
    const d = 0.01;
    const er = off(r + d, b);
    const eb = off(r, b + d);
    const [a11, a21, a12, a22] = [(er[0] - e[0]) / d, (er[1] - e[1]) / d, (eb[0] - e[0]) / d, (eb[1] - e[1]) / d];
    const det = a11 * a22 - a12 * a21;
    if (Math.abs(det) < 1e-6) break;
    const dr = (a12 * e[1] - a22 * e[0]) / det;
    const db = (a21 * e[0] - a11 * e[1]) / det;
    let step = Math.min(1, 0.5 / Math.max(Math.abs(dr), Math.abs(db), 1e-6));
    let better = false;
    for (let k = 0; k < 6 && !better; k++, step /= 2) {
      const e2 = off(r + dr * step, b + db * step);
      if (far(e2) < far(e)) {
        r += dr * step;
        b += db * step;
        e = e2;
        better = true;
      }
    }
    if (!better) break;
  }
  return tintOf(r, b);
}
