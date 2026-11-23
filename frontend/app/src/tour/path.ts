// Trajet de la caméra : progression (en unités d'arrêt, 0 → dernier arrêt) → pose de la caméra.
// Module pur, sans Three.js ni DOM, pour être testé directement.
//
// Deux lectures du même trajet : `poseAt` (arrêts adoucis, utilisée au repos) et `flightPose`
// (courbe lisse passant par toutes les images clés, utilisée pendant un vol d'une page à l'autre,
// pour ne pas marquer de pause à chaque arrêt intermédiaire).

import { CABIN, COCKPIT, FUSELAGE } from "../scene/dimensions";
import { LAST_STOP } from "./stops";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Pose {
  position: Vec3;
  target: Vec3;
  /** Champ de vision vertical (degrés). */
  fov: number;
}

export interface Keyframe {
  /** Position sur le parcours : entier = arrêt, fraction = point de passage. */
  at: number;
  pose: Pose;
}

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const EYE = CABIN.eyeY;

/**
 * Arrêts (entiers) et points de passage (fractions). Les arrêts sont nommés dans `stops.ts`.
 * La porte est à l'arrière gauche : on monte l'escalier, on entre, on tourne vers l'avant,
 * puis on remonte l'allée jusqu'au cockpit.
 */
export const KEYFRAMES: readonly Keyframe[] = [
  // Les cibles sont décalées pour que le sujet reste visible à droite du panneau HTML (à gauche).
  // 0 — tarmac (Home) : vue de trois quarts avant, côté gauche.
  { at: 0, pose: { position: v(-34, 9, -28), target: v(6.5, 3.4, -6.5), fov: 45 } },
  // passage : on contourne l'aile par l'arrière vers l'escalier.
  { at: 0.55, pose: { position: v(-21, 5.2, 21), target: v(-2, 3.8, 9), fov: 48 } },
  // 1 — porte : en haut de l'escalier, face à la porte ouverte.
  { at: 1, pose: { position: v(-5.0, 4.4, 12.4), target: v(-1.6, 3.95, CABIN.doorZ), fov: 55 } },
  // passage : on franchit la porte et on se tourne vers l'avant.
  { at: 1.5, pose: { position: v(-0.9, EYE, CABIN.doorZ), target: v(0.6, 4.2, 9), fov: 64 } },
  // 2 — cabine arrière : au fond de l'allée, regard vers l'avant.
  { at: 2, pose: { position: v(0, EYE, 10.4), target: v(-1.4, 4.1, 2), fov: 66 } },
  // 3 — cabine centrale (Airports) : au milieu des rangées, regard légèrement vers les hublots.
  { at: 3, pose: { position: v(0, EYE, 2.2), target: v(-0.9, 3.95, -5), fov: 66 } },
  // 4 — office avant (Assistant) : devant la porte du poste de pilotage.
  { at: 4, pose: { position: v(0, EYE, -8.9), target: v(-0.7, 4.2, -13), fov: 64 } },
  // passage : on franchit la porte du poste.
  { at: 4.85, pose: { position: v(0, EYE, CABIN.cockpitBulkheadZ - 0.2), target: v(0.3, 4.0, COCKPIT.panelZ - 0.7), fov: 62 } },
  // 5 — poste de pilotage (Departures) : derrière les sièges, face à la planche de bord ; regard
  // tourné vers la gauche pour que l'écran central et le pare-brise restent à droite du tableau.
  {
    at: 5,
    pose: { position: v(0.15, 4.4, COCKPIT.seatZ + 1.1), target: v(-0.8, 3.8, COCKPIT.panelZ - 0.7), fov: 62 },
  },
];

export function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

export function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return v(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
}

const copyPose = (p: Pose): Pose => ({ position: { ...p.position }, target: { ...p.target }, fov: p.fov });

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  // Extrémités exactes (pas d'erreur d'arrondi sur les arrêts).
  if (t <= 0) return copyPose(a);
  if (t >= 1) return copyPose(b);
  return {
    position: lerpVec(a.position, b.position, t),
    target: lerpVec(a.target, b.target, t),
    fov: lerp(a.fov, b.fov, t),
  };
}

export interface PoseOptions {
  /** Sans animation : la caméra saute à l'arrêt le plus proche (`prefers-reduced-motion`). */
  reducedMotion?: boolean;
}

