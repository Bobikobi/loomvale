// What the likes and comments routes share: the area's dependencies and the items of this build's feed.
import { hub } from '../data/site';
import { itemsOf } from '../data/dev-items';
import { depsFor } from './route';
import type { ClaimDeps } from './claim';
import type { SocialDeps } from './social';

const ITEMS: ReadonlySet<string> = itemsOf(hub);

export const socialDepsFor = (): SocialDeps => ({ ...depsFor(), items: ITEMS });

export const claimDepsFor = (): ClaimDeps => ({ ...socialDepsFor(), hub });
