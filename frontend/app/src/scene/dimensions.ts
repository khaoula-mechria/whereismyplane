// Dimensions de l'avion procédural (mètres), partagées par la géométrie et par le parcours de la
// caméra : une seule source, pour que le parcours reste dans la cabine. Module pur (sans Three.js).
//
// Repère : sol en y = 0, nez vers -z, queue vers +z, côté gauche (bâbord) en x < 0.
// Proportions inspirées d'un monocouloir (≈ 40 m), stylisées : ce n'est pas un modèle réel.

export const FUSELAGE = {
  radius: 2.0,
  centerY: 3.5,
  /** Début (avant) du tronçon cylindrique ; le nez s'étend vers -z. */
  bodyStartZ: -13,
  /** Fin (arrière) du tronçon cylindrique ; le cône de queue s'étend vers +z. */
  bodyEndZ: 13,
  noseLength: 4.5,
  tailLength: 9,
  /** Épaisseur de paroi entre la peau extérieure et le revêtement intérieur. */
  wall: 0.08,
} as const;

export const CABIN = {
  floorY: FUSELAGE.centerY - 0.8,
  ceilingY: FUSELAGE.centerY + 1.3,
  /** Hauteur des yeux d'un passager debout dans l'allée. */
  eyeY: FUSELAGE.centerY - 0.8 + 1.62,
  aisleHalfWidth: 0.3,
  /** Porte arrière gauche (embarquement). */
  doorZ: 11.2,
  doorHalfWidth: 0.55,
  doorHeight: 1.95,
  /** Cloison entre l'office avant et le poste de pilotage. */
  cockpitBulkheadZ: -11.6,
  rearBulkheadZ: 12.8,
  businessRows: 3,
  businessFirstZ: -8.4,
  businessPitch: 1.0,
  economyRows: 20,
  economyFirstZ: -5.3,
  economyPitch: 0.8,
} as const;

export const COCKPIT = {
  panelZ: -14.9,
  seatZ: -13.2,
} as const;

export const STAIRS = {
  /** Plate-forme haute, devant la porte. */
  topX: -3.6,
  bottomX: -8.6,
  steps: 12,
  halfWidth: 0.8,
} as const;

/** Rayon intérieur (revêtement de cabine). */
export const INNER_RADIUS = FUSELAGE.radius - FUSELAGE.wall;

/** Demi-largeur intérieure de la cabine à la hauteur `y` (0 hors du cylindre). */
export function cabinHalfWidthAt(y: number): number {
  const dy = y - FUSELAGE.centerY;
  const r2 = INNER_RADIUS * INNER_RADIUS - dy * dy;
  return r2 > 0 ? Math.sqrt(r2) : 0;
}

/**
 * Profil du nez, comme un avion de ligne vu de côté : le dessus descend par une courbe raide là
 * où se trouvent les vitres du poste de pilotage, puis le radôme file presque à l'horizontale
 * jusqu'à une pointe basse ; le dessous reste plat, au niveau des moteurs. Les sections sont des
 * ellipses (largeur indépendante de la hauteur) pour garder la place de la planche de bord.
 * `d` va de 0 (jonction avec le fuselage) à 1 (pointe).
 */
export const NOSE_PROFILE = {
  /** Hauteur de la pointe (m). */
  tipY: 2.5,
  /** Hauteur du dessus du radôme au-dessus de la pointe, au pied du pare-brise (m). */
  radomeRise: 1.7,
  /** Pente du dessus du radôme (plus petit = descend plus tôt vers la pointe). */
  radomeExponent: 2.0,
  /** Début et fin de la courbe raide du pare-brise, sur le profil. */
  windshieldFrom: 0.26,
  windshieldTo: 0.66,
  /** Passage de l'ogive (vue de dessus) à une section ronde, vers la pointe. */
  roundFrom: 0.45,
  roundTo: 0.95,
} as const;

export interface NoseSection {
  centerY: number;
  halfHeight: number;
  halfWidth: number;
}

/** Transition lissée (dérivées première et seconde nulles aux bords). */
function smootherstep(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * x * (x * (6 * x - 15) + 10);
}

const clamp01 = (d: number): number => Math.min(Math.max(d, 0), 1);

/** Ligne du dessus du nez (vue de côté). */
export function noseTopY(d: number): number {
  const t = clamp01(d);
  const { tipY, radomeRise, radomeExponent, windshieldFrom, windshieldTo } = NOSE_PROFILE;
  const step = FUSELAGE.centerY + FUSELAGE.radius - tipY - radomeRise;
  const radome = radomeRise * Math.sqrt(Math.max(0, 1 - Math.pow(t, radomeExponent)));
  return tipY + radome + step * (1 - smootherstep((t - windshieldFrom) / (windshieldTo - windshieldFrom)));
}

/** Ligne du dessous du nez : plate, puis remontée arrondie vers la pointe. */
export function noseBottomY(d: number): number {
  const t = clamp01(d);
  const belly = FUSELAGE.centerY - FUSELAGE.radius;
  return NOSE_PROFILE.tipY - (NOSE_PROFILE.tipY - belly) * Math.sqrt(Math.max(0, 1 - Math.pow(t, 4)));
}

/**
 * Demi-largeur du nez (vue de dessus) : ogive régulière, large au poste de pilotage et au pied du
 * pare-brise, qui devient ronde (largeur = hauteur) vers la pointe du radôme.
 */
export function noseHalfWidth(d: number): number {
  const t = clamp01(d);
  const halfHeight = (noseTopY(t) - noseBottomY(t)) / 2;
  const ogive = FUSELAGE.radius * Math.pow(Math.max(0, 1 - Math.pow(t, 2.2)), 0.55);
  const { roundFrom, roundTo } = NOSE_PROFILE;
  return halfHeight + (ogive - halfHeight) * (1 - smootherstep((t - roundFrom) / (roundTo - roundFrom)));
}

/** Section elliptique du nez en `d` ; `scale` réduit les demi-axes autour du centre (revêtement intérieur). */
export function noseSection(d: number, scale = 1): NoseSection {
  const top = noseTopY(d);
  const bottom = noseBottomY(d);
  return { centerY: (top + bottom) / 2, halfHeight: ((top - bottom) / 2) * scale, halfWidth: noseHalfWidth(d) * scale };
}

/** Profil du cône de queue : rayon relatif pour d ∈ [0, 1]. */
export function tailRadiusFactor(d: number): number {
  const t = Math.min(Math.max(d, 0), 1);
  return Math.max(0, 1 - Math.pow(t, 1.6));
}

/** Relèvement de l'axe du cône de queue. */
export function tailRise(d: number): number {
  return 1.3 * d * d;
}