/** Arrêt le plus proche d'une progression. */
export function nearestZone(progress: number, last: number = LAST_STOP): number {
  return clamp(Math.round(progress), 0, last);
}

/**
 * Pose de la caméra pour une progression donnée. Entre deux arrêts, l'avancement est adouci
 * (départ et arrivée lents) ; les points de passage intermédiaires sont interpolés linéairement.
 */
export function poseAt(
  progress: number,
  options: PoseOptions = {},
  keyframes: readonly Keyframe[] = KEYFRAMES,
): Pose {
  const first = keyframes[0];
  const lastFrame = keyframes[keyframes.length - 1];
  if (!first || !lastFrame) throw new Error("parcours vide");
  const last = lastFrame.at;
  let p = clamp(Number.isFinite(progress) ? progress : 0, first.at, last);
  if (options.reducedMotion) {
    p = nearestZone(p, last);
  } else {
    const zone = Math.min(Math.floor(p), last - 1);
    p = zone + smoothstep(p - zone);
  }
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (a && b && p >= a.at && p <= b.at) {
      const span = b.at - a.at;
      return lerpPose(a.pose, b.pose, span > 0 ? (p - a.at) / span : 0);
    }
  }
  return copyPose(lastFrame.pose);
}

type Channel = (pose: Pose) => number;

const CHANNELS: readonly Channel[] = [
  (p) => p.position.x,
  (p) => p.position.y,
  (p) => p.position.z,
  (p) => p.target.x,
  (p) => p.target.y,
  (p) => p.target.z,
  (p) => p.fov,
];

/** Pente d'une composante à l'image clé `i` (différences finies, non uniformes). */
function slope(keyframes: readonly Keyframe[], i: number, channel: Channel): number {
  const prev = keyframes[Math.max(0, i - 1)];
  const next = keyframes[Math.min(keyframes.length - 1, i + 1)];
  if (!prev || !next || next.at === prev.at) return 0;
  return (channel(next.pose) - channel(prev.pose)) / (next.at - prev.at);
}

/**
 * Pose pendant un vol : interpolation d'Hermite (pentes de Catmull-Rom non uniformes) entre les
 * images clés. Passe exactement par chaque image clé, sans s'y arrêter ; l'accélération et le
 * freinage du vol sont gérés par l'appelant (`easeInOut`).
 */
export function flightPose(progress: number, keyframes: readonly Keyframe[] = KEYFRAMES): Pose {
  const first = keyframes[0];
  const lastFrame = keyframes[keyframes.length - 1];
  if (!first || !lastFrame) throw new Error("parcours vide");
  const p = clamp(Number.isFinite(progress) ? progress : 0, first.at, lastFrame.at);
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (!a || !b || p < a.at || p > b.at) continue;
    const span = b.at - a.at;
    if (span <= 0 || p === a.at) return copyPose(a.pose);
    if (p === b.at) return copyPose(b.pose);
    const t = (p - a.at) / span;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const values = CHANNELS.map(
      (c) => h00 * c(a.pose) + h10 * span * slope(keyframes, i, c) + h01 * c(b.pose) + h11 * span * slope(keyframes, i + 1, c),
    );
    const [px = 0, py = 0, pz = 0, tx = 0, ty = 0, tz = 0, fov = a.pose.fov] = values;
    return { position: v(px, py, pz), target: v(tx, ty, tz), fov };
  }
  return copyPose(lastFrame.pose);
}

/** Accélération puis freinage d'un vol (u ∈ [0, 1]). */
export function easeInOut(u: number): number {
  const x = clamp(u, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Durée d'un vol entre deux progressions (secondes) : plus long pour une plus grande distance. */
export function flightDuration(from: number, to: number): number {
  const distance = Math.abs(to - from);
  return distance === 0 ? 0 : clamp(0.9 + 0.6 * distance, 1.1, 3.8);
}

/** Vrai si un point est à l'intérieur du tronçon cylindrique (cabine). */
export function isInsideCabin(point: Vec3): boolean {
  const dx = point.x;
  const dy = point.y - FUSELAGE.centerY;
  return (
    Math.hypot(dx, dy) < FUSELAGE.radius - FUSELAGE.wall &&
    point.y > CABIN.floorY &&
    point.y < CABIN.ceilingY
  );
}
