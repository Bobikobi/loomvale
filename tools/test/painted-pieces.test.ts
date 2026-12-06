import { describe, expect, it } from 'vitest';
import { measurePiece, type PiecePixels, type Scores } from '../src/painted-pieces';

const size = 40;
const leaf = [76, 127, 44];
const foreign = [185, 65, 149];
const ink = [240, 235, 207];
// Rounded limits from the V1 organic calibration.
const limits: Scores = { straightEdge: 0.0895, ellipseFit: 0.6931, neighbourColour: 0.0159, textLike: 1 };

function inside(x: number, y: number): boolean {
  const dx = x - 20;
  const dy = y - 20;
  const angle = Math.atan2(dy, dx);
  const radius = 14 + 3 * Math.sin(3 * angle) + 1.5 * Math.sin(8 * angle);
  return dx * dx + dy * dy <= radius * radius;
}

function pixels(mask = inside, colour = (_x: number, _y: number) => leaf): PiecePixels {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (mask(x, y)) data.set([...colour(x, y), 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

describe('painted piece measures', () => {
  it('passes a clean uneven crown', () => {
    const scores = measurePiece(pixels());
    for (const key of Object.keys(limits) as (keyof Scores)[]) {
      expect(scores[key], key).toBeLessThanOrEqual(limits[key]);
    }
  });

  it.each([0, 0.6])('flags a crown cut by a line of slope %s', (slope) => {
    const scores = measurePiece(pixels((x, y) => inside(x, y) && y >= 21 + (x - 20) * slope));
    expect(scores.straightEdge).toBeGreaterThan(limits.straightEdge);
  });

  it('flags an ellipse retaining the painting behind the crown', () => {
    const scores = measurePiece(pixels(
      (x, y) => ((x - y) / (17 * Math.SQRT2)) ** 2 + ((x + y - 40) / (13 * Math.SQRT2)) ** 2 <= 1,
      (x, y) => (x - 19) ** 2 + (y - 19) ** 2 < 9 ** 2 ? leaf : [146, 116, 65],
    ));
    expect(scores.ellipseFit).toBeGreaterThan(limits.ellipseFit);
  });

  it('flags a foreign-colour rim that matches the object across a gap', () => {
    const dirty = pixels(inside, (x, y) => !inside(x, y - 3) ? foreign : leaf);
    const neighbour = (x: number, y: number) => y >= 0 && y <= 2 && x >= 5 && x <= 34 ? foreign : undefined;
    expect(measurePiece(dirty, neighbour).neighbourColour).toBeGreaterThan(limits.neighbourColour);
    expect(measurePiece(dirty).neighbourColour).toBe(0);
    expect(measurePiece(pixels(), neighbour).neighbourColour).toBe(0);
  });

  it('flags small high-contrast glyph strokes inside a crown', () => {
    const scores = measurePiece(pixels(inside, (x, y) =>
      x >= 15 && x <= 21 && y >= 15 && y <= 24 &&
      (x <= 16 || y <= 16 || (y >= 19 && y <= 20 && x <= 19) || y >= 23) ? ink : leaf,
    ));
    expect(scores.textLike).toBeGreaterThan(limits.textLike);
  });
});
