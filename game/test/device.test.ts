import { describe, expect, it } from 'vitest';
import { FRAME_EDGES_MS, FrameHistogram, FrameTimer, canvasClassOf, gpuClassOf, percentile, refreshFromStamps, roundRefresh, tierOf } from '../src/device';

describe('refresh', () => {
  it('rounds to 60, 90, 120 or 144', () => {
    expect(roundRefresh(59.4)).toBe(60);
    expect(roundRefresh(75)).toBe(60);
    expect(roundRefresh(88)).toBe(90);
    expect(roundRefresh(119.7)).toBe(120);
    expect(roundRefresh(143)).toBe(144);
    expect(roundRefresh(0)).toBe(60);
    expect(roundRefresh(NaN)).toBe(60);
  });
  it('reads the median interval of the stamps, ignoring a stall', () => {
    const stamps = Array.from({ length: 61 }, (_, i) => i * (1000 / 120) + (i > 30 ? 40 : 0));
    expect(refreshFromStamps(stamps)).toBe(120);
    expect(refreshFromStamps([0])).toBe(60);
  });
});

describe('FrameTimer', () => {
  it('gives p50 and p95 of a known sequence', () => {
    const t = new FrameTimer();
    for (let i = 1; i <= 100; i++) t.push(i);
    expect(t.p50).toBe(50);
    expect(t.p95).toBe(95);
  });
  it('keeps only the last 180 frames', () => {
    const t = new FrameTimer();
    for (let i = 0; i < 180; i++) t.push(100);
    for (let i = 0; i < 180; i++) t.push(5);
    expect(t.count).toBe(180);
    expect(t.p95).toBe(5);
  });
  it('ignores a bad frame time and handles empty', () => {
    const t = new FrameTimer();
    expect(t.p95).toBe(0);
    t.push(NaN);
    t.push(-1);
    expect(t.count).toBe(0);
    expect(percentile([], 0.5)).toBe(0);
  });
});

describe('tierOf', () => {
  it('sorts the hardware', () => {
    expect(tierOf({ cores: 8, memoryGb: 8, dpr: 3, gpu: 'Apple M2' })).toBe('high');
    expect(tierOf({ cores: 8, memoryGb: 4, dpr: 2.5, gpu: 'Adreno (TM) 640' })).toBe('mid');
    expect(tierOf({ cores: 4, memoryGb: 4, dpr: 2, gpu: '' })).toBe('mid');
    expect(tierOf({ cores: 2, memoryGb: 2, dpr: 2, gpu: '' })).toBe('low');
    expect(tierOf({ cores: 16, memoryGb: 16, dpr: 1, gpu: 'Google SwiftShader' })).toBe('low');
  });
});

describe('gpuClassOf', () => {
  it('gives one of five classes and never the string', () => {
    expect(gpuClassOf('')).toBe('unknown');
    expect(gpuClassOf('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')).toBe('software');
    expect(gpuClassOf('Adreno (TM) 730')).toBe('mobile');
    expect(gpuClassOf('Mali-G78')).toBe('mobile');
    expect(gpuClassOf('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe('discrete');
    expect(gpuClassOf('ANGLE (Intel, Mesa Intel(R) UHD Graphics 730 (ADL-S GT1), OpenGL 4.6)')).toBe('integrated');
    expect(gpuClassOf('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_1 ps_5_1, D3D11)')).toBe('discrete');
    expect(gpuClassOf('Apple M2')).toBe('integrated');
    expect(gpuClassOf('Some New Chip 9000')).toBe('unknown');
  });
});

describe('canvasClassOf', () => {
  it('rounds a canvas to six steps', () => {
    expect(canvasClassOf(844, 390)).toBe('to-0.9mp');
    expect(canvasClassOf(640, 360)).toBe('under-0.3mp');
    expect(canvasClassOf(1920, 1080)).toBe('to-2.1mp');
    expect(canvasClassOf(2560, 1440)).toBe('to-3.7mp');
    expect(canvasClassOf(3840, 2160)).toBe('to-8.3mp');
    expect(canvasClassOf(5120, 2880)).toBe('over-8.3mp');
  });
});

describe('FrameHistogram', () => {
  it('has 12 ranges and counts a frame in the range it falls in', () => {
    const h = new FrameHistogram();
    expect(h.counts).toHaveLength(12);
    expect(FRAME_EDGES_MS).toHaveLength(11);
    h.push(5);
    h.push(16.7);
    h.push(16.7);
    h.push(33.3);
    h.push(500);
    expect(h.counts[0]).toBe(1);
    expect(h.counts[5]).toBe(2);
    expect(h.counts[8]).toBe(1);
    expect(h.counts[11]).toBe(1);
    expect(h.total).toBe(5);
  });

  it('leaves out the frame after the tab was hidden and a frame with no time', () => {
    const h = new FrameHistogram();
    h.skip();
    h.push(9000);
    h.push(0);
    h.push(Number.NaN);
    expect(h.total).toBe(0);
    h.push(16.7);
    expect(h.total).toBe(1);
  });
});
