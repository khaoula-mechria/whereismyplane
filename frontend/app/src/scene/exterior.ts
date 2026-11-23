// Extérieur de l'avion, entièrement procédural : fuselage (avec ouverture de porte), nez, cône de
// queue, ailes, empennages, moteurs, trains, hublots et livrée.

import * as THREE from "three";
import {
  CABIN,
  FUSELAGE,
  INNER_RADIUS,
  noseSection,
  tailRadiusFactor,
  tailRise,
} from "./dimensions";
import type { Materials } from "./materials";

const { radius: R, centerY: CY } = FUSELAGE;
const TAU = Math.PI * 2;

/**
 * Vitres du poste de pilotage, trois par côté comme sur un avion de ligne : pare-brise avant,
 * vitre d'angle, vitre latérale. Chacune est un morceau de la surface du nez entre deux hauteurs
 * (`y0`, `y1`, en mètres) dont les bords latéraux sont verticaux vus du siège : à `x` constant
 * pour les vitres avant et d'angle, à `d` constant (position sur le profil du nez, 0 = jonction,
 * 1 = pointe) pour les vitres latérales. L'œil des pilotes est à 4,4 m, l'auvent à 4,08 m.
 */
export type WindshieldPane =
  | { kind: "front"; x0: number; x1: number; y0: number; y1: number }
  | { kind: "side"; d0: number; d1: number; y0: number; y1: number; side: -1 | 1 };

const HALF_PANES: ReadonlyArray<(side: -1 | 1) => WindshieldPane> = [
  (side) => ({ kind: "front", x0: side * 0.04, x1: side * 0.6, y0: 4.12, y1: 4.98 }),
  (side) => ({ kind: "front", x0: side * 0.68, x1: side * 1.14, y0: 4.1, y1: 4.7 }),
  (side) => ({ kind: "side", d0: 0.2, d1: 0.4, y0: 4.08, y1: 4.55, side }),
];

export const WINDSHIELD_PANES: readonly WindshieldPane[] = ([-1, 1] as const).flatMap((side) => HALF_PANES.map((make) => make(side)));

const PANE_D = { min: 0.05, max: 0.95 } as const;

const noseZ = (d: number): number => FUSELAGE.bodyStartZ - d * FUSELAGE.noseLength;

/** Point de la surface du nez à l'abscisse `x` et à la hauteur `y` (le plus en avant possible). */
function frontPoint(x: number, y: number, scale: number): [number, number, number] {
  // g(d) = 1 − (x/w)² − ((y − c)/h)² décroît avec d : bissection.
  const g = (d: number): number => {
    const s = noseSection(d, scale);
    return 1 - (x / s.halfWidth) ** 2 - ((y - s.centerY) / s.halfHeight) ** 2;
  };
  let lo: number = PANE_D.min;
  let hi: number = PANE_D.max;
  let d: number;
  if (g(lo) <= 0) d = lo;
  else if (g(hi) >= 0) d = hi;
  else {
    for (let i = 0; i < 40; i += 1) {
      const mid = (lo + hi) / 2;
      if (g(mid) > 0) lo = mid;
      else hi = mid;
    }
    d = (lo + hi) / 2;
  }
  const s = noseSection(d, scale);
  const yy = s.centerY + s.halfHeight * Math.sqrt(Math.max(0, 1 - (x / s.halfWidth) ** 2));
  return [x, Math.min(y, yy), noseZ(d)];
}

/** Point de la surface du nez à la position `d` du profil et à la hauteur `y`, côté `side`. */
function sidePoint(d: number, y: number, side: -1 | 1, scale: number): [number, number, number] {
  const s = noseSection(d, scale);
  const c = Math.min(1, Math.max(-1, (y - s.centerY) / s.halfHeight));
  return [side * s.halfWidth * Math.sqrt(1 - c * c), s.centerY + s.halfHeight * c, noseZ(d)];
}

