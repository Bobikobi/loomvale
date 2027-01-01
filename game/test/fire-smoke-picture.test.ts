import { expect, it } from 'vitest';
import { SMOKE_FULL, SMOKE_LITE } from '../src/fire-smoke';
import { centerCut, FIRE_WIDTH, GROUND, median, paintSmoke, plumePicture, plumeSections, readPicture, seenSmokeRows, smokePicture, toneClimb } from './fire-smoke-picture';
import { recordedSmoke, RECORDED_FRAMES, SMOKE_ZOOM, type SmokeScene } from './fire-smoke-recording';

const pictures = new Map<string, ReturnType<typeof plumePicture>>();
function picture(scene: SmokeScene, hz: number, cap = SMOKE_FULL) {
  const key = [scene, hz, cap].join('/');
  const existing = pictures.get(key);
  if (existing) return existing;
  const result = plumePicture(scene, hz, cap);
  pictures.set(key, result);
  return result;
}

const rates = [60, 120];
const modes = [SMOKE_FULL, SMOKE_LITE];
const fixtures = modes.flatMap(cap => rates.map(hz => [cap, hz] as const));

it.each(modes)('opens the visible calm plume with %i nodes', cap => {
  const view = smokePicture({ width: 680, height: 820, x: 300, y: 705, zoom: SMOKE_ZOOM, worldX: 520, worldY: 192 });
  const replay = recordedSmoke('calm', cap);
  const widths: number[][] = [], ratios: number[] = [];
  for (let frame = 0; frame < RECORDED_FRAMES; frame++) {
    const smoke = replay.step(frame);
    if (frame < 150 || frame % 15) continue;
    paintSmoke(view, smoke);
    const tip = Math.round(view.y + (smoke.y - smoke.tipRise! - view.worldY) * view.zoom);
    const spans = seenSmokeRows(view, tip).map(section => section.span);
    widths.push(spans);
    ratios.push(spans[3]! / Math.max(1, spans[0]!));
  }
  const opening = median(ratios);
  console.info({ cap, widths: widths[0]!.map((_, i) => median(widths.map(row => row[i]!))), opening });
  expect(opening).toBeGreaterThanOrEqual(1.9);
});

it.each([['calm', 2.5], ['wind', 2]] as const)('widens and wears through in the %s recording', (scene, growth) => {
  const view = smokePicture({ width: 960, height: 820, x: 265, y: 705, zoom: SMOKE_ZOOM, worldX: 520, worldY: 192 });
  const replay = recordedSmoke(scene, SMOKE_FULL);
  const ratios: number[] = [], middle: number[] = [], upper: number[] = [];
  for (let frame = 0; frame < RECORDED_FRAMES; frame++) {
    const smoke = replay.step(frame);
    if (frame < 150 || frame % 15) continue;
    paintSmoke(view, smoke);
    const tip = Math.round(view.y + (smoke.y - smoke.tipRise! - view.worldY) * view.zoom);
    const top = Math.floor(view.luma.findIndex(value => value >= GROUND + 5) / view.width);
    const sections = [0.20, 0.50, 0.75].map(fraction => {
      const row = Math.round(tip + fraction * (top - tip));
      const widths: number[] = [];
      let ground = 0, inside = 0;
      for (let y = row - 3; y <= row + 3; y++) {
        const line = view.luma.subarray(y * view.width, (y + 1) * view.width);
        const left = line.findIndex(value => value >= GROUND + 3);
        const right = line.findLastIndex(value => value >= GROUND + 3);
        widths.push(left < 0 ? 0 : right - left + 1);
        if (left < 0) continue;
        for (let x = left; x <= right; x++) {
          inside++;
          if (line[x]! <= GROUND + 2) ground++;
        }
      }
      return { width: median(widths), ground: ground / (inside || 1) };
    });
    ratios.push(sections[2]!.width / Math.max(1, sections[0]!.width));
    middle.push(sections[1]!.ground);
    upper.push(sections[2]!.ground);
  }
  expect.soft(median(ratios)).toBeGreaterThanOrEqual(growth);
  expect.soft(median(middle)).toBeGreaterThan(0);
  expect(median(upper)).toBeGreaterThan(median(middle));
});

