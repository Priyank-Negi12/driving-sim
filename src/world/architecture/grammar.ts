import * as THREE from 'three';

// A shape grammar: each RULE takes a box-shaped SCOPE and either splits it into
// smaller scopes (handled by other rules) or draws something in it.

export interface Scope {
  center: THREE.Vector3; // in building coordinates
  size: THREE.Vector3;   // x = width, y = height, z = depth, in the scope's own frame
  yaw: number;           // which way the scope's +z points
}

export type Rule = (scope: Scope) => void;
export type Axis = 'x' | 'y' | 'z';
// A number is a fixed size in metres; '*' takes whatever is left (shared equally).
export type Part = [size: number | '*', rule: Rule];

const UP = new THREE.Vector3(0, 1, 0);

export const scope = (w: number, h: number, d: number, y = h / 2): Scope =>
  ({ center: new THREE.Vector3(0, y, 0), size: new THREE.Vector3(w, h, d), yaw: 0 });

// A new scope placed relative to a parent, using the parent's own directions.
export function child(s: Scope, x: number, y: number, z: number, w: number, h: number, d: number): Scope {
  return {
    center: new THREE.Vector3(x, y, z).applyAxisAngle(UP, s.yaw).add(s.center),
    size: new THREE.Vector3(w, h, d),
    yaw: s.yaw,
  };
}

// Cut a scope into parts along one axis, from the low end to the high end.
export function split(s: Scope, axis: Axis, parts: Part[]): void {
  const total = s.size[axis];
  const fixed = parts.reduce((sum, [size]) => sum + (size === '*' ? 0 : size), 0);
  const stars = parts.filter(([size]) => size === '*').length;
  const rest = stars ? Math.max(0, total - fixed) / stars : 0;
  const squeeze = fixed > total ? total / fixed : 1; // too small: shrink to fit

  let from = -total / 2;
  for (const [size, rule] of parts) {
    const length = size === '*' ? rest : size * squeeze;
    if (length > 0.01) {
      const offset = { x: 0, y: 0, z: 0 };
      const dims = s.size.clone();
      offset[axis] = from + length / 2;
      dims[axis] = length;
      rule(child(s, offset.x, offset.y, offset.z, dims.x, dims.y, dims.z));
    }
    from += length;
  }
}

// Cut into equal tiles of roughly the wanted length. The rule also gets the tile number.
export function repeat(s: Scope, axis: Axis, wanted: number, rule: (tile: Scope, i: number, n: number) => void): void {
  const n = Math.max(1, Math.round(s.size[axis] / wanted));
  split(s, axis, Array.from({ length: n }, (_, i): Part => ['*', (tile) => rule(tile, i, n)]));
}

// The four walls, each as a thin scope whose x runs along the wall and z points out.
export function walls(s: Scope, rule: (wall: Scope, side: 'front' | 'right' | 'back' | 'left') => void): void {
  const { x: w, y: h, z: d } = s.size;
  const sides = [['front', 0, w, d], ['right', 1, d, w], ['back', 2, w, d], ['left', 3, d, w]] as const;
  for (const [name, turn, length, away] of sides) {
    const angle = (turn * Math.PI) / 2;
    const wall = child(s, (Math.sin(angle) * away) / 2, 0, (Math.cos(angle) * away) / 2, length, h, 0.01);
    wall.yaw = s.yaw + angle;
    rule(wall, name);
  }
}