/** Vitre posée sur la surface du nez (grille `cols` × `rows`). */
export function windshieldPane(pane: WindshieldPane, scale: number, cols = 10, rows = 6): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let j = 0; j <= rows; j += 1) {
    const y = pane.y1 - ((pane.y1 - pane.y0) * j) / rows;
    for (let i = 0; i <= cols; i += 1) {
      const t = i / cols;
      const point =
        pane.kind === "front"
          ? frontPoint(pane.x0 + (pane.x1 - pane.x0) * t, y, scale)
          : sidePoint(pane.d0 + (pane.d1 - pane.d0) * t, y, pane.side, scale);
      positions.push(...point);
    }
  }
  const indices: number[] = [];
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const a = j * (cols + 1) + i;
      const b = a + cols + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** Tronçon de cylindre d'axe z, éventuellement ouvert (theta : 0 = dessous, 3π/2 = côté gauche). */
export function tube(radius: number, z0: number, z1: number, thetaStart = 0, thetaLength = TAU, radial = 56): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius, radius, z1 - z0, radial, 1, true, thetaStart, thetaLength);
  g.rotateX(Math.PI / 2);
  g.translate(0, CY, (z0 + z1) / 2);
  return g;
}

/** Plage d'angles d'une bande horizontale [y1, y2] (relatifs à l'axe) sur un côté. */
function bandTheta(radius: number, y1: number, y2: number, side: -1 | 1): [number, number] {
  const a1 = Math.asin(y1 / radius);
  const a2 = Math.asin(y2 / radius);
  return side < 0 ? [1.5 * Math.PI - a2, a2 - a1] : [0.5 * Math.PI + a1, a2 - a1];
}

/** Angles exclus par l'ouverture de la porte (côté gauche, du plancher au linteau). */
export function doorGap(radius: number): { start: number; length: number } {
  const below = Math.asin((CY - CABIN.floorY) / radius);
  const above = Math.asin(Math.min(0.99, (CABIN.floorY + CABIN.doorHeight - CY) / radius));
  return { start: 1.5 * Math.PI + below, length: TAU - (below + above) };
}

/**
 * Nez : anneaux elliptiques (`noseSection`) de la jonction à la pointe, pas resserrés vers la
 * pointe. Faces orientées vers l'extérieur ; normales moyennées sur la couture du dessus.
 */
export function noseShell(scale: number, steps = 56, segments = 64): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const d = 1 - Math.pow(1 - i / steps, 1.7);
    const s = noseSection(d, scale);
    for (let j = 0; j <= segments; j += 1) {
      const phi = (j / segments) * TAU; // 0 = dessus, π/2 = côté droit (x > 0)
      positions.push(s.halfWidth * Math.sin(phi), s.centerY + s.halfHeight * Math.cos(phi), noseZ(d));
    }
  }
  const indices: number[] = [];
  for (let i = 0; i < steps; i += 1) {
    for (let j = 0; j < segments; j += 1) {
      const a = i * (segments + 1) + j;
      const b = a + segments + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const normals = g.getAttribute("normal");
  for (let i = 0; i <= steps; i += 1) {
    const first = i * (segments + 1);
    const last = first + segments;
    const n = new THREE.Vector3(
      normals.getX(first) + normals.getX(last),
      normals.getY(first) + normals.getY(last),
      normals.getZ(first) + normals.getZ(last),
    ).normalize();
    normals.setXYZ(first, n.x, n.y, n.z);
    normals.setXYZ(last, n.x, n.y, n.z);
  }
  return g;
}

/** Cône de queue par révolution, relevé vers l'arrière. */
export function tailCone(scale: number, steps = 40, segments = 56): THREE.BufferGeometry {
  const length = FUSELAGE.tailLength;
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    // Pas resserrés vers la pointe, où le profil change le plus vite.
    const d = 1 - Math.pow(1 - i / steps, 1.7);
    points.push(new THREE.Vector2(Math.max(1e-4, R * scale * tailRadiusFactor(d)), d * length));
  }
  const g = new THREE.LatheGeometry(points, segments, Math.PI, TAU);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const hgt = pos.getY(i);
    const zc = pos.getZ(i);
    // (x, h, zc) → (−x, CY + zc + relèvement, fin + h) : rotation propre (miroir compensé).
    pos.setXYZ(i, -x, CY + zc + tailRise(hgt / length), FUSELAGE.bodyEndZ + hgt);
  }
  g.computeVertexNormals();
  return g;
}

