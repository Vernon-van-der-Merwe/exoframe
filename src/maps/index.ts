import type { MapDef } from './kit.ts';
import { tower } from './tower.ts';
import { kiln } from './kiln.ts';
import { highbloom } from './highbloom.ts';

/** Every arena the host can pick, in menu order. */
export const MAPS: MapDef[] = [tower, kiln, highbloom];
