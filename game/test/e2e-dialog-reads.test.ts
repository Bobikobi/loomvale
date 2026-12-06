// A story box types its line at 70 characters a second; a script that reads the box's text without waiting for the arrow reads half a line and, beside a slow tap, loses it
// (develop red three times on 06.12: "Your pac▼" in "Play in Chrome (jump-phone)"). The box's text is read from `.dialog-text`, once the line is typed (hud.ts, opening.ts and pack.ts
// do), never from `.dialog` whole (it carries the arrow's own character). This runs with every `pnpm verify`, so a new e2e script cannot bring the read back.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const E2E = join(__dirname, '..', 'e2e');
const files = readdirSync(E2E).filter((f) => f.endsWith('.ts'));

describe('the e2e scripts read a story box line only once it is typed', () => {
  it('finds the scripts', () => expect(files.length).toBeGreaterThan(20));
  it.each(files)('%s does not read the whole box\'s text', (f) => {
    const src = readFileSync(join(E2E, f), 'utf8');
    expect(src.match(/querySelector\((['"`])\.dialog\1\)\s*\??\.textContent/g) ?? []).toEqual([]);
  });
  it('pack.ts waits for the arrow before it reads a line', () => {
    const src = readFileSync(join(E2E, 'pack.ts'), 'utf8');
    expect(src).toContain(".dialog-arrow')?.hidden");
    expect(src).toContain(".dialog .dialog-text')?.textContent");
  });
});
