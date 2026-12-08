import * as THREE from 'three';

/**
 * WebGL renderer that draws at a fraction of the screen resolution; CSS
 * scales the canvas back up with nearest-neighbour filtering. pixelSize = 1
 * is full resolution, 3 gives a chunky PS1-ish look.
 */
export class RetroRenderer {
  constructor(container, { pixelSize = 3 } = {}) {
    this.container = container;
    this.pixelSize = pixelSize;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.cameras = new Set();
    window.addEventListener('resize', () => this.resize());
  }

  get domElement() {
    return this.renderer.domElement;
  }

  track(camera) {
    this.cameras.add(camera);
    this.resize();
  }

  setPixelSize(n) {
    this.pixelSize = n;
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = n => Math.max(1, Math.floor(n));
    // At pixelSize 1 use the real device pixel ratio for a crisp comparison.
    const scale = this.pixelSize === 1 ? Math.min(window.devicePixelRatio, 2) : 1 / this.pixelSize;
    this.renderer.setSize(dpr(w * scale), dpr(h * scale), false);
    for (const cam of this.cameras) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
  }

  render(scene, camera) {
    this.renderer.render(scene, camera);
  }
}
