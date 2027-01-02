import * as THREE from 'three';
import {
  Quat,
  Vec3,
} from './WorldModel';
import { boundingBoxFromCenterSize } from './Vec';

// Re-export BoundingBox type for backward compatibility
export type BoundingBox = ReturnType<typeof boundingBoxFromCenterSize>;

// Helper to create bounding box from min/max (for backward compat)
export function boundingBoxFromMinMax(min: Vec3, max: Vec3): BoundingBox {
  return { min, max, center: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 }, size: { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z } };
}

/**
 * The registration bridge keeps the semantic world model's spatial
 * representation consistent with the rendered Three.js scene. It performs the
 * one-way conversion the plan calls for: scene <-> semantic. The semantic
 * model remains authoritative for identity and meaning; the scene graph is
 * authoritative for rendered geometry.
 */

/**
 * The registration bridge keeps the semantic world model's spatial
 * representation consistent with the rendered Three.js scene. It performs the
 * one-way conversion the plan calls for: scene <-> semantic. The semantic
 * model remains authoritative for identity and meaning; the scene graph is
 * authoritative for rendered geometry.
 */

export function vec3FromThree(v: THREE.Vector3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

export function vec3ToThree(v: Vec3): THREE.Vector3 {
  return new THREE.Vector3(v.x, v.y, v.z);
}

export function quatFromThree(q: THREE.Quaternion): Quat {
  return { x: q.x, y: q.y, z: q.z, w: q.w };
}

export function quatToThree(q: Quat): THREE.Quaternion {
  return new THREE.Quaternion(q.x, q.y, q.z, q.w);
}

export function boundingBoxFromThree(box: THREE.Box3): BoundingBox {
  const min = vec3FromThree(box.min);
  const max = vec3FromThree(box.max);
  return boundingBoxFromMinMax(min, max);
}

export function threeFromBoundingBox(box: BoundingBox): THREE.Box3 {
  return new THREE.Box3(
    vec3ToThree(box.min),
    vec3ToThree(box.max),
  );
}

export function quaternionFromVec3(q: Vec3): THREE.Quaternion {
  return new THREE.Quaternion(q.x, q.y, q.z, 0);
}

export function boundingBoxToThree(box: BoundingBox): THREE.Box3 {
  return new THREE.Box3(
    vec3ToThree(box.min),
    vec3ToThree(box.max),
  );
}
