// What marks a door from the wall round it: an iron ring to pull it by, and edges that never melt into the stones beside it
import { SHAPE_LEDGER, SHAPE_OPEN, SHAPE_SWING, shapeId } from '../../content/shapes';
import { MOVING_SHAPE } from '../doorSwings';

const ids = SHAPE_LEDGER.map((_, i) => i + 1).filter((i) => SHAPE_SWING[i] || SHAPE_OPEN[i]);

/** GLSL. `isDoor(byte)`: a door shape, still or moving. `doorRing(col, t)`: the ring and its plate, `t` = texels from its middle (right, up). `leafAlong(byte, f)`: how far out from its hinge a spot f (cell 0..1) of a resting leaf lies, or -1. */
export const DOOR_SHADER = `
bool isDoor(int byte){ int s = byte & 63; return s >= ${MOVING_SHAPE} || ${ids.map((i) => `s == ${i}`).join(' || ')}; }
vec3 doorRing(vec3 col, vec2 t){
  ivec2 q = ivec2(floor(t));
  if (abs(float(q.x) + 0.5) > 2.0 || q.y < -4 || q.y > 1) return col;
  bool side = q.x == -2 || q.x == 1, ends = q.y == -4 || q.y == 1;
  if (side && ends) return col;
  if (q.y >= 0) return side ? col * 0.55 : vec3(0.34, 0.34, 0.37) * (q.y == 1 ? 1.2 : 0.9);
  if (side || ends) return q.y == -4 ? vec3(0.42, 0.42, 0.46) : vec3(0.27, 0.27, 0.3);
  return col * 0.55;
}
float leafAlong(int byte, vec2 f){
  int s = byte & 63; if (s != ${shapeId('panelMid')} && s != ${shapeId('doorOpen')}) return -1.0;
  int r = ((byte >> 6) + (s == ${shapeId('doorOpen')} ? 1 : 0)) & 3;
  return r == 0 ? f.x : r == 1 ? f.y : r == 2 ? 1.0 - f.x : 1.0 - f.y;
}`;
