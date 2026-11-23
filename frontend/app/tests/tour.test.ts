import { describe, expect, it } from "vitest";
import { CABIN, FUSELAGE, INNER_RADIUS } from "../src/scene/dimensions";
import { KEYFRAMES, easeInOut, flightDuration, flightPose, isInsideCabin, nearestZone, poseAt, smoothstep } from "../src/tour/path";
import type { Pose } from "../src/tour/path";
import { LAST_STOP, PAGE_STOP, STOP_PLACES } from "../src/tour/stops";

const sample = (from: number, to: number, n = 200): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);

type PoseFn = (p: number) => Pose;
const READINGS: Array<[string, PoseFn]> = [
  ["poseAt", (p) => poseAt(p)],
  ["flightPose", (p) => flightPose(p)],
];

describe("arrêts et pages", () => {
  it("un arrêt par lieu, arrêts entiers dans les images clés", () => {
    expect(STOP_PLACES).toHaveLength(6);
    const stops = KEYFRAMES.filter((k) => Number.isInteger(k.at)).map((k) => k.at);
    expect(stops).toEqual([0, 1, 2, 3, 4, 5]);
    expect(LAST_STOP).toBe(5);
  });

  it("chaque page envoie la caméra sur un arrêt ; Departures au cockpit, Home au tarmac", () => {
    for (const stop of Object.values(PAGE_STOP)) {
      expect(Number.isInteger(stop) && stop >= 0 && stop <= LAST_STOP).toBe(true);
    }
    expect(PAGE_STOP.home).toBe(0);
    expect(PAGE_STOP.departures).toBe(LAST_STOP);
    expect(STOP_PLACES[PAGE_STOP.departures]).toBe("Cockpit");
    expect(STOP_PLACES[PAGE_STOP.flight]).toBe("Boarding door");
  });
});

