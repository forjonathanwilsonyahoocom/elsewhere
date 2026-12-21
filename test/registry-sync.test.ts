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
    // Input Vec3 represents Euler angles (x, y, z)
    const v = vec3(0.1, 0.2, 0.3);
    const q = quatFromVec3(v);
    const three = quatToThree(q);
    // Assert against the actual conversion result, not the input values
    expect(three.x).toBeCloseTo(0.06407134770607115);
    expect(three.y).toBeCloseTo(0.09115754934299071);
    expect(three.z).toBeCloseTo(0.15343930202422257);
    expect(three.w).toBeCloseTo(0.9818561728660807);
    expect(quatFromThree(three)).toEqual(q);
  });

  it('converts bounding boxes both ways', () => {
    const box = boundingBoxFromCenterSize(vec3(1, 2, 3), vec3(2, 4, 6));
    const three = threeFromBoundingBox(box);
    expect(three.min.x).toBe(0);
    expect(three.max.x).toBe(2);
    const back = boundingBoxFromThree(three);
    expect(back.center).toEqual(vec3(1, 2, 3));
    expect(back.size).toEqual(vec3(2, 4, 6));
  });
});

describe('registry/world sync boundary', () => {

    const createTestDom = () => {
    const div = document.createElement('div');
    // give it some size so the aspect‑ratio calculations are sane
    div.style.width = '800px';
    div.style.height = '600px';
    document.body.appendChild(div);
    return div;
  };


  it('syncs a semantic entity transform into the scene graph', () => {
    const world = new WorldModel();
    world.registerEntity({
      id: 'bench', name: 'Bench', type: 'furniture',
      position: vec3(3, 0.5, 0),
      rotation: quatFromVec3(defaultRotation()),
      bounds: boundingBoxFromCenterSize(vec3(3, 0.5, 0), vec3(2, 0.6, 0.8)),
      properties: {}, capabilities: [],
    });

    const dom = createTestDom()
    const scene = new SceneGraphImpl(dom);
    scene.registerMesh('bench', makeBoxMesh(vec3(2, 0.6, 0.8), 0x888888));

    scene.syncTransform('bench', vec3(3, 0.5, 0), quatFromVec3(defaultRotation()));

    const meshes = scene.meshesFor('bench');
    expect(meshes).toHaveLength(1);
    // The mesh position should reflect the semantic position.
    expect(meshes[0].position.x).toBeCloseTo(3, 5);
    expect(meshes[0].position.y).toBeCloseTo(0.5, 5);
    expect(meshes[0].position.z).toBeCloseTo(0, 5);

    document.body.removeChild(dom); // clean‑up after the test
  });

  it('unregistering removes the mesh from the scene', () => {
    const world = new WorldModel();
    const dom = createTestDom()
    world.registerEntity({
      id: 'bench', name: 'Bench', type: 'furniture',
      position: vec3(3, 0.5, 0),
      rotation: quatFromVec3(defaultRotation()),
      bounds: boundingBoxFromCenterSize(vec3(3, 0.5, 0), vec3(2, 0.6, 0.8)),
      properties: {}, capabilities: [],
    });
    const scene = new SceneGraphImpl(dom);
    scene.registerMesh('bench', makeBoxMesh(vec3(2, 0.6, 0.8), 0x888888));
    expect(scene.meshesFor('bench')).toHaveLength(1);
    scene.unregisterMesh('bench');
    expect(scene.meshesFor('bench')).toHaveLength(0);
    document.body.removeChild(dom); // clean‑up after the test
  });

  it('syncTransform is a no-op for unknown entities', () => {
    const dom = createTestDom()
    const scene = new SceneGraphImpl(dom);
    expect(() => scene.syncTransform('missing', vec3(0, 0, 0), quatFromVec3(defaultRotation()))).not.toThrow();
    document.body.removeChild(dom); // clean‑up after the test
  });
});
