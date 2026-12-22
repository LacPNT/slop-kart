import * as THREE from 'three';
import type { LandmarkKind, QualityLevel, TrackDefinition, TrackSamples } from '../game/types';
import { pointAtProgress } from '../track/centerline';
import { hazardPointAt } from '../track/hazards';
import { mulberry32 } from '../game/math';

export interface TrackVisuals {
  group: THREE.Group;
  itemBoxes: THREE.Mesh[];
  padMeshes: THREE.Mesh[];
  hazardMeshes: THREE.Object3D[];
  padShader: THREE.ShaderMaterial | null;
  dispose: () => void;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function ribbonGeometry(
  samples: TrackSamples,
  offA: number,
  offB: number,
  y: number,
  colorFor?: (i: number) => THREE.Color,
): THREE.BufferGeometry {
  const n = samples.count;
  const positions = new Float32Array(n * 2 * 3);
  const normals = new Float32Array(n * 2 * 3);
  const colors = colorFor ? new Float32Array(n * 2 * 3) : null;
  for (let i = 0; i < n; i++) {
    const p = samples.points[i];
    const nm = samples.normals[i];
    const ax = p.x + nm.x * offA;
    const az = p.z + nm.z * offA;
    const bx = p.x + nm.x * offB;
    const bz = p.z + nm.z * offB;
    positions[i * 6 + 0] = ax;
    positions[i * 6 + 1] = y;
    positions[i * 6 + 2] = az;
    positions[i * 6 + 3] = bx;
    positions[i * 6 + 4] = y;
    positions[i * 6 + 5] = bz;
    normals[i * 6 + 1] = 1;
    normals[i * 6 + 4] = 1;
    if (colors && colorFor) {
      const c = colorFor(i);
      colors[i * 6 + 0] = c.r;
      colors[i * 6 + 1] = c.g;
      colors[i * 6 + 2] = c.b;
      colors[i * 6 + 3] = c.r;
      colors[i * 6 + 4] = c.g;
      colors[i * 6 + 5] = c.b;
    }
  }
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a0 = i * 2;
    const b0 = i * 2 + 1;
    const a1 = j * 2;
    const b1 = j * 2 + 1;
    indices.push(a0, a1, b0, b0, a1, b1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

function makeDashGeometry(samples: TrackSamples, y: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const n = samples.count;
  let v = 0;
  for (let i = 0; i < n; i += 9) {
    for (let k = 0; k < 3; k++) {
      const i0 = (i + k) % n;
      const i1 = (i + k + 1) % n;
      for (const idx of [i0, i1]) {
        const p = samples.points[idx];
        const nm = samples.normals[idx];
        positions.push(p.x + nm.x * -0.11, y, p.z + nm.z * -0.11);
        positions.push(p.x + nm.x * 0.11, y, p.z + nm.z * 0.11);
      }
      indices.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
      v += 4;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

function makeCheckerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const cols = 16;
  const rows = 4;
  const cw = canvas.width / cols;
  const ch = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111118' : '#f5f5f5';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBannerTexture(accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#171425';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 10);
  ctx.fillRect(0, canvas.height - 10, canvas.width, 10);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? accent : '#f5f5f5';
    ctx.fillRect(i * 26, canvas.height - 30, 26, 30);
    ctx.fillRect(canvas.width - (i + 1) * 26, 0, 26, 30);
  }
  ctx.font = '900 italic 72px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#0c0a16';
  ctx.strokeText('SLOP KART', canvas.width / 2, canvas.height / 2 + 2);
  ctx.fillStyle = '#fff7e8';
  ctx.fillText('SLOP KART', canvas.width / 2, canvas.height / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeItemBoxTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#ff5cd6');
  grad.addColorStop(0.55, '#9b5cff');
  grad.addColorStop(1, '#3fc8ff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.font = '900 86px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#2a1450';
  ctx.strokeText('?', 64, 70);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('?', 64, 70);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePadTexture(accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 160);
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const y0 = 18 + i * 46;
    ctx.strokeStyle = '#12101c';
    ctx.beginPath();
    ctx.moveTo(26, y0);
    ctx.lineTo(64, y0 + 28);
    ctx.lineTo(102, y0);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(26, y0);
    ctx.lineTo(64, y0 + 28);
    ctx.lineTo(102, y0);
    ctx.stroke();
    ctx.lineWidth = 14;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHazardStripesTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1a1424';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#ffcf33';
  for (let i = -64; i < 256; i += 56) {
    ctx.beginPath();
    ctx.moveTo(i, 64);
    ctx.lineTo(i + 26, 64);
    ctx.lineTo(i + 26 + 64, 0);
    ctx.lineTo(i + 64, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildLandmark(kind: LandmarkKind, theme: TrackDefinition['theme'], half: number): THREE.Group {
  const group = new THREE.Group();
  const accent = new THREE.Color(theme.accent);
  const stoneColor = theme.scenery === 'cactus' ? 0xb87a4a : theme.scenery === 'trees' ? 0xe8e2d4 : 0x3a2f6d;
  const stoneMat = new THREE.MeshLambertMaterial({ color: stoneColor });
  const accentMat = new THREE.MeshBasicMaterial({ color: accent });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x1a1726 });

  if (kind === 'arch' || kind === 'ring') {
    const radius = half + 2.8;
    const isRing = kind === 'ring';
    const tube = isRing ? 0.85 : 1.25;
    const mat = isRing
      ? new THREE.MeshBasicMaterial({ color: theme.curbA })
      : new THREE.MeshLambertMaterial({ color: stoneColor });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 7, 22, Math.PI), mat);
    arch.position.y = 0.1;
    group.add(arch);
    if (isRing) {
      const inner = new THREE.Mesh(new THREE.TorusGeometry(radius - 1.1, 0.35, 6, 20, Math.PI), accentMat);
      inner.position.y = 0.1;
      group.add(inner);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.8, 2.2, 8), darkMat);
        post.position.set(side * radius, 1.1, 0);
        group.add(post);
      }
    } else {
      for (const side of [-1, 1]) {
        const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 2.6), stoneMat);
        base.position.set(side * radius, 1.2, 0);
        group.add(base);
      }
      const keystone = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 2.2), accentMat);
      keystone.position.set(0, radius + 0.2, 0);
      group.add(keystone);
    }
    return group;
  }

  if (kind === 'windmill') {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, 10, 8), new THREE.MeshLambertMaterial({ color: 0xf1e7d0 }));
    tower.position.y = 5;
    group.add(tower);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.9, 2.2, 8), new THREE.MeshLambertMaterial({ color: 0xb8433a }));
    roof.position.y = 11.1;
    group.add(roof);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.7, 8), darkMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, 9.2, 1.5);
    group.add(hub);
    const bladeMat = new THREE.MeshLambertMaterial({ color: 0xfff7e8 });
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.75, 5.2, 0.22), i % 2 === 0 ? bladeMat : accentMat);
      blade.position.y = 2.7;
      arm.add(blade);
      arm.position.set(0, 9.2, 1.9);
      arm.rotation.z = (i * Math.PI) / 2 + 0.35;
      group.add(arm);
    }
    return group;
  }

  if (kind === 'tower') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.0, 2.2, 8), darkMat);
    base.position.y = 1.1;
    group.add(base);
    const body = new THREE.Mesh(new THREE.ConeGeometry(1.9, 11, 6), stoneMat);
    body.position.y = 7.6;
    group.add(body);
    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(1.75 - i * 0.35, 0.22, 6, 14), accentMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 5 + i * 2.6;
      group.add(band);
    }
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), accentMat);
    orb.position.y = 14.3;
    group.add(orb);
    return group;
  }

  // beacon
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 1.4, 8), darkMat);
  base.position.y = 0.7;
  group.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.46, 10.5, 6), new THREE.MeshLambertMaterial({ color: 0xdedde8 }));
  pole.position.y = 6.2;
  group.add(pole);
  const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(1.35, 0), accentMat);
  lamp.position.y = 12.2;
  group.add(lamp);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.18, 6, 18), accentMat);
  halo.position.y = 12.2;
  group.add(halo);
  return group;
}

