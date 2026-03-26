import * as THREE from 'three';
import type { TerrainData } from './terrain-generator';

/**
 * Create an instanced mesh from terrain block data.
 * Uses InstancedMesh for efficient rendering of thousands of blocks.
 */
export function createTerrainMesh(terrainData: TerrainData): THREE.InstancedMesh {
  const { blocks } = terrainData;
  const count = blocks.length;

  // Simple box geometry for each block
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  
  // Material with vertex colors
  const material = new THREE.MeshLambertMaterial({
    vertexColors: false,
  });

  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);

  // Set up instance colors
  const colorArray = new Float32Array(count * 3);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    const block = blocks[i];
    
    dummy.position.set(block.x, block.y, block.z);
    
    // Add slight scale variation for visual interest
    const scaleVariation = 1.0 - block.decay * 0.15;
    dummy.scale.setScalar(scaleVariation);
    
    // Add slight rotation for decayed blocks
    if (block.decay > 0.5) {
      const rotAmount = (block.decay - 0.5) * 0.2;
      dummy.rotation.set(
        (Math.random() - 0.5) * rotAmount,
        (Math.random() - 0.5) * rotAmount,
        (Math.random() - 0.5) * rotAmount
      );
    } else {
      dummy.rotation.set(0, 0, 0);
    }
    
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    // Set instance color
    colorArray[i * 3] = block.color.r;
    colorArray[i * 3 + 1] = block.color.g;
    colorArray[i * 3 + 2] = block.color.b;
  }

  // Apply instance colors
  mesh.instanceColor = new THREE.InstancedBufferAttribute(colorArray, 3);
  mesh.instanceMatrix.needsUpdate = true;

  // Enable frustum culling on the whole mesh
  mesh.frustumCulled = false; // We'll handle this manually if needed
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  return mesh;
}

/**
 * Create a simple ground plane extending beyond the terrain.
 */
export function createGroundPlane(): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(200, 20000);
  const material = new THREE.MeshLambertMaterial({
    color: 0x080808,
    side: THREE.DoubleSide,
  });
  const plane = new THREE.Mesh(geometry, material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(0, -1, 5000);
  plane.receiveShadow = true;
  return plane;
}

/**
 * Create floating particle blocks (decorative, data fragments).
 */
export function createFloatingParticles(
  terrainData: TerrainData,
  candleCount: number
): THREE.InstancedMesh {
  const particleCount = Math.min(candleCount * 2, 500);
  const geometry = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const material = new THREE.MeshBasicMaterial({
    color: 0x00ff44,
    transparent: true,
    opacity: 0.4,
  });

  const mesh = new THREE.InstancedMesh(geometry, material, particleCount);
  const dummy = new THREE.Object3D();
  const colorArray = new Float32Array(particleCount * 3);

  for (let i = 0; i < particleCount; i++) {
    const z = (i / particleCount) * terrainData.totalLength;
    const x = (Math.random() - 0.5) * 30;
    const y = 10 + Math.random() * 40;

    dummy.position.set(x, y, z);
    dummy.scale.setScalar(0.3 + Math.random() * 0.7);
    dummy.rotation.set(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI
    );
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    // Random green/cyan tints
    const hue = 0.3 + Math.random() * 0.2;
    const color = new THREE.Color().setHSL(hue, 1, 0.5);
    colorArray[i * 3] = color.r;
    colorArray[i * 3 + 1] = color.g;
    colorArray[i * 3 + 2] = color.b;
  }

  mesh.instanceColor = new THREE.InstancedBufferAttribute(colorArray, 3);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;

  return mesh;
}
