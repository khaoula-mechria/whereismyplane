// Environnement : ciel en dégradé (couleurs de sommets), tarmac et marquages, aérogare, tour de
// contrôle, véhicules de piste, escalier d'embarquement, ombres de contact et éclairage.

import * as THREE from "three";
import { CABIN, STAIRS } from "./dimensions";
import type { Materials } from "./materials";

const HORIZON = new THREE.Color(0xe3ecf5);
const ZENITH = new THREE.Color(0x4a86cf);

function sky(): THREE.Mesh {
  const g = new THREE.SphereGeometry(700, 32, 16);
  const pos = g.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.min(1, Math.max(0, pos.getY(i) / 700));
    c.copy(HORIZON).lerp(ZENITH, Math.pow(t, 0.6));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }),
  );
  mesh.renderOrder = -1;
  return mesh;
}

function box(w: number, hh: number, d: number, x: number, y: number, z: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, hh, d);
  g.translate(x, y, z);
  return g;
}

function stairs(m: Materials): THREE.Group {
  const g = new THREE.Group();
  const topY = CABIN.floorY - 0.06;
  const z = CABIN.doorZ;
  const run = STAIRS.topX - STAIRS.bottomX;
  const w = STAIRS.halfWidth * 2;
  // Plate-forme haute devant la porte.
  g.add(new THREE.Mesh(box(Math.abs(STAIRS.topX) - 2.02 + 0.1, 0.08, w, (STAIRS.topX - 2.02) / 2 - 0.05, topY - 0.04, z), m.stairs));
  // Marches (InstancedMesh).
  const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(run / STAIRS.steps + 0.04, 0.06, w), m.stairs, STAIRS.steps);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < STAIRS.steps; i += 1) {
    dummy.position.set(STAIRS.topX - (i + 0.5) * (run / STAIRS.steps), topY - ((i + 1) * topY) / (STAIRS.steps + 1), z);
    dummy.updateMatrix();
    steps.setMatrixAt(i, dummy.matrix);
  }
  steps.instanceMatrix.needsUpdate = true;
  g.add(steps);
  // Limons et mains courantes.
  const slope = Math.atan2(topY, run);
  const length = Math.hypot(run, topY);
  for (const dz of [-STAIRS.halfWidth, STAIRS.halfWidth]) {
    for (const [dy, thick, mat] of [[0, 0.22, m.vehicleBlue], [0.95, 0.05, m.metal]] as const) {
      const rail = new THREE.BoxGeometry(length, thick, 0.05);
      rail.rotateZ(slope);
      rail.translate((STAIRS.topX + STAIRS.bottomX) / 2, topY / 2 + dy, z + dz);
      g.add(new THREE.Mesh(rail, mat));
    }
    const post = box(0.05, 0.95, 0.05, STAIRS.topX + 0.05, topY + 0.47, z + dz);
    g.add(new THREE.Mesh(post, m.metal));
  }
  // Châssis du camion-escalier et roues.
  g.add(new THREE.Mesh(box(3.4, 0.4, w + 0.4, STAIRS.topX - 1.7, 0.55, z), m.vehicleBlue));
  const wheel = new THREE.CylinderGeometry(0.35, 0.35, 0.3, 18);
  wheel.rotateX(Math.PI / 2);
  for (const x of [STAIRS.topX - 0.4, STAIRS.topX - 3.0]) {
    for (const dz of [-(STAIRS.halfWidth + 0.25), STAIRS.halfWidth + 0.25]) {
      const wg = wheel.clone();
      wg.translate(x, 0.35, z + dz);
      g.add(new THREE.Mesh(wg, m.rubber));
    }
  }
  return g;
}

function terminal(m: Materials): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(box(24, 13, 170, 62, 6.5, -10), m.terminal));
  g.add(new THREE.Mesh(box(0.3, 6, 166, 49.9, 7.5, -10), m.terminalGlass));
  g.add(new THREE.Mesh(box(26, 0.8, 172, 62, 13.4, -10), m.tower));
  // Tour de contrôle.
  const shaft = new THREE.CylinderGeometry(2.4, 3.2, 40, 20);
  shaft.translate(105, 20, -95);
  g.add(new THREE.Mesh(shaft, m.tower));
  const cab = new THREE.CylinderGeometry(6.5, 5, 5, 20);
  cab.translate(105, 42.5, -95);
  g.add(new THREE.Mesh(cab, m.terminalGlass));
  const roof = new THREE.CylinderGeometry(7, 7, 0.8, 20);
  roof.translate(105, 45.4, -95);
  g.add(new THREE.Mesh(roof, m.tower));
  return g;
}

