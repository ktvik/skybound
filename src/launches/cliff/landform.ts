import { cliff } from '../common/landforms';
import type { Shaping } from '../types';

const landform: Shaping = (o) => cliff(Number(o.height));
export default landform;
