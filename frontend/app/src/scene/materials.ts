// Matériaux unis (aucune texture téléchargée). Extérieur en PBR léger, intérieur en Lambert
// (moins coûteux). `DoubleSide` sur les coques : l'éclairage reste correct vu de l'intérieur.

import * as THREE from "three";

const std = (color: number, roughness = 0.55, metalness = 0.1, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial =>
  new THREE.MeshLambertMaterial({ color, ...extra });

export function createMaterials() {
  return {
    skin: std(0xf3f5f8, 0.42, 0.12, { side: THREE.DoubleSide }),
    brand: std(0x1d5fc4, 0.4, 0.15, { side: THREE.DoubleSide }),
    brandLight: std(0x22b8cf, 0.4, 0.1, { side: THREE.DoubleSide }),
    wing: std(0xcdd4de, 0.5, 0.2, { side: THREE.DoubleSide }),
    nacelle: std(0xe4e8ee, 0.38, 0.25, { side: THREE.DoubleSide }),
    metal: std(0x9aa3ae, 0.35, 0.6, { side: THREE.DoubleSide }),
    darkMetal: std(0x2b3038, 0.6, 0.4, { side: THREE.DoubleSide }),
    rubber: std(0x1c1e22, 0.9, 0.0),
    glassOut: std(0x2c3f56, 0.2, 0.35, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    windshieldOut: std(0x1a2532, 0.12, 0.7, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    // Intérieur
    lining: lam(0xe8e3d9, { side: THREE.DoubleSide, emissive: 0x2a2722 }),
    cockpitLining: lam(0x545a63, { side: THREE.DoubleSide, emissive: 0x15171b }),
    floor: lam(0x3e4552),
    carpet: lam(0x2f4f86),
    ceiling: lam(0xf4f2ee, { emissive: 0x3a3833 }),
    lightStrip: new THREE.MeshBasicMaterial({ color: 0xfff1d0 }),
    bins: lam(0xefece6, { emissive: 0x1d1c1a }),
    binSeam: lam(0x9b9890),
    galley: lam(0xb9c0c9, { emissive: 0x16181b }),
    bulkhead: lam(0xddd7cc, { side: THREE.DoubleSide, emissive: 0x24221e }),
    seat: lam(0xffffff, { vertexColors: true }),
    seatScreen: new THREE.MeshBasicMaterial({ color: 0x4d8fe6 }),
    windowIn: new THREE.MeshBasicMaterial({ color: 0xcfe5ff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    windshieldIn: new THREE.MeshBasicMaterial({ color: 0xb9dcff, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    panel: lam(0x262a31),
    pedestal: lam(0x30353d),
    screenA: new THREE.MeshBasicMaterial({ color: 0x1f6fd1 }),
    screenB: new THREE.MeshBasicMaterial({ color: 0x1b8f5a }),
    led: new THREE.MeshBasicMaterial({ color: 0xffd479 }),
    uniform: lam(0x1d2c4d),
    scarf: lam(0x22b8cf),
    mannequin: lam(0xd6d0c6),
    // Environnement
    tarmac: lam(0x5a5f66),
    lineYellow: lam(0xe2b52c, { emissive: 0x2a2005 }),
    lineWhite: lam(0xe9ecef, { emissive: 0x202224 }),
    terminal: lam(0xbcc5cf),
    terminalGlass: std(0x355a80, 0.15, 0.5),
    tower: lam(0xd5dae0),
    vehicle: lam(0xf2b632),
    vehicleBlue: lam(0x2b5fa8),
    stairs: lam(0xdfe3e8),
    cone: lam(0xff6a2b),
    shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }),
  };
}

export type Materials = ReturnType<typeof createMaterials>;

/** Ajoute un attribut de couleur uniforme (pour fusionner des pièces de couleurs différentes). */
export function paint(geometry: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const count = geometry.getAttribute("position").count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    data[i * 3] = c.r;
    data[i * 3 + 1] = c.g;
    data[i * 3 + 2] = c.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(data, 3));
  return geometry;
}