interface PlanformOptions {
  points: Array<[number, number]>;
  side: -1 | 1;
  thickness: number;
  baseY: number;
  dihedralDeg: number;
  taper: number;
  spanStart: number;
  spanEnd: number;
}

/** Surface portante horizontale extrudée à partir d'un plan de forme (x = envergure, z = corde). */
function planform(o: PlanformOptions): THREE.BufferGeometry {
  const shape = new THREE.Shape(o.points.map(([x, z]) => new THREE.Vector2(x * o.side, z)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: o.thickness,
    bevelEnabled: true,
    bevelThickness: o.thickness * 0.2,
    bevelSize: Math.min(0.08, o.thickness * 0.25),
    bevelSegments: 1,
    steps: 1,
  });
  const pos = g.getAttribute("position");
  const tanD = Math.tan((o.dihedralDeg * Math.PI) / 180);
  for (let i = 0; i < pos.count; i += 1) {
    const sx = pos.getX(i);
    const sy = pos.getY(i);
    const sz = pos.getZ(i);
    const span = Math.min(1, Math.max(0, (Math.abs(sx) - o.spanStart) / (o.spanEnd - o.spanStart)));
    const thick = 1 - o.taper * span;
    const y = o.baseY - (sz - o.thickness / 2) * thick + Math.max(0, Math.abs(sx) - o.spanStart) * tanD;
    // (sx, sy, sz) → (sx, −sz, sy) : rotation propre (l'épaisseur devient verticale).
    pos.setXYZ(i, sx, y, sy);
  }
  g.computeVertexNormals();
  return g;
}

/** Ailettes de bout d'aile (petites surfaces verticales). */
function winglet(side: -1 | 1, tipX: number, tipY: number): THREE.BufferGeometry {
  const shape = new THREE.Shape([
    new THREE.Vector2(4.3, 0),
    new THREE.Vector2(5.4, 1.5),
    new THREE.Vector2(6.0, 1.5),
    new THREE.Vector2(5.9, 0),
  ]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false });
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i += 1) {
    const sx = pos.getX(i);
    const sy = pos.getY(i);
    const sz = pos.getZ(i);
    // (sx, sy, sz) → (−sz, sy, sx) puis cant vers l'extérieur.
    const x = tipX + side * (sy * 0.18) - (sz - 0.04) * side;
    pos.setXYZ(i, x, tipY + sy, sx);
  }
  g.computeVertexNormals();
  return g;
}

function verticalFin(): THREE.BufferGeometry {
  const shape = new THREE.Shape([
    new THREE.Vector2(14.6, 0),
    new THREE.Vector2(19.7, 6.3),
    new THREE.Vector2(21.5, 6.3),
    new THREE.Vector2(21.9, 0),
  ]);
  const depth = 0.34;
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 });
  const pos = g.getAttribute("position");
  const baseY = CY + 1.25;
  for (let i = 0; i < pos.count; i += 1) {
    const sx = pos.getX(i);
    const sy = pos.getY(i);
    const sz = pos.getZ(i);
    const thick = 1 - 0.55 * Math.min(1, Math.max(0, sy / 6.3));
    // (sx, sy, sz) → (−(sz − e/2), sy, sx) : rotation propre.
    pos.setXYZ(i, -(sz - depth / 2) * thick, baseY + sy, sx);
  }
  g.computeVertexNormals();
  return g;
}