function makeAnimatedPadMaterial(accent: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(accent) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        float stripe = step(0.5, fract((vUv.x + vUv.y * 0.5) * 7.0 - uTime * 1.8));
        float edge = smoothstep(0.02, 0.12, vUv.x) * smoothstep(0.02, 0.12, 1.0 - vUv.x);
        vec3 color = mix(uColor * 0.35, uColor * 1.65, stripe);
        gl_FragColor = vec4(color, edge * 0.88);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function disposeGroup(group: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) materials.add(m);
    }
  });
  for (const m of materials) {
    const anyMat = m as THREE.MeshBasicMaterial;
    if (anyMat.map) anyMat.map.dispose();
    m.dispose();
  }
  for (const g of geometries) g.dispose();
}

export function buildTrackVisuals(
  track: TrackDefinition,
  samples: TrackSamples,
  quality: QualityLevel,
  reducedEffects = false,
): TrackVisuals {
  const group = new THREE.Group();
  const theme = track.theme;
  const rng = mulberry32(hashString(track.id) + 7);
  const half = samples.halfWidth;
  const colorA = new THREE.Color(theme.curbA);
  const colorB = new THREE.Color(theme.curbB);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(460, 48),
    new THREE.MeshLambertMaterial({ color: theme.ground }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.07;
  ground.receiveShadow = quality !== 'low';
  group.add(ground);

  const road = new THREE.Mesh(
    ribbonGeometry(samples, -half, half, 0.02),
    new THREE.MeshLambertMaterial({ color: theme.road, side: THREE.DoubleSide }),
  );
  road.receiveShadow = quality !== 'low';
  group.add(road);

  const curbMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  for (const side of [1, -1]) {
    const offA = side * (half + 0.02);
    const offB = side * (half + 0.9);
    const geo = ribbonGeometry(samples, offA, offB, 0.035, (i) => (Math.floor(i / 2) % 2 === 0 ? colorA : colorB));
    group.add(new THREE.Mesh(geo, curbMat));
  }

  const dashes = new THREE.Mesh(
    makeDashGeometry(samples, 0.05),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
  );
  group.add(dashes);

  // Start line and gate
  const startTp = pointAtProgress(samples, 0, 0);
  const startHeading = Math.atan2(startTp.tangent.x, startTp.tangent.z);

  const checkerTex = makeCheckerTexture();
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(track.width * 0.94, 2.4),
    new THREE.MeshBasicMaterial({ map: checkerTex, side: THREE.DoubleSide }),
  );
  startLine.geometry.rotateX(-Math.PI / 2);
  startLine.position.set(startTp.point.x, 0.055, startTp.point.z);
  startLine.rotation.y = startHeading;
  group.add(startLine);

  const gate = new THREE.Group();
  gate.position.set(startTp.point.x, 0, startTp.point.z);
  gate.rotation.y = startHeading;
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0x242233 });
  const pillarGeo = new THREE.BoxGeometry(0.65, 5.4, 0.65);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(side * (half + 1.1), 2.7, 0);
    pillar.castShadow = quality === 'high';
    gate.add(pillar);
  }
  const accentCss = '#' + new THREE.Color(theme.accent).getHexString();
  const bannerTex = makeBannerTexture(accentCss);
  const bannerSide = new THREE.MeshLambertMaterial({ color: 0x171425 });
  const bannerFace = new THREE.MeshBasicMaterial({ map: bannerTex });
  const bannerMats: THREE.Material[] = [bannerSide, bannerSide, bannerSide, bannerSide, bannerFace, bannerFace];
  const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 3.4, 1.25, 0.55), bannerMats);
  banner.position.set(0, 5.35, 0);
  gate.add(banner);
  group.add(gate);

  // Boost pads
  const padGeo = new THREE.PlaneGeometry(3.4, 3.9);
  padGeo.rotateX(-Math.PI / 2);
  const padShader = quality === 'low' || reducedEffects ? null : makeAnimatedPadMaterial(theme.accent);
  const padMat = padShader ?? new THREE.MeshBasicMaterial({
    map: makePadTexture(accentCss),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const padMeshes: THREE.Mesh[] = [];
  for (const pad of track.boostPads) {
    const tp = pointAtProgress(samples, pad.progress, pad.lateral);
    const mesh = new THREE.Mesh(padGeo, padMat);
    mesh.position.set(tp.point.x, 0.065, tp.point.z);
    mesh.rotation.y = Math.atan2(tp.tangent.x, tp.tangent.z);
    group.add(mesh);
    padMeshes.push(mesh);
  }

  // Item boxes
  const boxTex = makeItemBoxTexture();
  const boxMat = new THREE.MeshBasicMaterial({ map: boxTex });
  const boxGeo = new THREE.BoxGeometry(1.25, 1.25, 1.25);
  const itemBoxes: THREE.Mesh[] = [];
  for (const boxDef of track.itemBoxes) {
    const tp = pointAtProgress(samples, boxDef.progress, boxDef.lateral);
    const mesh = new THREE.Mesh(boxGeo, boxMat);
    mesh.position.set(tp.point.x, 1.35, tp.point.z);
    group.add(mesh);
    itemBoxes.push(mesh);
  }

  // Sweeper hazards: a moving hazard orb plus a painted warning band across the road.
  const hazardMeshes: THREE.Object3D[] = [];
  if (track.hazards.length > 0) {
    const stripeTex = makeHazardStripesTexture();
    const bandMat = new THREE.MeshBasicMaterial({ map: stripeTex, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide });
    const orbMat = new THREE.MeshLambertMaterial({ color: 0xff3b30 });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
    for (const hazardDef of track.hazards) {
      const tp = pointAtProgress(samples, hazardDef.progress, 0);
      const heading = Math.atan2(tp.tangent.x, tp.tangent.z);
      const band = new THREE.Mesh(new THREE.PlaneGeometry(track.width * 0.96, 2.3), bandMat);
      band.geometry.rotateX(-Math.PI / 2);
      band.position.set(tp.point.x, 0.06, tp.point.z);
      band.rotation.y = heading;
      group.add(band);

      const hp = hazardPointAt(samples, hazardDef, 0);
      const orb = new THREE.Group();
      orb.position.set(hp.point.x, 0, hp.point.z);
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), orbMat);
      ball.scale.setScalar(hp.radius);
      ball.position.y = hp.radius * 0.95;
      ball.castShadow = quality === 'high';
      orb.add(ball);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(hp.radius * 1.25, 0.14, 6, 16), ringMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = hp.radius * 0.95;
      orb.add(halo);
      group.add(orb);
      hazardMeshes.push(orb);
    }
  }

  // Landmarks at section boundaries: navigation cues visible on approach.
  for (const landmark of track.landmarks) {
    const tp = pointAtProgress(samples, landmark.progress, landmark.lateral ?? 0);
    const lm = buildLandmark(landmark.kind, theme, half);
    lm.position.set(tp.point.x, 0, tp.point.z);
    lm.rotation.y = Math.atan2(tp.tangent.x, tp.tangent.z);
    group.add(lm);
  }

  // Background hills
  const hillMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(theme.fog).multiplyScalar(0.72) });
  const hillGeo = new THREE.ConeGeometry(1, 1, 6);
  const hillCount = quality === 'low' ? 8 : 14;
  const hills = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < hillCount; i++) {
    const ang = (i / hillCount) * Math.PI * 2 + rng() * 0.25;
    const rad = 260 + rng() * 90;
    const h = 20 + rng() * 34;
    const w = 45 + rng() * 55;
    dummy.position.set(Math.cos(ang) * rad, h / 2 - 2, Math.sin(ang) * rad);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
  }
  hills.instanceMatrix.needsUpdate = true;
  group.add(hills);

  // Roadside marker posts: regular near-field references that make speed readable.
  const markerStep = quality === 'high' ? 8 : quality === 'medium' ? 11 : 17;
  const markerSliceCount = Math.ceil(samples.count / markerStep);
  const markerCount = markerSliceCount * 2;
  const postGeo = new THREE.BoxGeometry(0.16, 1.05, 0.16);
  const postMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const posts = new THREE.InstancedMesh(postGeo, postMat, markerCount);
  const markerA = new THREE.Color(theme.accent);
  const markerB = new THREE.Color(0xf5f7ff);
  let markerIndex = 0;
  for (let m = 0; m < markerSliceCount; m++) {
    const si = (m * markerStep) % samples.count;
    const p = samples.points[si];
    const nm = samples.normals[si];
    for (const side of [-1, 1]) {
      const lateral = side * (half + 1.25);
      dummy.position.set(p.x + nm.x * lateral, 0.525, p.z + nm.z * lateral);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(markerIndex, dummy.matrix);
      posts.setColorAt(markerIndex, m % 2 === 0 ? markerA : markerB);
      markerIndex++;
    }
  }
  posts.instanceMatrix.needsUpdate = true;
  if (posts.instanceColor) posts.instanceColor.needsUpdate = true;
  posts.castShadow = quality === 'high';
  group.add(posts);

  // Scenery props
  const step = quality === 'high' ? 8 : quality === 'medium' ? 13 : 22;
  const props: { x: number; z: number; rot: number; scale: number }[] = [];
  for (let i = 0; i < samples.count; i += step) {
    for (const side of [-1, 1]) {
      if (rng() < 0.4) continue;
      const lateral = side * (half + 8 + rng() * 17);
      const p = samples.points[i];
      const nm = samples.normals[i];
      props.push({
        x: p.x + nm.x * lateral + (rng() - 0.5) * 4,
        z: p.z + nm.z * lateral + (rng() - 0.5) * 4,
        rot: rng() * Math.PI * 2,
        scale: 0.8 + rng() * 0.65,
      });
    }
  }
  const propCount = props.length;

  if (theme.scenery === 'trees') {
    const trunkGeo = new THREE.CylinderGeometry(0.26, 0.38, 2.6, 6);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2b });
    const leafGeo = new THREE.ConeGeometry(1.65, 4.6, 7);
    const leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, propCount);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, propCount);
    const c1 = new THREE.Color(0x2f9e5b);
    const c2 = new THREE.Color(0x1f7f4d);
    const c3 = new THREE.Color(0x57b85f);
    const leafColors = [c1, c2, c3];
    props.forEach((pr, i) => {
      dummy.position.set(pr.x, 1.3 * pr.scale, pr.z);
      dummy.rotation.set(0, pr.rot, 0);
      dummy.scale.set(pr.scale, pr.scale, pr.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      const ls = pr.scale * (0.9 + (i % 3) * 0.08);
      dummy.position.set(pr.x, 2.5 * pr.scale + 2.3 * ls, pr.z);
      dummy.rotation.set(0, pr.rot + i, 0);
      dummy.scale.set(ls, ls, ls);
      dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix);
      leaves.setColorAt(i, leafColors[i % leafColors.length]);
    });
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    trunks.castShadow = quality === 'high';
    leaves.castShadow = quality === 'high';
    group.add(trunks, leaves);
  } else if (theme.scenery === 'cactus') {
    const cactusGeo = new THREE.CylinderGeometry(0.34, 0.44, 3.2, 6);
    const cactusMat = new THREE.MeshLambertMaterial({ color: 0x3f8b50 });
    const cactus = new THREE.InstancedMesh(cactusGeo, cactusMat, propCount);
    const rockGeo = new THREE.DodecahedronGeometry(0.9, 0);
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x8d7a66 });
    const rockCount = Math.ceil(propCount * 0.8);
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    props.forEach((pr, i) => {
      const s = pr.scale * 1.15;
      dummy.position.set(pr.x, 1.6 * s, pr.z);
      dummy.rotation.set(0, pr.rot, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      cactus.setMatrixAt(i, dummy.matrix);
    });
    for (let i = 0; i < rockCount; i++) {
      const ang = rng() * Math.PI * 2;
      const p = samples.points[Math.floor(rng() * samples.count)];
      const nm = samples.normals[Math.floor(rng() * samples.count)];
      const lateral = (rng() < 0.5 ? -1 : 1) * (half + 7 + rng() * 22);
      const s = 0.5 + rng() * 1.4;
      dummy.position.set(p.x + nm.x * lateral, 0.35 * s, p.z + nm.z * lateral);
      dummy.rotation.set(rng() * 0.5, ang, rng() * 0.5);
      dummy.scale.set(s, s * 0.75, s);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    cactus.instanceMatrix.needsUpdate = true;
    rocks.instanceMatrix.needsUpdate = true;
    cactus.castShadow = quality === 'high';
    rocks.castShadow = quality === 'high';
    group.add(cactus, rocks);
  } else {
    const crystalGeo = new THREE.OctahedronGeometry(0.85, 0);
    const crystalMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, propCount);
    const neonA = new THREE.Color(0x00f5ff);
    const neonB = new THREE.Color(0xff2fd0);
    const neonC = new THREE.Color(0x9b6bff);
    props.forEach((pr, i) => {
      const h = 3.0 + (i % 4) * 1.1;
      dummy.position.set(pr.x, h * 0.85, pr.z);
      dummy.rotation.set(0, pr.rot, 0);
      dummy.scale.set(pr.scale * 0.9, h, pr.scale * 0.9);
      dummy.updateMatrix();
      crystals.setMatrixAt(i, dummy.matrix);
      crystals.setColorAt(i, [neonA, neonB, neonC][i % 3]);
    });
    crystals.instanceMatrix.needsUpdate = true;
    if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;
    group.add(crystals);
  }

  return {
    group,
    itemBoxes,
    padMeshes,
    hazardMeshes,
    padShader,
    dispose: () => disposeGroup(group),
  };
}