it.each(['calm', 'wind'] as const)('opens a ground-wide gap between strands in the %s body', scene => {
  const view = smokePicture({ width: 720, height: 500, x: 232, y: 468, zoom: SMOKE_ZOOM, worldX: 520, worldY: 192 });
  const replay = recordedSmoke(scene, SMOKE_FULL);
  let open = 0, samples = 0;
  for (let frame = 0; frame < 350; frame++) {
    const smoke = replay.step(frame);
    if (frame < 260 || (frame - 260) % 8) continue;
    paintSmoke(view, smoke);
    const tip = Math.round(view.y + (smoke.y - smoke.tipRise! - view.worldY) * view.zoom);
    const top = Math.floor(view.luma.findIndex(value => value >= GROUND + 5) / view.width);
    const row = Math.round(tip + 0.60 * (top - tip));
    const start = row * view.width;
    let seenRidge = false, gap = 0, wideGap = false;
    samples++;
    for (let i = start; i < start + view.width; i++) {
      const luma = view.luma[i]!;
      if (luma <= GROUND + 2) {
        gap++;
        if (gap >= 6) wideGap = true;
        continue;
      }
      gap = 0;
      if (luma < GROUND + 7) continue;
      if (seenRidge && wideGap) {
        open++;
        break;
      }
      seenRidge = true;
      wideGap = false;
    }
  }
  expect(open).toBeGreaterThanOrEqual(samples / 2);
});

it.each(modes)('slows calm parcels and their visible tones aloft with %i nodes', cap => {
  const bounds = { width: 680, height: 820, x: 300, y: 705, zoom: SMOKE_ZOOM, worldX: 520, worldY: 192 };
  const before = smokePicture(bounds), after = smokePicture(bounds);
  const replay = recordedSmoke('calm', cap);
  const parcel: number[][] = [[], []], tone: number[][] = [[], []];
  const ticks = 4, seconds = ticks / 60;
  let pending: { section: ReturnType<typeof seenSmokeRows>[number]; age: number; y: number }[] = [];
  const lerp = (a: number, b: number, q: number) => a + (b - a) * q;
  for (let frame = 0; frame < RECORDED_FRAMES; frame++) {
    const smoke = replay.step(frame);
    if (frame < 150 || (frame % 15 !== 0 && frame % 15 !== ticks)) continue;
    const nodes = smoke.nodes.slice(0, cap);
    if (frame % 15 === 0) {
      paintSmoke(before, smoke);
      const tip = Math.round(before.y + (smoke.y - smoke.tipRise! - before.worldY) * before.zoom);
      const rows = seenSmokeRows(before, tip);
      pending = [rows[0]!, rows[3]!].map(section => {
        const y = (section.row + 0.5 - before.y) / before.zoom + before.worldY;
        const i = nodes.findIndex(node => node.y <= y);
        const a = nodes[i - 1]!, b = nodes[i]!;
        return { section, y, age: lerp(a.age, b.age, (y - a.y) / (b.y - a.y)) };
      });
    }
    if (frame % 15 !== ticks) continue;
    paintSmoke(after, smoke);
    pending.forEach(({ section, age, y }, j) => {
      const i = nodes.findIndex(node => node.age >= age + seconds);
      const a = nodes[i - 1]!, b = nodes[i]!;
      const next = lerp(a.y, b.y, (age + seconds - a.age) / (b.age - a.age));
      parcel[j]!.push((y - next) * before.zoom / seconds);
      tone[j]!.push(toneClimb(before, after, section) / seconds);
    });
  }
  const [parcelLow, parcelHigh] = parcel.map(median) as [number, number];
  const [toneLow, toneHigh] = tone.map(median) as [number, number];
  console.info({ cap, parcelLow, parcelHigh, toneLow, toneHigh });
  expect.soft(parcelLow).toBeGreaterThan(0);
  expect.soft(parcelHigh).toBeGreaterThan(0);
  expect.soft(parcelHigh / parcelLow).toBeLessThanOrEqual(0.5);
  expect.soft(toneLow).toBeGreaterThan(0);
  expect.soft(toneHigh).toBeGreaterThan(0);
  expect(toneHigh).toBeLessThan(toneLow);
});

