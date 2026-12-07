// Intérieur : revêtement de cabine, plancher et allée, sièges (InstancedMesh), coffres à bagages,
// offices, cloisons, membre d'équipage stylisé et poste de pilotage avec un écran central qui
// affiche la dernière prédiction.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HORIZON_LABEL } from "../config";
import {
  CABIN,
  COCKPIT,
  FUSELAGE,
  INNER_RADIUS,
  cabinHalfWidthAt,
  noseSection,
} from "./dimensions";
import { WINDSHIELD_PANES, doorGap, noseShell, tube, windows, windshieldPane } from "./exterior";
import type { Materials } from "./materials";
import { paint } from "./materials";

const { centerY: CY } = FUSELAGE;
const FLOOR = CABIN.floorY;

export interface CockpitDisplay {
  /** Ex. « B6 119 → BOS ». */
  flight: string;
  /** Heure locale programmée, « 05:15 ». */
  time: string;
  /** Risque estimé par le modèle à T-1h (0 à 1). */
  risk: number;
  band: "low" | "medium" | "high";
}

function seatGeometry(width: number, depth: number, fabric: number, accent: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, hh: number, d: number, x: number, y: number, z: number, color: number): void => {
    const g = new THREE.BoxGeometry(w, hh, d);
    g.translate(x, y, z);
    parts.push(paint(g, color));
  };
  const back = depth / 2 - 0.02;
  box(width * 0.92, 0.13, depth, 0, 0.44, 0, fabric); // assise
  box(width * 0.92, 0.72, 0.11, 0, 0.84, back, fabric); // dossier (vers l'arrière, +z)
  box(width * 0.78, 0.17, 0.12, 0, 1.12, back, accent); // appui-tête
  box(0.05, 0.06, depth * 0.85, -width / 2 + 0.025, 0.62, 0.02, 0x8f949c); // accoudoirs
  box(0.05, 0.06, depth * 0.85, width / 2 - 0.025, 0.62, 0.02, 0x8f949c);
  box(width * 0.6, 0.36, 0.08, 0, 0.19, 0, 0x50555d); // piètement
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

interface SeatBlock {
  rows: number;
  firstZ: number;
  pitch: number;
  xs: number[];
  width: number;
  depth: number;
  fabric: number;
}

function seats(m: Materials, block: SeatBlock): THREE.Group {
  const group = new THREE.Group();
  const count = block.rows * block.xs.length;
  const mesh = new THREE.InstancedMesh(seatGeometry(block.width, block.depth, block.fabric, 0xdfe3e8), m.seat, count);
  const screens = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.22, 0.14), m.seatScreen, count);
  const dummy = new THREE.Object3D();
  let i = 0;
  for (let r = 0; r < block.rows; r += 1) {
    const z = block.firstZ + r * block.pitch;
    for (const x of block.xs) {
      dummy.position.set(x, FLOOR, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, FLOOR + 0.92, z + block.depth / 2 - 0.02 + 0.058);
      dummy.updateMatrix();
      screens.setMatrixAt(i, dummy.matrix);
      i += 1;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  screens.instanceMatrix.needsUpdate = true;
  group.add(mesh, screens);
  return group;
}

/** Demi-largeur du plancher à l'abscisse z (cabine puis nez). */
function floorHalfWidth(z: number): number {
  if (z >= FUSELAGE.bodyStartZ) return cabinHalfWidthAt(FLOOR);
  const d = (FUSELAGE.bodyStartZ - z) / FUSELAGE.noseLength;
  const s = noseSection(d, INNER_RADIUS / FUSELAGE.radius);
  const k = (FLOOR - s.centerY) / s.halfHeight;
  return Math.abs(k) < 1 ? s.halfWidth * Math.sqrt(1 - k * k) - 0.02 : 0;
}

function floorGeometry(zFront: number, zRear: number): THREE.BufferGeometry {
  const steps = 40;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const z = zRear + ((zFront - zRear) * i) / steps;
    pts.push(new THREE.Vector2(floorHalfWidth(z), -z));
  }
  for (let i = steps; i >= 0; i -= 1) {
    const z = zRear + ((zFront - zRear) * i) / steps;
    pts.push(new THREE.Vector2(-floorHalfWidth(z), -z));
  }
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts));
  g.rotateX(-Math.PI / 2); // (x, s) → (x, 0, −s) avec s = −z
  g.translate(0, FLOOR, 0);
  return g;
}

