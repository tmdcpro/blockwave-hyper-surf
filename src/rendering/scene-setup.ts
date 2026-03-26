import * as THREE from 'three';

/**
 * Create and configure the Three.js scene, camera, and renderer.
 */
export function createScene(): {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
} {
  // Scene
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010108);
  scene.fog = new THREE.FogExp2(0x010108, 0.003);

  // Camera
  const camera = new THREE.PerspectiveCamera(
    90,
    window.innerWidth / window.innerHeight,
    0.1,
    2000
  );

  // Renderer
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = false; // Disabled for performance
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  // Handle resize
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  return { scene, camera, renderer };
}

/**
 * Add lights to the scene.
 */
export function setupLights(scene: THREE.Scene): {
  ambientLight: THREE.AmbientLight;
  directionalLight: THREE.DirectionalLight;
  pointLight: THREE.PointLight;
} {
  // Ambient light (base illumination)
  const ambientLight = new THREE.AmbientLight(0x334455, 0.6);
  scene.add(ambientLight);

  // Directional light (sun-like, from above-forward)
  const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
  directionalLight.position.set(50, 100, 50);
  scene.add(directionalLight);

  // Point light that follows the player (added dynamically)
  const pointLight = new THREE.PointLight(0x00ff44, 0.5, 50);
  pointLight.position.set(0, 10, 0);
  scene.add(pointLight);

  return { ambientLight, directionalLight, pointLight };
}

/**
 * Create a grid-lined skybox / background effect.
 */
export function createSkybox(scene: THREE.Scene): void {
  // Star field
  const starCount = 2000;
  const starGeometry = new THREE.BufferGeometry();
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);

  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI;
    const r = 500 + Math.random() * 500;

    starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPositions[i * 3 + 1] = r * Math.cos(phi);
    starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

    // Greenish-white tint
    const brightness = 0.3 + Math.random() * 0.7;
    starColors[i * 3] = brightness * 0.8;
    starColors[i * 3 + 1] = brightness;
    starColors[i * 3 + 2] = brightness * 0.8;
  }

  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

  const starMaterial = new THREE.PointsMaterial({
    size: 1.5,
    vertexColors: true,
    transparent: true,
    opacity: 0.8,
    sizeAttenuation: true,
  });

  const stars = new THREE.Points(starGeometry, starMaterial);
  scene.add(stars);

  // Grid plane far below (Tron-like)
  const gridHelper = new THREE.GridHelper(2000, 200, 0x002200, 0x001100);
  gridHelper.position.y = -2;
  const gridMaterial = gridHelper.material;
  if (gridMaterial instanceof THREE.Material) {
    gridMaterial.transparent = true;
    gridMaterial.opacity = 0.3;
  }
  scene.add(gridHelper);
}