describe("progression → caméra", () => {
  it("chaque arrêt donne exactement la pose de sa zone, dans les deux lectures", () => {
    for (const k of KEYFRAMES) {
      expect(flightPose(k.at)).toEqual(k.pose);
      if (Number.isInteger(k.at)) expect(poseAt(k.at)).toEqual(k.pose);
    }
  });

  it("borne les progressions hors plage et non numériques", () => {
    for (const [, fn] of READINGS) {
      expect(fn(-3)).toEqual(fn(0));
      expect(fn(42)).toEqual(fn(LAST_STOP));
      expect(fn(Number.NaN)).toEqual(fn(0));
    }
  });

  it("au repos : départ et arrivée adoucis (smoothstep)", () => {
    expect(smoothstep(0)).toBe(0);
    expect(smoothstep(1)).toBe(1);
    expect(smoothstep(0.5)).toBe(0.5);
    const a = poseAt(3).position.z;
    const b = poseAt(3.02).position.z;
    const c = poseAt(3.5).position.z;
    const d = poseAt(3.52).position.z;
    expect(Math.abs(b - a)).toBeLessThan(Math.abs(d - c));
  });

  it("en vol : pas d'arrêt aux arrêts intermédiaires (vitesse non nulle à la cabine centrale)", () => {
    const before = flightPose(2.98).position.z;
    const after = flightPose(3.02).position.z;
    expect(Math.abs(after - before)).toBeGreaterThan(0.2);
  });

  it("en vol : trajectoire continue (aucun saut entre deux instants proches)", () => {
    let prev = flightPose(0).position;
    for (const p of sample(0, LAST_STOP, 5000)) {
      const pos = flightPose(p).position;
      expect(Math.hypot(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z)).toBeLessThan(0.12);
      prev = pos;
    }
  });

  it("mouvement réduit : la caméra saute à l'arrêt le plus proche, sans pose intermédiaire", () => {
    expect(poseAt(2.4, { reducedMotion: true })).toEqual(poseAt(2));
    expect(poseAt(2.6, { reducedMotion: true })).toEqual(poseAt(3));
    for (const p of sample(0, LAST_STOP, 97)) {
      const pose = poseAt(p, { reducedMotion: true });
      expect(KEYFRAMES.some((k) => Number.isInteger(k.at) && JSON.stringify(k.pose) === JSON.stringify(pose))).toBe(true);
    }
  });

  it("zone la plus proche", () => {
    expect(nearestZone(0.49)).toBe(0);
    expect(nearestZone(0.51)).toBe(1);
    expect(nearestZone(-2)).toBe(0);
    expect(nearestZone(99)).toBe(LAST_STOP);
  });

  it("départ à l'extérieur de l'avion, arrivée dans le cockpit", () => {
    const start = poseAt(0).position;
    expect(Math.hypot(start.x, start.y - FUSELAGE.centerY)).toBeGreaterThan(FUSELAGE.radius);
    const end = poseAt(LAST_STOP).position;
    expect(end.z).toBeLessThan(CABIN.cockpitBulkheadZ);
    expect(isInsideCabin(end)).toBe(true);
  });

  it.each(READINGS)("%s : entre par la porte, le mur est franchi dans l'ouverture", (_, fn) => {
    let crossed = false;
    for (const p of sample(1, 2, 2000)) {
      const { x, y, z } = fn(p).position;
      const r = Math.hypot(x, y - FUSELAGE.centerY);
      if (r <= FUSELAGE.radius + 0.05 && r >= INNER_RADIUS - 0.05) {
        crossed = true;
        expect(x).toBeLessThan(0);
        expect(Math.abs(z - CABIN.doorZ)).toBeLessThan(CABIN.doorHalfWidth);
        expect(y).toBeGreaterThan(CABIN.floorY);
        expect(y).toBeLessThan(CABIN.floorY + CABIN.doorHeight);
      }
    }
    expect(crossed).toBe(true);
  });

  it.each(READINGS)("%s : une fois à bord, reste dans l'allée et avance vers le nez", (_, fn) => {
    let prevZ = Number.POSITIVE_INFINITY;
    for (const p of sample(2, LAST_STOP, 600)) {
      const pos = fn(p).position;
      expect(isInsideCabin(pos)).toBe(true);
      expect(Math.abs(pos.x)).toBeLessThan(CABIN.aisleHalfWidth);
      expect(pos.z).toBeLessThanOrEqual(prevZ + 1e-9);
      prevZ = pos.z;
    }
  });

  it.each(READINGS)("%s : franchit la cloison du poste de pilotage par le passage", (_, fn) => {
    for (const p of sample(4, LAST_STOP, 1000)) {
      const { x, y, z } = fn(p).position;
      if (Math.abs(z - CABIN.cockpitBulkheadZ) < 0.05) {
        expect(Math.abs(x)).toBeLessThan(0.42);
        expect(y).toBeLessThan(CABIN.floorY + 2.0);
      }
    }
  });

  it("champ de vision plus large à l'intérieur", () => {
    expect(poseAt(3).fov).toBeGreaterThan(poseAt(0).fov);
  });
});

describe("vol d'une page à l'autre", () => {
  it("accélère puis freine, sans dépasser", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeInOut(-1)).toBe(0);
    expect(easeInOut(2)).toBe(1);
    let prev = 0;
    for (const u of sample(0, 1, 100)) {
      expect(easeInOut(u)).toBeGreaterThanOrEqual(prev);
      prev = easeInOut(u);
    }
    expect(easeInOut(0.05)).toBeLessThan(0.05);
  });

  it("durée bornée, plus longue pour un plus grand trajet", () => {
    expect(flightDuration(3, 3)).toBe(0);
    expect(flightDuration(3, 4)).toBeGreaterThanOrEqual(1.1);
    expect(flightDuration(0, 5)).toBeGreaterThan(flightDuration(3, 4));
    expect(flightDuration(0, 5)).toBeLessThanOrEqual(3.8);
    expect(flightDuration(5, 0)).toBe(flightDuration(0, 5));
  });
});