function engine(m: Materials): { group: THREE.Group; fan: THREE.Group } {
  const group = new THREE.Group();
  const length = 3.6;
  const nacelle = new THREE.CylinderGeometry(0.95, 0.8, length, 44, 1, true);
  nacelle.rotateX(-Math.PI / 2); // rayon 0,95 à l'avant (−z)
  group.add(new THREE.Mesh(nacelle, m.nacelle));
  const lip = new THREE.TorusGeometry(0.9, 0.09, 12, 44);
  lip.translate(0, 0, -length / 2);
  group.add(new THREE.Mesh(lip, m.metal));
  const duct = new THREE.CylinderGeometry(0.86, 0.86, 0.9, 40, 1, true);
  duct.rotateX(Math.PI / 2);
  duct.translate(0, 0, -length / 2 + 0.45);
  group.add(new THREE.Mesh(duct, m.darkMetal));
  const fan = new THREE.Group();
  fan.position.set(0, 0, -length / 2 + 0.7);
  const disc = new THREE.CircleGeometry(0.85, 40);
  disc.rotateY(Math.PI);
  fan.add(new THREE.Mesh(disc, m.darkMetal));
  const bladeGeo = new THREE.BoxGeometry(0.11, 0.8, 0.03);
  bladeGeo.translate(0, 0.42, -0.02);
  const blades = new THREE.InstancedMesh(bladeGeo, m.metal, 18);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 18; i += 1) {
    dummy.rotation.set(0, 0.35, (i / 18) * TAU, "ZYX");
    dummy.updateMatrix();
    blades.setMatrixAt(i, dummy.matrix);
  }
  fan.add(blades);
  const spinner = new THREE.ConeGeometry(0.26, 0.55, 24);
  spinner.rotateX(-Math.PI / 2);
  spinner.translate(0, 0, -0.3);
  fan.add(new THREE.Mesh(spinner, m.metal));
  group.add(fan);
  const core = new THREE.CylinderGeometry(0.5, 0.6, 0.7, 32, 1, true);
  core.rotateX(Math.PI / 2);
  core.translate(0, 0, length / 2 + 0.3);
  group.add(new THREE.Mesh(core, m.metal));
  const plug = new THREE.ConeGeometry(0.42, 1.1, 24);
  plug.rotateX(Math.PI / 2);
  plug.translate(0, 0, length / 2 + 0.95);
  group.add(new THREE.Mesh(plug, m.darkMetal));
  return { group, fan };
}

function gearLeg(m: Materials, x: number, z: number, topY: number, wheelR: number, spread: number): THREE.Group {
  const g = new THREE.Group();
  const strut = new THREE.CylinderGeometry(0.1, 0.12, topY - wheelR, 12);
  strut.translate(x, wheelR + (topY - wheelR) / 2, z);
  g.add(new THREE.Mesh(strut, m.metal));
  const wheel = new THREE.CylinderGeometry(wheelR, wheelR, 0.34, 24);
  wheel.rotateZ(Math.PI / 2);
  for (const dx of [-spread, spread]) {
    const w = wheel.clone();
    w.translate(x + dx, wheelR, z);
    g.add(new THREE.Mesh(w, m.rubber));
  }
  return g;
}

/** Plaque de nom peinte sur le fuselage (petite texture générée, pas de fichier). */
function nameplate(side: -1 | 1): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#1d5fc4";
    ctx.font = "italic 700 72px system-ui, 'Segoe UI', sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText("AeroPulse", 12, 50);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.05), material);
  const beta = Math.asin(0.95 / R);
  const r = R + 0.07;
  const p = new THREE.Vector3(side * r * Math.cos(beta), CY + r * Math.sin(beta), -4.5);
  mesh.position.copy(p);
  mesh.lookAt(p.clone().add(new THREE.Vector3(side * Math.cos(beta), Math.sin(beta), 0)));
  return mesh;
}

