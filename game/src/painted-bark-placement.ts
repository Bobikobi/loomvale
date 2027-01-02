import type { Bundle } from '@game/kernel';
import { T } from './config';
import { firstRow } from './map-shift';
import { familyOf } from './nodedrawing';
import barkData from './painted-bark.json';
import { barkNameOf, kindOf, readBarkSet, variantOf, type BarkSet, type RawBarkSet } from './painted-bark-core';

export function barkSetOf(sceneId: string): BarkSet | undefined {
  const raw = (barkData as unknown as Record<string, RawBarkSet | undefined>)[sceneId];
  return raw && readBarkSet(raw);
}

export type BarkCopy = NonNullable<ReturnType<typeof barkPlacement>>;

export function barkPlacement(set: BarkSet, bundle: Bundle | undefined, key: string, x: number, y: number) {
  const name = barkNameOf(familyOf(bundle, key));
  const kind = name && kindOf(set, name);
  if (!name || !kind) return undefined;
  const v = kind.spread > 0 ? variantOf(x, y - (bundle ? firstRow(bundle.map) : 0) * T) : 0;
  return { key, name, kind, v, nk: `bark${v}:${key}` };
}