/** Cloison transversale (forme du fuselage entre plancher et plafond), avec ou sans passage. */
function bulkhead(z: number, doorway: number | null): THREE.BufferGeometry {
  const yFloor = FLOOR - CY;
  const yCeil = CABIN.ceilingY - CY;
  const steps = 16;
  const side = (y: number): number => cabinHalfWidthAt(y + CY) - 0.01;
  const pts: THREE.Vector2[] = [];
  const startX = doorway ?? 0;
  pts.push(new THREE.Vector2(startX, yFloor));
  for (let i = 0; i <= steps; i += 1) {
    const y = yFloor + ((yCeil - yFloor) * i) / steps;
    pts.push(new THREE.Vector2(side(y), y));
  }
  for (let i = steps; i >= 0; i -= 1) {
    const y = yFloor + ((yCeil - yFloor) * i) / steps;
    pts.push(new THREE.Vector2(-side(y), y));
  }
  if (doorway !== null) {
    const top = yFloor + 2.0;
    pts.push(new THREE.Vector2(-doorway, yFloor), new THREE.Vector2(-doorway, top), new THREE.Vector2(doorway, top));
  }
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts));
  g.translate(0, CY, z);
  return g;
}

function crewMember(m: Materials): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.85, 6, 14), m.uniform);
  body.position.y = 0.72;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), m.mannequin);
  head.position.y = 1.47;
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 8, 20), m.scarf);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.3;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.08, 16), m.uniform);
  cap.position.y = 1.6;
  g.add(body, head, scarf, cap);
  return g;
}

const BAND_COLOR = { low: "#3ecf6e", medium: "#fab219", high: "#ff8a80" } as const;
const BAND_WORD = { low: "LOW RISK", medium: "MEDIUM RISK", high: "HIGH RISK" } as const;

function drawDisplay(ctx: CanvasRenderingContext2D, info: CockpitDisplay | null): void {
  const { width: w, height: hgt } = ctx.canvas;
  ctx.fillStyle = "#06101c";
  ctx.fillRect(0, 0, w, hgt);
  ctx.strokeStyle = "#1d3b5e";
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, hgt - 6);
  ctx.fillStyle = "#5cc8ff";
  ctx.font = "600 26px system-ui, 'Segoe UI', sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText(`AEROPULSE · RISK AT ${HORIZON_LABEL}`, 24, 20);
  if (!info) {
    ctx.fillStyle = "#c6d2e1";
    ctx.font = "700 50px system-ui, 'Segoe UI', sans-serif";
    ctx.fillText("NO FLIGHT", 24, 110);
    ctx.font = "400 26px system-ui, 'Segoe UI', sans-serif";
    ctx.fillStyle = "#8ea0b6";
    ctx.fillText("Pick a departure", 24, 182);
    return;
  }
  const color = BAND_COLOR[info.band];
  ctx.fillStyle = "#c6d2e1";
  ctx.font = "600 30px system-ui, 'Segoe UI', sans-serif";
  ctx.fillText(`${info.time}  ${info.flight}`, 24, 62);
  ctx.fillStyle = "#eef3fa";
  ctx.font = "700 88px system-ui, 'Segoe UI', sans-serif";
  ctx.fillText(`${Math.round(info.risk * 100)}%`, 24, 102);
  const barY = 214;
  const span = w - 48;
  ctx.fillStyle = "#1a2a40";
  ctx.fillRect(24, barY, span, 22);
  ctx.fillStyle = color;
  ctx.fillRect(24, barY, span * Math.min(1, Math.max(0, info.risk)), 22);
  ctx.fillStyle = "#eef3fa";
  for (const mark of [0.2, 0.4]) ctx.fillRect(24 + span * mark - 2, barY - 6, 4, 34);
  ctx.font = "700 32px system-ui, 'Segoe UI', sans-serif";
  ctx.fillStyle = color;
  ctx.fillText(BAND_WORD[info.band], 24, 260);
  ctx.font = "400 20px system-ui, 'Segoe UI', sans-serif";
  ctx.fillStyle = "#8ea0b6";
  ctx.fillText("chance of leaving 15+ min late", 24, 302);
}

export interface Interior {
  group: THREE.Group;
  setDisplay(info: CockpitDisplay | null): void;
}

