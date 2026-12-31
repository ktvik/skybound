import { clamp } from '@/core/math';
import { ridge } from '../common/landforms';
import type { Shaping } from '../types';

const landform: Shaping = (o) => ridge({ height: Number(o.height), angle: 27, roughness: 1, targetDistance: clamp(Number(o.height) * 4.2, 1100, 3600) });
export default landform;
