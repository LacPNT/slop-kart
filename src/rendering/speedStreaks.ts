import * as THREE from 'three';
import { clamp } from '../game/math';

interface Streak {
  x: number;
  y: number;
  z: number;
  len: number;
  speed: number;
}

export class SpeedStreaks {
  object: THREE.LineSegments;
  private material: THREE.LineBasicMaterial;
  private geometry: THREE.BufferGeometry;
  private positions: Float32Array;
  private streaks: Streak[];
  private count: number;

  constructor(count: number) {
    this.count = count;
    this.positions = new Float32Array(count * 6);
    this.streaks = [];
    for (let i = 0; i < count; i++) {
      this.streaks.push({ x: 0, y: 0, z: 0, len: 1, speed: 1 });
      this.resetStreak(i, true);
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.material = new THREE.LineBasicMaterial({
      color: 0xd8ecff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.object = new THREE.LineSegments(this.geometry, this.material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 50;
    this.object.visible = false;
    this.writePositions(0);
  }

  private resetStreak(i: number, initial: boolean): void {
    const side = Math.random() < 0.5 ? -1 : 1;
    this.streaks[i] = {
      x: side * (2.8 + Math.random() * 8.5),
      y: (Math.random() * 2 - 1) * 4.2 + 1.2,
      z: initial ? -8 - Math.random() * 46 : -46 - Math.random() * 8,
      len: 1.8 + Math.random() * 3.2,
      speed: 20 + Math.random() * 26,
    };
  }

  private writePositions(boost: number): void {
    for (let i = 0; i < this.count; i++) {
      const s = this.streaks[i];
      const base = i * 6;
      this.positions[base] = s.x;
      this.positions[base + 1] = s.y;
      this.positions[base + 2] = s.z;
      this.positions[base + 3] = s.x;
      this.positions[base + 4] = s.y;
      this.positions[base + 5] = s.z - s.len * (1 + boost * 1.4);
    }
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  update(camera: THREE.Camera, active: boolean, speedRatio: number, boostStrength: number, dt: number): void {
    if (!active) {
      this.object.visible = false;
      return;
    }
    const speedIntensity = clamp((speedRatio - 0.55) / 0.45, 0, 1) * 0.42;
    const intensity = clamp(speedIntensity + boostStrength * 0.95, 0, 1);
    if (intensity <= 0.01) {
      this.object.visible = false;
      return;
    }
    this.object.visible = true;
    this.object.position.copy(camera.position);
    this.object.quaternion.copy(camera.quaternion);
    this.material.opacity = intensity * 0.65;
    const flow = Math.min(dt, 0.05);
    for (let i = 0; i < this.count; i++) {
      const s = this.streaks[i];
      s.z += (s.speed + speedRatio * 24 + boostStrength * 62) * flow;
      if (s.z > -2.5) this.resetStreak(i, false);
    }
    this.writePositions(boostStrength);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
