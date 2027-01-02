/**
 * Minimal 3D vector helpers used by the semantic world model.
 *
 * These are deliberately plain data types (no Three.js dependency): the world
 * model is a semantic structure, not a scene graph.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function quatFromVec3(forward: Vec3): Quat {
  // Forward vector -> unit quaternion, identity when forward is zero.
  const len = Math.hypot(forward.x, forward.y, forward.z);
  if (len < 1e-6) return { x: 0, y: 0, z: 0, w: 1 };
  const nx = forward.x / len;
  const ny = forward.y / len;
  const nz = forward.z / len;
  const half = Math.asin(Math.min(1, Math.max(-1, ny)));
  return { x: nx * half, y: half, z: nz * half, w: Math.cos(half) };
}

export function defaultRotation(): Vec3 {
  return vec3(0, 0, -1);
}

export function boundingBoxFromCenterSize(center: Vec3, size: Vec3): { min: Vec3; max: Vec3; center: Vec3; size: Vec3 } {
  return {
    min: { x: center.x - size.x / 2, y: center.y - size.y / 2, z: center.z - size.z / 2 },
    max: { x: center.x + size.x / 2, y: center.y + size.y / 2, z: center.z + size.z / 2 },
    center,
    size,
  };
}

export function vec3FromLike(value: unknown): Vec3 | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as { x?: number; y?: number; z?: number };
  if (v.x !== undefined && v.y !== undefined && v.z !== undefined) {
    return { x: v.x, y: v.y, z: v.z } as Vec3;
  }
  return undefined;
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function distVec3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export class Vec {
  constructor(
    readonly x: number,
    readonly y: number,
    readonly z: number,
  ) {}

  add(other: Vec): Vec {
    return new Vec(this.x + other.x, this.y + other.y, this.z + other.z);
  }

  sub(other: Vec): Vec {
    return new Vec(this.x - other.x, this.y - other.y, this.z - other.z);
  }

  dist(other: Vec): number {
    const dx = this.x - other.x;
    const dy = this.y - other.y;
    const dz = this.z - other.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  toVec3(): Vec3 {
    return { x: this.x, y: this.y, z: this.z };
  }
}