it.each(['calm', 'wind'] as const)('carries puffs, separate edges and open patches in the %s recording', scene => {
  const view = smokePicture({ width: 1240, height: 960, x: 280, y: 900, zoom: SMOKE_ZOOM, worldX: 520, worldY: 192 });
  const replay = recordedSmoke(scene, SMOKE_FULL);
  const contrast: number[] = [], spacingByFrame: number[] = [], curls: number[] = [], skew: number[] = [], patches: number[] = [];
  for (let frame = 0; frame < RECORDED_FRAMES; frame++) {
    const smoke = replay.step(frame);
    if (frame < 150 || frame % 29) continue;
    paintSmoke(view, smoke);
    const sections = plumeSections(view, smoke);
    const center = sections.slice(1, -1).map((s, i) =>
      (sections[i]!.center + 2 * s.center + sections[i + 2]!.center) * 0.25);
    let strongest = 0, strongestSpacing = 0, leftCurl = 0, rightCurl = 0, mostSkew = 0, open = 0;
    // Compare successive extrema one visible width or so apart.
    const turns = center.map((_, i) => i).slice(19, 65).filter(i =>
      (center[i]! - center[i - 1]!) * (center[i + 1]! - center[i]!) < 0);
    for (let i = 1; i < turns.length; i++) {
      const j = turns[i - 1]!, k = turns[i]!;
      const a = sections[j + 1]!, b = sections[k + 1]!;
      const widths = 0.5 * (a.right - a.left + b.right - b.left);
      const spacing = (b.distance - a.distance) / widths;
      if (spacing >= 0.8 && spacing <= 2 && Math.max(center[j]!, center[k]!) >= 0.06) {
        const strength = 1 - Math.min(center[j]!, center[k]!) / Math.max(center[j]!, center[k]!);
        if (strength > strongest) {
          strongest = strength;
          strongestSpacing = spacing;
        }
      }
    }
    for (let i = 23; i <= 72; i++) {
      const s = sections[i]!, wide = s.right - s.left;
      if (s.peak < 0.05 || wide <= 0) continue;
      const span = Math.max(4, Math.round(wide / sections[100]!.distance * 85));
      const a = sections[i - span]!, b = sections[Math.min(100, i + span)]!;
      if (!a || Math.min(a.peak, b.peak) < 0.025) continue;
      const side = (p: typeof s, edge: 'left' | 'right') =>
        (p.cx - s.cx + p[edge] * p.nx) * s.nx + (p.cy - s.cy + p[edge] * p.ny) * s.ny;
      const left = ((side(a, 'left') + side(b, 'left')) * 0.5 - s.left) / wide;
      const right = (s.right - (side(a, 'right') + side(b, 'right')) * 0.5) / wide;
      mostSkew = Math.max(mostSkew, Math.max(left, right) - Math.max(0, Math.min(left, right)));
      if (right < 0.65 * left) leftCurl = Math.max(leftCurl, left);
      if (left < 0.65 * right) rightCurl = Math.max(rightCurl, right);
    }
    // An upper gap has visible smoke on both sides along the flight path.
    let before = false, gap = false;
    for (const s of sections.slice(60, 90)) {
      if (s.peak >= 0.047) {
        if (gap) open++;
        before = true;
        gap = false;
      }
      if (before && s.peak <= 0.024) gap = true;
    }
    contrast.push(strongest);
    if (strongest >= 0.30 && strongest <= 0.55) spacingByFrame.push(strongestSpacing);
    curls.push(Math.min(leftCurl, rightCurl));
    skew.push(mostSkew);
    patches.push(open);
  }
  spacingByFrame.sort((a, b) => a - b);
  const first = spacingByFrame[Math.floor(spacingByFrame.length / 4)] ?? 0;
  const last = spacingByFrame[Math.floor(3 * spacingByFrame.length / 4)] ?? 0;
  const body = { contrast: median(contrast), spacing: last - first,
    curl: median(curls), skew: median(skew), patches: median(patches) };
  console.info({ scene, ...body });
  expect.soft(body.contrast).toBeGreaterThanOrEqual(0.30);
  expect.soft(body.contrast).toBeLessThanOrEqual(0.55);
  expect.soft(body.spacing).toBeGreaterThanOrEqual(0.08);
  expect.soft(body.curl).toBeGreaterThanOrEqual(0.12);
  expect.soft(body.skew).toBeLessThanOrEqual(0.30);
  expect(body.patches).toBeGreaterThanOrEqual(1);
});