/** Positions z des hublots (alignées sur les rangées). */
export function windowRows(): number[] {
  const zs: number[] = [];
  for (let i = 0; i < CABIN.businessRows; i += 1) zs.push(CABIN.businessFirstZ + i * CABIN.businessPitch);
  for (let i = 0; i < CABIN.economyRows; i += 1) zs.push(CABIN.economyFirstZ + i * CABIN.economyPitch);
  return zs.filter((z) => Math.abs(z - CABIN.doorZ) > CABIN.doorHalfWidth + 0.3);
}

export function windowShape(width: number, height: number): THREE.ShapeGeometry {
  const w = width / 2;
  const hh = height / 2;
  const r = Math.min(w, hh) * 0.9;
  const s = new THREE.Shape();
  s.moveTo(-w + r, -hh);
  s.lineTo(w - r, -hh);
  s.quadraticCurveTo(w, -hh, w, -hh + r);
  s.lineTo(w, hh - r);
  s.quadraticCurveTo(w, hh, w - r, hh);
  s.lineTo(-w + r, hh);
  s.quadraticCurveTo(-w, hh, -w, hh - r);
  s.lineTo(-w, -hh + r);
  s.quadraticCurveTo(-w, -hh, -w + r, -hh);
  return new THREE.ShapeGeometry(s, 4);
}