function markings(m: Materials): THREE.Group {
  const g = new THREE.Group();
  // Ligne d'entrée au poste (jaune), barre d'arrêt et périmètre de sécurité (blanc).
  g.add(new THREE.Mesh(box(0.25, 0.01, 160, 0, 0.005, 10), m.lineYellow));
  g.add(new THREE.Mesh(box(4, 0.01, 0.35, 0, 0.005, -15.6), m.lineYellow));
  for (const x of [-22, 22]) g.add(new THREE.Mesh(box(0.2, 0.01, 60, x, 0.005, 2), m.lineWhite));
  g.add(new THREE.Mesh(box(44, 0.01, 0.2, 0, 0.005, -28), m.lineWhite));
  g.add(new THREE.Mesh(box(44, 0.01, 0.2, 0, 0.005, 32), m.lineWhite));
  // Voie de circulation au loin (tirets).
  const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.01, 4), m.lineYellow, 40);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 40; i += 1) {
    dummy.position.set(-60, 0.005, -160 + i * 9);
    dummy.updateMatrix();
    dashes.setMatrixAt(i, dummy.matrix);
  }
  dashes.instanceMatrix.needsUpdate = true;
  g.add(dashes);
  return g;
}

function vehicles(m: Materials): THREE.Group {
  const g = new THREE.Group();
  // Tracteur à bagages et chariots, côté gauche.
  g.add(new THREE.Mesh(box(1.6, 1.2, 2.4, -9, 0.9, -2), m.vehicle));
  for (let i = 0; i < 3; i += 1) {
    g.add(new THREE.Mesh(box(1.6, 1.0, 2.2, -9, 0.8, 1.0 + i * 2.8), m.lineWhite));
  }
  // Camion avitailleur, côté droit.
  g.add(new THREE.Mesh(box(2.4, 2.2, 3.0, 11, 1.4, -9), m.vehicle));
  const tank = new THREE.CylinderGeometry(1.2, 1.2, 6, 20);
  tank.rotateX(Math.PI / 2);
  tank.translate(11, 1.7, -3.6);
  g.add(new THREE.Mesh(tank, m.lineWhite));
  // Cônes de sécurité aux saumons d'aile et au nez.
  const cone = new THREE.ConeGeometry(0.22, 0.7, 12);
  cone.translate(0, 0.35, 0);
  const cones = new THREE.InstancedMesh(cone, m.cone, 4);
  const dummy = new THREE.Object3D();
  [[-18, 5.5], [18, 5.5], [0, -18.6], [-4, 24]].forEach(([x, z], i) => {
    dummy.position.set(x ?? 0, 0, z ?? 0);
    dummy.updateMatrix();
    cones.setMatrixAt(i, dummy.matrix);
  });
  cones.instanceMatrix.needsUpdate = true;
  g.add(cones);
  return g;
}

function contactShadows(m: Materials): THREE.Group {
  const g = new THREE.Group();
  const ellipse = (sx: number, sz: number, x: number, z: number, opacity: number): void => {
    const geo = new THREE.CircleGeometry(1, 40);
    geo.rotateX(-Math.PI / 2);
    geo.scale(sx, 1, sz);
    geo.translate(x, 0.012, z);
    const mat = m.shadow.clone();
    mat.opacity = opacity;
    g.add(new THREE.Mesh(geo, mat));
  };
  ellipse(2.6, 21, 0, 1.5, 0.22);
  ellipse(16, 4.5, 0, 2.5, 0.1);
  ellipse(7, 2.2, 0, 19.5, 0.08);
  return g;
}

export function buildEnvironment(m: Materials, scene: THREE.Scene): THREE.Group {
  const g = new THREE.Group();
  g.name = "environment";
  scene.background = HORIZON.clone();
  scene.fog = new THREE.Fog(HORIZON.getHex(), 160, 620);
  g.add(sky());
  const ground = new THREE.PlaneGeometry(1400, 1400);
  ground.rotateX(-Math.PI / 2);
  g.add(new THREE.Mesh(ground, m.tarmac));
  g.add(markings(m), terminal(m), vehicles(m), stairs(m), contactShadows(m));

  const hemi = new THREE.HemisphereLight(0xdcebff, 0x5b6068, 1.5);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
  sun.position.set(-45, 70, -35);
  g.add(hemi, sun);
  return g;
}