it.each(modes)('dissolves without a cut end or narrow crease on the recorded fires with %i nodes', cap => {
  const view = smokePicture({ width: 1240, height: 960, x: 280, y: 900, zoom: SMOKE_ZOOM, worldX: 520, worldY: 192 });
  const widths = new Float32Array(view.luma.length);
  const offsets = new Int32Array(4);
  for (const scene of ['calm', 'wind'] as const) {
    const replay = recordedSmoke(scene, cap);
    let crease = 0, tail = 0, cut = 0;
    for (let i = 0; i < RECORDED_FRAMES; i++) {
      const smoke = replay.step(i);
      if (i < 150 || (i % 23 && i !== 534 && i !== 569)) continue;
      const crown = smoke.nodes[smoke.nodeCount - 1]!;
      widths.fill(0);
      paintSmoke(view, smoke, smoke.air.dark, (at, age, across, width, distance) => {
        if (distance >= 0.90 * crown.distance) tail = Math.max(tail, view.alpha[at]!);
        if (age >= 0.32 && Math.abs(across) < 0.86) widths[at] = width;
      });
      for (let at = 0; at < widths.length; at++) {
        const span = widths[at]! * 0.1;
        if (span < 2) continue;
        const axial = Math.floor(span), diagonal = Math.floor(span / Math.SQRT2);
        offsets[0] = axial;
        offsets[1] = axial * view.width;
        offsets[2] = diagonal * (view.width - 1);
        offsets[3] = diagonal * (view.width + 1);
        for (const offset of offsets) {
          if (!widths[at - offset] || !widths[at + offset]) continue;
          const flank = Math.min(view.luma[at - offset]!, view.luma[at + offset]!);
          crease = Math.max(crease, flank - view.luma[at]!);
        }
      }
      cut = Math.max(cut, centerCut(view, smoke));
    }
    console.info({ scene, cap, crease, cut, tail });
    // A crease is a dark trough between nearby bright flanks.
    expect.soft(crease, scene).toBeLessThan(5);
    // The centre cannot drop abruptly, and the last tenth is transparent to one alpha step.
    expect.soft(cut, scene).toBeLessThanOrEqual(0.025);
    expect.soft(tail, scene).toBeLessThanOrEqual(1 / 255);
  }
});

it.each(modes)('advances every section and gives the older air room with %i nodes', cap => {
  const curve = (age: number) => (1 + 30 * age) ** 0.75 - 1;
  for (const scene of ['calm', 'wind'] as const) {
    const replay = recordedSmoke(scene, cap);
    let low = Infinity, high = 0, end = 1, leastRise = Infinity;
    for (let frame = 0; frame < RECORDED_FRAMES; frame++) {
      const smoke = replay.step(frame);
      const crown = smoke.nodes[cap - 1]!;
      for (let i = 1; i < cap; i++) {
        const a = smoke.nodes[i - 1]!, b = smoke.nodes[i]!;
        leastRise = Math.min(leastRise, a.y - b.y);
        const expected = crown.distance * (curve(b.age) - curve(a.age)) / curve(crown.age);
        const ratio = (b.distance - a.distance) / expected;
        low = Math.min(low, ratio);
        high = Math.max(high, ratio);
        if (a.age < 1.5 && b.age >= 1.5) {
          const at = a.distance + (b.distance - a.distance) * (1.5 - a.age) / (b.age - a.age);
          end = Math.min(end, (crown.distance - at) / crown.distance);
        }
      }
    }
    console.info({ scene, cap, low, high, end, leastRise });
    expect.soft(leastRise, scene).toBeGreaterThan(0);
    expect.soft(low, scene).toBeGreaterThanOrEqual(1 / 2.5);
    expect.soft(high, scene).toBeLessThanOrEqual(2.5);
    expect(end, scene).toBeGreaterThanOrEqual(0.30);
  }
});

