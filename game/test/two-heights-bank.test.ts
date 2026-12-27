/** The rules of an open tile with ground of two heights (helpers/two-heights.ts) along the west meadow's bank. */
import { cut, judged } from './helpers/two-heights';

judged(cut.filter(([x]) => x <= 8));
