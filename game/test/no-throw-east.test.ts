/**
 * No held walk over the ground the map calls shut sets her down on another tile, from every side and at a slant (helpers/throw-walks.ts): the east of the valley, three columns at a time.
 */
import { expect, test } from 'vitest';

import { parts, startsOf, thrown } from './helpers/throw-walks';

test.each(parts(21, 41))('%s: she is never set down on another tile', (name, x0, x1, dirs) => {
  const { walks, now, old } = thrown(startsOf(x0, x1), dirs, 45);
  console.log(`VALLEY ${name}: ${walks} walks; before the mend ${old.length}: ${old.join(' | ')}; now ${now.length}: ${now.join(' | ')}`);
  expect(now).toEqual([]);
}, 60_000);