/** Hublots en InstancedMesh, vus de l'extérieur (`inward = false`) ou de la cabine. */
export function windows(material: THREE.Material, radius: number, inward: boolean): THREE.InstancedMesh {
  const zs = windowRows();
  const mesh = new THREE.InstancedMesh(windowShape(0.27, 0.38), material, zs.length * 2);
  const dummy = new THREE.Object3D();
  const yRel = 0.3;
  const beta = Math.asin(yRel / radius);
  let i = 0;
  for (const side of [-1, 1] as const) {
    for (const z of zs) {
      const n = new THREE.Vector3(side * Math.cos(beta), Math.sin(beta), 0);
      dummy.position.set(side * radius * Math.cos(beta), CY + radius * Math.sin(beta), z);
      dummy.lookAt(dummy.position.clone().add(inward ? n.negate() : n));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      i += 1;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

export interface Exterior {
  group: THREE.Group;
  fans: THREE.Group[];
}

export function buildExterior(m: Materials): Exterior {
  const group = new THREE.Group();
  group.name = "exterior";
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    return mesh;
  };

  // Fuselage : trois tronçons, celui de la porte arrière gauche est ouvert.
  const doorFront = CABIN.doorZ - CABIN.doorHalfWidth;
  const doorRear = CABIN.doorZ + CABIN.doorHalfWidth;
  const gapOut = doorGap(R);
  add(tube(R, FUSELAGE.bodyStartZ, doorFront), m.skin);
  add(tube(R, doorFront, doorRear, gapOut.start, gapOut.length), m.skin);
  add(tube(R, doorRear, FUSELAGE.bodyEndZ), m.skin);
  add(noseShell(1), m.skin);
  add(tailCone(1), m.skin);
  // Pare-brise : quatre vitres sombres à l'avant du nez (montants = peau).
  for (const pane of WINDSHIELD_PANES) add(windshieldPane(pane, 1.006), m.windshieldOut);

  // Livrée : liserés bleu et cyan sous les hublots, sur les deux flancs.
  for (const side of [-1, 1] as const) {
    const rr = R + 0.006;
    const [t1, l1] = bandTheta(rr, -0.34, -0.1, side);
    const [t2, l2] = bandTheta(rr, -0.46, -0.39, side);
    const spans: Array<[number, number]> =
      side < 0 ? [[FUSELAGE.bodyStartZ, doorFront - 0.1], [doorRear + 0.1, FUSELAGE.bodyEndZ]] : [[FUSELAGE.bodyStartZ, FUSELAGE.bodyEndZ]];
    for (const [z0, z1] of spans) {
      add(tube(rr, z0, z1, t1, l1, 8), m.brand);
      add(tube(rr, z0, z1, t2, l2, 4), m.brandLight);
    }
    group.add(nameplate(side));
  }
  group.add(windows(m.glassOut, R + 0.012, false));

  // Ailes basses en flèche, dièdre de 5,5°, avec ailettes.
  const wingPoints: Array<[number, number]> = [[0.6, -3.6], [17, 4.2], [17, 5.8], [6.5, 4.4], [0.6, 3.9]];
  const wingBaseY = CY - 1.25;
  for (const side of [-1, 1] as const) {
    add(planform({ points: wingPoints, side, thickness: 0.36, baseY: wingBaseY, dihedralDeg: 5.5, taper: 0.65, spanStart: 0.6, spanEnd: 17 }), m.wing);
    const tipY = wingBaseY + (17 - 0.6) * Math.tan((5.5 * Math.PI) / 180);
    add(winglet(side, side * 17, tipY), m.brand);
    // Empennage horizontal.
    add(planform({ points: [[0.3, 17.0], [6.4, 20.3], [6.4, 21.3], [0.3, 20.7]], side, thickness: 0.22, baseY: CY + 0.6, dihedralDeg: 6, taper: 0.5, spanStart: 0.3, spanEnd: 6.4 }), m.wing);
  }
  add(verticalFin(), m.brand);

  // Moteurs sous les ailes, avec mâts.
  const fans: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const { group: eng, fan } = engine(m);
    eng.position.set(side * 6.2, 1.45, -2.2);
    group.add(eng);
    fans.push(fan);
    const pylon = new THREE.BoxGeometry(0.28, 0.6, 3.1);
    pylon.translate(side * 6.2, 2.45, -1.3);
    add(pylon, m.wing);
  }

  // Trains d'atterrissage.
  group.add(gearLeg(m, -2.6, 2.0, 2.3, 0.55, 0.3));
  group.add(gearLeg(m, 2.6, 2.0, 2.3, 0.55, 0.3));
  group.add(gearLeg(m, 0, -14.3, 1.7, 0.4, 0.2));

  // Porte ouverte, plaquée contre le fuselage en avant de l'ouverture.
  const door = new THREE.BoxGeometry(0.1, CABIN.doorHeight, CABIN.doorHalfWidth * 2);
  door.translate(-R - 0.12, CABIN.floorY + CABIN.doorHeight / 2, doorFront - CABIN.doorHalfWidth - 0.15);
  add(door, m.skin);

  // Encadrement de la porte (masque l'épaisseur de paroi).
  const top = CABIN.floorY + CABIN.doorHeight;
  const frameY = (y: number): number => -Math.sqrt(Math.max(0, R * R - (y - CY) ** 2));
  const innerY = (y: number): number => -Math.sqrt(Math.max(0, INNER_RADIUS * INNER_RADIUS - (y - CY) ** 2));
  // Montants : secteurs d'anneau entre la peau et le revêtement, sur la hauteur de la porte.
  const aTop = Math.asin(Math.min(0.99, (top - CY) / R));
  const aBottom = Math.asin((CY - CABIN.floorY) / R);
  for (const z of [doorFront, doorRear]) {
    const jamb = new THREE.RingGeometry(INNER_RADIUS - 0.01, R + 0.01, 14, 1, Math.PI - aTop, aTop + aBottom);
    jamb.translate(0, CY, z);
    add(jamb, m.metal);
  }
  for (const y of [CABIN.floorY, top]) {
    const x0 = frameY(y);
    const x1 = innerY(y);
    const sill = new THREE.BoxGeometry(Math.abs(x1 - x0) + 0.05, 0.05, CABIN.doorHalfWidth * 2 + 0.06);
    sill.translate((x0 + x1) / 2, y, CABIN.doorZ);
    add(sill, m.metal);
  }
  return { group, fans };
}
