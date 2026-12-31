import { ridge } from '../common/landforms';
import type { Shaping } from '../types';

const landform: Shaping = (o) => ridge({ height: Number(o.height), angle: 21, roughness: 0.55, targetDistance: 3700 });
export default landform;
