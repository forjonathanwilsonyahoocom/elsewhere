import * as THREE from 'three';
import * as THREE from 'three';
import {
  BoundingBox,
  Quat,
  QuatLike,
  Vec3,
  Vec3Like,
  WorldEntity,
  boundingBoxFromCenterSize,
  quatFromVec3,
  vec3FromLike,
  boundingBoxFromMinMax,
} from './WorldModel';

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

export function quaternionFromVec3(q: Quat): THREE.Quaternion {
  return new THREE.Quaternion(q.x, q.y, q.z, q.w);
}

export function boundingBoxToThree(box: BoundingBox): THREE.Box3 {
  return new THREE.Box3(
    vec3ToThree(box.min),
    vec3ToThree(box.max),
  );
}
