import * as THREE from 'three';

export interface KartModel {
  group: THREE.Group;
  body: THREE.Group;
  frontLeft: THREE.Group;
  frontRight: THREE.Group;
  wheels: THREE.Mesh[];
  shield: THREE.Mesh;
  flame: THREE.Mesh;
  contactShadow: THREE.Mesh;
  dispose: () => void;
}

export function buildKartModel(colorCss: string): KartModel {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const bodyColor = new THREE.Color(colorCss);
  const bodyMat = new THREE.MeshLambertMaterial({ color: bodyColor });
  const accentMat = new THREE.MeshLambertMaterial({ color: bodyColor.clone().offsetHSL(0, 0.05, -0.14) });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x20222f });
  const tireMat = new THREE.MeshLambertMaterial({ color: 0x15151c });
  const metalMat = new THREE.MeshLambertMaterial({ color: 0xb9c0cc });
  const suitMat = new THREE.MeshLambertMaterial({ color: 0x2c3352 });
  const helmetMat = new THREE.MeshLambertMaterial({ color: bodyColor.clone().offsetHSL(0, 0, 0.16) });

  const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    body.add(mesh);
    return mesh;
  };

  addBox(1.45, 0.42, 2.55, 0, 0.68, 0, bodyMat);
  addBox(1.0, 0.3, 0.85, 0, 0.62, 1.62, bodyMat);
  addBox(1.5, 0.16, 0.28, 0, 0.52, 2.02, accentMat);
  addBox(0.3, 0.34, 1.5, 0.86, 0.66, -0.1, accentMat);
  addBox(0.3, 0.34, 1.5, -0.86, 0.66, -0.1, accentMat);
  addBox(0.95, 0.2, 0.9, 0, 0.9, 0.25, darkMat);
  addBox(0.95, 0.72, 0.28, 0, 1.08, -0.85, darkMat);
  addBox(1.55, 0.12, 0.5, 0, 1.45, -1.28, accentMat);
  addBox(0.12, 0.42, 0.12, 0.6, 1.25, -1.28, darkMat);
  addBox(0.12, 0.42, 0.12, -0.6, 1.25, -1.28, darkMat);
  addBox(0.5, 0.62, 0.42, 0, 1.12, -0.35, suitMat);
  addBox(0.62, 0.18, 0.5, 0, 1.42, -0.3, suitMat);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 10), helmetMat);
  helmet.position.set(0, 1.74, -0.28);
  body.add(helmet);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.12), darkMat);
  visor.position.set(0, 1.76, 0.02);
  body.add(visor);

  const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 6, 14), darkMat);
  wheelRing.position.set(0, 1.22, 0.28);
  wheelRing.rotation.x = -0.55;
  body.add(wheelRing);

  const exhaustMat = metalMat;
  for (const x of [-0.35, 0.35]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.55, 8), exhaustMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(x, 0.88, -1.5);
    body.add(pipe);
  }

  const wheelGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.38, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.4, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const wheels: THREE.Mesh[] = [];
  const frontLeft = new THREE.Group();
  frontLeft.position.set(-0.95, 0.44, 1.05);
  const flWheel = new THREE.Mesh(wheelGeo, tireMat);
  flWheel.add(new THREE.Mesh(hubGeo, metalMat));
  frontLeft.add(flWheel);
  body.add(frontLeft);
  wheels.push(flWheel);

  const frontRight = new THREE.Group();
  frontRight.position.set(0.95, 0.44, 1.05);
  const frWheel = new THREE.Mesh(wheelGeo, tireMat);
  frWheel.add(new THREE.Mesh(hubGeo, metalMat));
  frontRight.add(frWheel);
  body.add(frontRight);
  wheels.push(frWheel);

  const rearLeft = new THREE.Mesh(wheelGeo, tireMat);
  rearLeft.add(new THREE.Mesh(hubGeo, metalMat));
  rearLeft.position.set(-0.98, 0.44, -1.08);
  body.add(rearLeft);
  wheels.push(rearLeft);

  const rearRight = new THREE.Mesh(wheelGeo, tireMat);
  rearRight.add(new THREE.Mesh(hubGeo, metalMat));
  rearRight.position.set(0.98, 0.44, -1.08);
  body.add(rearRight);
  wheels.push(rearRight);

  const flameGeo = new THREE.ConeGeometry(0.3, 1.5, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xffb020,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flame = new THREE.Mesh(flameGeo, flameMat);
  flame.position.set(0, 0.88, -2.25);
  flame.visible = false;
  body.add(flame);

  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(1.9, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0x8fe8ff,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  shield.position.set(0, 0.9, 0);
  shield.visible = false;
  group.add(shield);

  // A cheap, stylized contact shadow keeps the kart grounded when real shadow
  // maps are disabled on low-quality devices.
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.45, 24),
    new THREE.MeshBasicMaterial({
      color: 0x090914,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.025, 0.05);
  contactShadow.scale.set(1.12, 0.58, 1);
  group.add(contactShadow);

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
    }
  });
  shield.castShadow = false;
  flame.castShadow = false;
  contactShadow.castShadow = false;

  const dispose = (): void => {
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
    for (const m of materials) m.dispose();
    for (const g of geometries) g.dispose();
  };

  return { group, body, frontLeft, frontRight, wheels, shield, flame, contactShadow, dispose };
}