it('keeps the recorded plume’s ink continuous when a storm arrives', () => {
  const view = smokePicture({ width: 350, height: 220, x: 74, y: 206, worldX: 520, worldY: 192 });
  for (const scene of ['calm', 'wind'] as const) {
    const replay = recordedSmoke(scene, SMOKE_FULL);
    let peak = 0, jump = 0, previous = 0;
    for (let i = 0; i < 330; i++) {
      const smoke = replay.step(i, i >= 210);
      if (i < 209) continue;
      paintSmoke(view, smoke);
      const { ink } = readPicture(view, 0, 0);
      peak = Math.max(peak, ink);
      if (i > 209) jump = Math.max(jump, Math.abs(ink - previous));
      previous = ink;
    }
    console.info({ scene, stormInkJump: jump / peak });
    expect(jump / peak, scene).toBeLessThanOrEqual(0.08);
  }
});

it.each(fixtures)('opens to uneven folds in calm air with %i nodes at %i Hz', (cap, hz) => {
  const calm = picture('calm', hz, cap);
  console.info({ cap, hz, calm });
  expect(calm.frames).toBeGreaterThanOrEqual(20);
  expect.soft(calm.topRoot).toBeGreaterThanOrEqual(1.75);
  expect.soft(calm.topRoot).toBeLessThanOrEqual(3);
  expect.soft(calm.folds).toBeGreaterThan(4);
  expect.soft(calm.gaps).toBeGreaterThanOrEqual(0.22);
  expect(calm.height).toBeGreaterThanOrEqual(cap === SMOKE_FULL ? 68 : 40);
});

it.each(fixtures)('keeps connected smoke visible two fire widths downwind with %i nodes at %i Hz', (cap, hz) => {
  const wind = picture('wind', hz, cap);
  console.info({ cap, hz, wind });
  expect(wind.frames).toBeGreaterThanOrEqual(20);
  expect.soft(wind.gaps).toBeGreaterThanOrEqual(0.22);
  expect(wind.downwind).toBeGreaterThanOrEqual(2 * FIRE_WIDTH);
});

it.each(modes.flatMap(cap => (['calm', 'wind'] as const).map(scene => [cap, scene] as const)))('keeps picture changes small above the joint with %i nodes in wind %s', (cap, scene) => {
  const slow = picture(scene, 60, cap), fast = picture(scene, 120, cap);
  expect.soft(slow.jump).toBeLessThanOrEqual(cap === SMOKE_FULL ? 4 : 4.5);
  expect(fast.jump).toBeLessThanOrEqual(2.5);
});

it.each([['calm', 22027, 11862], ['wind', 22668, 12965]] as const)('submits one strip within the prior area in wind %s', (wind, full, lite) => {
  for (const hz of rates) {
    const large = picture(wind, hz), small = picture(wind, hz, SMOKE_LITE);
    expect.soft(large.count).toBe(1);
    expect.soft(small.count).toBe(1);
    expect.soft(large.vertices).toBe(34);
    expect.soft(small.vertices).toBe(18);
    expect.soft(large.area).toBeLessThanOrEqual(full);
    expect.soft(small.area).toBeLessThanOrEqual(lite);
  }
});

it('leaves the ground visible through the daylight foot and makes the folds readable', () => {
  for (const cap of modes) {
    const calm = picture('calm', 60, cap);
    expect.soft(calm.peakAlpha).toBeLessThanOrEqual(0.30);
    expect.soft(calm.footPeak).toBeGreaterThan(10);
    expect(calm.folds).toBeGreaterThan(4);
  }
});
