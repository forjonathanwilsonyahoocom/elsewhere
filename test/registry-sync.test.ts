import { describe, it, expect } from 'vitest';
import { WorldModel } from '../src/world/WorldModel';
import { vec3, quatFromVec3, defaultRotation, boundingBoxFromCenterSize } from '../src/world/WorldModel';
import { vec3FromThree, vec3ToThree, quatFromThree, quatToThree, boundingBoxFromThree, threeFromBoundingBox } from '../src/world/registry';
import { SceneGraphImpl, makeBoxMesh } from '../src/scene/scene';

describe('registry (scene <-> semantic) conversion', () => {
  it('converts Vec3 to and from Three Vector3', () => {
    const v = vec3(1, 2, 3);
    const three = vec3ToThree(v);
    expect(three.x).toBe(1);
    expect(three.y).toBe(2);
    expect(three.z).toBe(3);
    expect(vec3FromThree(three)).toEqual(v);
  });

  it('converts Quat to and from Three Quaternion', () => {
    const q = quatFromVec3({ x: 0.1, y: 0.2, z: 0.3, w: 0.4 });
    const three = quatToThree(q);
    expect(three.x).toBe(0.1);
    expect(three.y).toBe(0.2);
    expect(three.z).toBe(0.3);
    expect(three.w).toBe(0.4);
    expect(quatFromThree(three)).toEqual(q);
  });

  it('converts bounding boxes both ways', () => {
    const box = boundingBoxFromCenterSize(vec3(1, 2, 3), vec3(2, 4, 6));
    const three = threeFromBoundingBox(box);
    expect(three.minVector.x).toBe(0);
    expect(three.maxVector.x).toBe(4);
    const back = boundingBoxFromThree(three);
    expect(back.center).toEqual(vec3(1, 2, 3));
    expect(back.size).toEqual(vec3(2, 4, 6));
  });
});

describe('registry/world sync boundary', () => {
  it('syncs a semantic entity transform into the scene graph', () => {
    const world = new WorldModel();
    world.registerEntity({
      id: 'bench', name: 'Bench', type: 'furniture',
      position: vec3(3, 0.5, 0),
      rotation: quatFromVec3(defaultRotation()),
      bounds: boundingBoxFromCenterSize(vec3(3, 0.5, 0), vec3(2, 0.6, 0.8)),
      properties: {}, capabilities: [],
    });

    const scene = new SceneGraphImpl({});
    scene.registerMesh('bench', makeBoxMesh([2, 0.6, 0.8], 0x888888));

    scene.syncTransform('bench', vec3(3, 0.5, 0), quatFromVec3(defaultRotation()));

    const meshes = scene.meshesFor('bench');
    expect(meshes).toHaveLength(1);
    // The mesh position should reflect the semantic position.
    expect(meshes[0].position.x).toBeCloseTo(3, 5);
    expect(meshes[0].position.y).toBeCloseTo(0.5, 5);
    expect(meshes[0].position.z).toBeCloseTo(0, 5);
  });

  it('unregistering removes the mesh from the scene', () => {
    const world = new WorldModel();
    world.registerEntity({
      id: 'bench', name: 'Bench', type: 'furniture',
      position: vec3(3, 0.5, 0),
      rotation: quatFromVec3(defaultRotation()),
      bounds: boundingBoxFromCenterSize(vec3(3, 0.5, 0), vec3(2, 0.6, 0.8)),
      properties: {}, capabilities: [],
    });
    const scene = new SceneGraphImpl({});
    scene.registerMesh('bench', makeBoxMesh([2, 0.6, 0.8], 0x888888));
    expect(scene.meshesFor('bench')).toHaveLength(1);
    scene.unregisterMesh('bench');
    expect(scene.meshesFor('bench')).toHaveLength(0);
  });

  it('syncTransform is a no-op for unknown entities', () => {
    const scene = new SceneGraphImpl({});
    expect(() => scene.syncTransform('missing', vec3(0, 0, 0), quatFromVec3(defaultRotation()))).not.toThrow();
  });
});
