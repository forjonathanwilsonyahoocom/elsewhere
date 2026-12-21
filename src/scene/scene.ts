import * as THREE from 'three';
import { Vec3, Quat } from '../world/WorldModel';
import { vec3ToThree, quatToThree } from '../world/registry';

/**
 * The Three.js scene graph is rendering-only (§4). It holds cameras, meshes,
 * lights, and XR input. It does NOT hold the semantic model. A sync bridge
 * keeps the semantic model's spatial representation consistent with this graph.
 */

export interface SceneGraph {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** Register a mesh under a semantic entity id. Rendering-only bookkeeping. */
  registerMesh(entityId: string, mesh: THREE.Object3D): void;
  /** Remove a mesh previously registered. */
  unregisterMesh(entityId: string): void;
  /** Update a mesh's transform from a semantic Vec3/Quat. */
  syncTransform(entityId: string, position: Vec3, rotation: Quat): void;
  /** Return meshes registered for an entity id. */
  meshesFor(entityId: string): THREE.Object3D[];
  /** Render a single frame. */
  render(): void;
}

export class SceneGraphImpl implements SceneGraph {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private readonly meshes = new Map<string, THREE.Object3D>();
  private readonly domElement: HTMLElement;
  constructor(_domElement: HTMLElement) {
    this.domElement = _domElement;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      75,
      this.domElement.clientWidth / this.domElement.clientHeight,
      0.1,
      1000,
    );
    this.camera.position.set(0, 1.6, 3);
    // Ambient + directional lights so rendered geometry is visible.
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const sun = new THREE.DirectionalLight(0xffffff, 0.8);
    sun.position.set(5, 10, 7);
    this.scene.add(sun);
  }

  registerMesh(entityId: string, mesh: THREE.Object3D): void {
    this.meshes.set(entityId, mesh);
    this.scene.add(mesh);
  }

  unregisterMesh(entityId: string): void {
    const mesh = this.meshes.get(entityId);
    if (mesh) {
      this.scene.remove(mesh);
      this.meshes.delete(entityId);
    }
  }

  syncTransform(entityId: string, position: Vec3, rotation: Quat): void {
    const mesh = this.meshes.get(entityId);
    if (mesh) {
      mesh.position.copy(vec3ToThree(position));
      mesh.quaternion.copy(quatToThree(rotation));
    }
  }

  meshesFor(entityId: string): THREE.Object3D[] {
    // Return an array with the single mesh (or an empty array if not found).
    const mesh = this.meshes.get(entityId);
    return mesh ? [mesh] : [];
  }

  render(): void {
    // Rendering is delegated to three's renderer in main.ts; this method exists
    // to make the scene graph self-contained and testable.
    this.camera.updateMatrixWorld();
  }
}

/** Build a simple box mesh for an entity in the scene graph. */
export function makeBoxMesh(size: Vec3, color: number = 0x888888): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
  const material = new THREE.MeshStandardMaterial({ color });
  return new THREE.Mesh(geometry, material);
}
