import * as THREE from 'three';

interface Particle {
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

export class ParticlePool {
  points: THREE.Points;
  private max: number;
  private particles: Particle[];
  private positions: Float32Array;
  private colors: Float32Array;
  private geometry: THREE.BufferGeometry;
  private next = 0;

  constructor(max: number) {
    this.max = max;
    this.particles = new Array(max);
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    for (let i = 0; i < max; i++) {
      this.particles[i] = { life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0 };
      this.positions[i * 3 + 1] = -9999;
      this.colors[i * 3] = 1;
      this.colors[i * 3 + 1] = 1;
      this.colors[i * 3 + 2] = 1;
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.55,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geometry, material);
    this.points.frustumCulled = false;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, life: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const p = this.particles[i];
    p.life = life;
    p.maxLife = life;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
    this.colors[i * 3] = color.r;
    this.colors[i * 3 + 1] = color.g;
    this.colors[i * 3 + 2] = color.b;
  }

  update(dt: number): void {
    for (let i = 0; i < this.max; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        this.positions[i * 3 + 1] = -9999;
        continue;
      }
      this.positions[i * 3] += p.vx * dt;
      this.positions[i * 3 + 1] += p.vy * dt;
      this.positions[i * 3 + 2] += p.vz * dt;
      p.vy += 0.6 * dt;
      p.vx *= Math.exp(-1.2 * dt);
      p.vz *= Math.exp(-1.2 * dt);
      const fade = p.life / p.maxLife;
      this.colors[i * 3] *= 0.985;
      this.colors[i * 3 + 1] *= 0.985;
      this.colors[i * 3 + 2] *= 0.985;
      void fade;
    }
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  reset(): void {
    for (let i = 0; i < this.max; i++) {
      this.particles[i].life = 0;
      this.positions[i * 3 + 1] = -9999;
    }
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