export function buildInterior(m: Materials): Interior {
  const group = new THREE.Group();
  group.name = "interior";
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    return mesh;
  };
  const doorFront = CABIN.doorZ - CABIN.doorHalfWidth;
  const doorRear = CABIN.doorZ + CABIN.doorHalfWidth;

  // Revêtement : crème en cabine, gris dans le poste de pilotage.
  const gap = doorGap(INNER_RADIUS);
  add(tube(INNER_RADIUS, FUSELAGE.bodyStartZ, CABIN.cockpitBulkheadZ), m.cockpitLining);
  add(tube(INNER_RADIUS, CABIN.cockpitBulkheadZ, doorFront), m.lining);
  add(tube(INNER_RADIUS, doorFront, doorRear, gap.start, gap.length), m.lining);
  add(tube(INNER_RADIUS, doorRear, FUSELAGE.bodyEndZ), m.lining);
  add(noseShell(INNER_RADIUS / FUSELAGE.radius), m.cockpitLining);
  for (const pane of WINDSHIELD_PANES) {
    add(windshieldPane(pane, (INNER_RADIUS / FUSELAGE.radius) * 0.99), m.windshieldIn);
  }
  group.add(windows(m.windowIn, INNER_RADIUS - 0.006, true));

  // Plancher, moquette d'allée, plafond et bandeaux lumineux.
  add(floorGeometry(COCKPIT.panelZ - 0.6, CABIN.rearBulkheadZ), m.floor);
  const cabinLength = CABIN.rearBulkheadZ - CABIN.cockpitBulkheadZ;
  const cabinMid = (CABIN.rearBulkheadZ + CABIN.cockpitBulkheadZ) / 2;
  const carpet = new THREE.BoxGeometry(CABIN.aisleHalfWidth * 2, 0.006, cabinLength - 0.4);
  carpet.translate(0, FLOOR + 0.004, cabinMid);
  add(carpet, m.carpet);
  const ceiling = new THREE.BoxGeometry(1.82, 0.04, cabinLength);
  ceiling.translate(0, CABIN.ceilingY, cabinMid);
  add(ceiling, m.ceiling);
  for (const x of [-0.78, 0.78]) {
    const strip = new THREE.BoxGeometry(0.07, 0.02, cabinLength - 1);
    strip.translate(x, CABIN.ceilingY - 0.025, cabinMid);
    add(strip, m.lightStrip);
  }

  // Coffres à bagages et leurs joints.
  const binZ0 = CABIN.businessFirstZ - 0.5;
  const binZ1 = CABIN.economyFirstZ + (CABIN.economyRows - 1) * CABIN.economyPitch + 0.3;
  const seamCount = Math.floor((binZ1 - binZ0) / 1.6);
  const seams = new THREE.InstancedMesh(new THREE.BoxGeometry(0.01, 0.4, 0.02), m.binSeam, seamCount * 2);
  const dummy = new THREE.Object3D();
  let s = 0;
  for (const side of [-1, 1]) {
    const bin = new THREE.BoxGeometry(0.62, 0.42, binZ1 - binZ0);
    bin.translate(side * 1.2, 4.35, (binZ0 + binZ1) / 2);
    add(bin, m.bins);
    for (let k = 1; k <= seamCount; k += 1) {
      dummy.position.set(side * 0.885, 4.35, binZ0 + k * 1.6);
      dummy.updateMatrix();
      seams.setMatrixAt(s, dummy.matrix);
      s += 1;
    }
  }
  seams.count = s;
  seams.instanceMatrix.needsUpdate = true;
  group.add(seams);

  // Sièges : affaires (2-2) puis économique (3-3).
  group.add(
    seats(m, {
      rows: CABIN.businessRows,
      firstZ: CABIN.businessFirstZ,
      pitch: CABIN.businessPitch,
      xs: [-1.32, -0.68, 0.68, 1.32],
      width: 0.62,
      depth: 0.62,
      fabric: 0x7a2e3b,
    }),
    seats(m, {
      rows: CABIN.economyRows,
      firstZ: CABIN.economyFirstZ,
      pitch: CABIN.economyPitch,
      xs: [-1.45, -0.99, -0.53, 0.53, 0.99, 1.45],
      width: 0.46,
      depth: 0.48,
      fabric: 0x2c4f8f,
    }),
  );

  // Offices avant et arrière (comptoirs et placards hauts).
  const galley = (z0: number, z1: number): void => {
    for (const side of [-1, 1]) {
      const low = new THREE.BoxGeometry(1.0, 1.0, z1 - z0);
      low.translate(side * 1.12, FLOOR + 0.5, (z0 + z1) / 2);
      add(low, m.galley);
      const high = new THREE.BoxGeometry(0.76, 0.45, z1 - z0);
      high.translate(side * 1.0, CY + 0.97, (z0 + z1) / 2);
      add(high, m.galley);
    }
  };
  galley(CABIN.cockpitBulkheadZ + 0.05, CABIN.cockpitBulkheadZ + 1.3);
  galley(doorRear + 0.2, CABIN.rearBulkheadZ - 0.05);

  // Cloisons : poste de pilotage (avec passage) et fond de cabine.
  add(bulkhead(CABIN.cockpitBulkheadZ, 0.42), m.bulkhead);
  add(bulkhead(CABIN.rearBulkheadZ, null), m.bulkhead);
  const cockpitDoor = new THREE.BoxGeometry(0.05, 2.0, 0.84);
  cockpitDoor.translate(0.45, FLOOR + 1.0, CABIN.cockpitBulkheadZ - 0.47);
  add(cockpitDoor, m.bulkhead);

  // Membre d'équipage stylisé dans l'office avant.
  const crew = crewMember(m);
  crew.position.set(0.42, FLOOR, CABIN.cockpitBulkheadZ + 1.0);
  crew.rotation.y = -0.5;
  group.add(crew);

  // Poste de pilotage.
  const panelY = FLOOR + 0.98;
  const panel = new THREE.BoxGeometry(2.3, 0.6, 0.36);
  panel.translate(0, panelY, COCKPIT.panelZ);
  add(panel, m.panel);
  const glare = new THREE.BoxGeometry(2.3, 0.1, 0.55);
  glare.translate(0, panelY + 0.35, COCKPIT.panelZ + 0.05);
  add(glare, m.panel);
  const faceZ = COCKPIT.panelZ + 0.185;
  for (const [x, mat] of [[-0.93, m.screenA], [-0.52, m.screenB], [0.52, m.screenB], [0.93, m.screenA]] as const) {
    const scr = new THREE.PlaneGeometry(x === -0.93 || x === 0.93 ? 0.34 : 0.38, 0.3);
    scr.translate(x, panelY + 0.03, faceZ);
    add(scr, mat);
  }
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 340;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const displayMat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  const display = new THREE.PlaneGeometry(0.58, 0.385);
  display.translate(0, panelY + 0.03, faceZ + 0.001);
  add(display, displayMat);
  const setDisplay = (info: CockpitDisplay | null): void => {
    if (!ctx) return;
    drawDisplay(ctx, info);
    texture.needsUpdate = true;
  };
  setDisplay(null);

  const pedestal = new THREE.BoxGeometry(0.46, 0.75, 1.1);
  pedestal.translate(0, FLOOR + 0.375, COCKPIT.panelZ + 0.75);
  add(pedestal, m.pedestal);
  for (const x of [-0.07, 0.07]) {
    const lever = new THREE.BoxGeometry(0.05, 0.2, 0.06);
    lever.rotateX(-0.4);
    lever.translate(x, FLOOR + 0.84, COCKPIT.panelZ + 0.7);
    add(lever, m.metal);
  }
  const overhead = new THREE.BoxGeometry(0.9, 0.06, 1.1);
  overhead.rotateX(-0.25);
  overhead.translate(0, CY + 1.45, COCKPIT.panelZ + 0.9);
  add(overhead, m.panel);
  const leds = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.012, 0.035), m.led, 30);
  let l = 0;
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 6; c += 1) {
      const zz = COCKPIT.panelZ + 0.5 + r * 0.18;
      dummy.position.set(-0.32 + c * 0.13, CY + 1.45 - 0.035 - (zz - (COCKPIT.panelZ + 0.9)) * Math.tan(0.25), zz);
      dummy.updateMatrix();
      leds.setMatrixAt(l, dummy.matrix);
      l += 1;
    }
  }
  leds.instanceMatrix.needsUpdate = true;
  group.add(leds);
  const pilotSeat = seatGeometry(0.62, 0.62, 0x3a3f47, 0x2a2e35);
  pilotSeat.scale(1.05, 1.1, 1.0);
  for (const x of [-0.58, 0.58]) {
    const seat = new THREE.Mesh(pilotSeat, m.seat);
    seat.position.set(x, FLOOR, COCKPIT.seatZ);
    group.add(seat);
    const column = new THREE.CylinderGeometry(0.035, 0.045, 0.7, 10);
    column.translate(x, FLOOR + 0.35, COCKPIT.panelZ + 0.55);
    add(column, m.darkMetal);
    const yoke = new THREE.TorusGeometry(0.16, 0.022, 8, 20, Math.PI);
    yoke.rotateZ(Math.PI);
    yoke.translate(x, FLOOR + 0.86, COCKPIT.panelZ + 0.55);
    add(yoke, m.darkMetal);
  }

  // Éclairage intérieur (portée limitée).
  for (const z of [-6, 1, 8]) {
    const light = new THREE.PointLight(0xfff1dc, 5, 11, 1.2);
    light.position.set(0, CABIN.ceilingY - 0.2, z);
    group.add(light);
  }
  const cockpitLight = new THREE.PointLight(0xa9ccff, 3, 6, 1.4);
  cockpitLight.position.set(0, CY + 1.1, COCKPIT.seatZ - 0.4);
  group.add(cockpitLight);

  return { group, setDisplay };
}
