// Scène Three.js : rendu à la demande (aucune image calculée quand rien ne bouge), caméra qui
// vole d'un arrêt à l'autre quand on change de page, regard libre à la souris, écran du cockpit.
// Chargé par import dynamique : la page reste utilisable sans WebGL.

import * as THREE from "three";
import { easeInOut, flightDuration, flightPose, poseAt } from "../tour/path";
import type { Pose } from "../tour/path";
import { buildEnvironment } from "./environment";
import { buildExterior } from "./exterior";
import { buildInterior } from "./interior";
import type { CockpitDisplay } from "./interior";
import { createMaterials } from "./materials";

export type { CockpitDisplay } from "./interior";

export interface SceneHandle {
  /** Envoie la caméra à un arrêt : vol animé, ou saut direct (`animate` faux, mouvement réduit). */
  goTo(progress: number, animate: boolean): void;
  setReducedMotion(reduced: boolean): void;
  setCockpitDisplay(info: CockpitDisplay | null): void;
  /** Décalage du regard (radians), borné. */
  look(deltaYaw: number, deltaPitch: number): void;
  recenter(): void;
  dispose(): void;
}

const MAX_YAW = 1.1;
const MAX_PITCH = 0.45;

export function createScene(canvas: HTMLCanvasElement, options: { reducedMotion: boolean }): SceneHandle {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 2, powerPreference: "high-performance" });
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 1600);
  const materials = createMaterials();
  scene.add(buildEnvironment(materials, scene));
  const exterior = buildExterior(materials);
  const interior = buildInterior(materials);
  scene.add(exterior.group, interior.group);

  let reduced = options.reducedMotion;
  let shownProgress = 0;
  /** Vol en cours : de `from` à `to`, commencé à `start` (ms), durée `duration` (ms). */
  let flight: { from: number; to: number; start: number; duration: number } | null = null;
  let yaw = 0;
  let pitch = 0;
  let shownYaw = 0;
  let shownPitch = 0;
  let raf = 0;
  let last = performance.now();
  let disposed = false;

  const tmpTarget = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function applyPose(pose: Pose): void {
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    tmpDir.set(pose.target.x - pose.position.x, pose.target.y - pose.position.y, pose.target.z - pose.position.z);
    // Regard libre : lacet autour de la verticale, tangage autour de l'axe latéral.
    tmpDir.applyAxisAngle(up, shownYaw);
    const right = new THREE.Vector3().crossVectors(tmpDir, up).normalize();
    tmpDir.applyAxisAngle(right, shownPitch);
    tmpTarget.copy(camera.position).add(tmpDir);
    camera.lookAt(tmpTarget);
    if (Math.abs(camera.fov - pose.fov) > 0.01) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
  }

  function resize(): void {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    renderer.setSize(w, hgt, false);
    camera.aspect = w / Math.max(1, hgt);
    camera.updateProjectionMatrix();
    schedule();
  }

  function frame(now: number): void {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    let moving = false;
    if (flight && (reduced || now >= flight.start + flight.duration)) {
      shownProgress = flight.to;
      flight = null;
    }
    if (reduced) {
      shownYaw = yaw;
      shownPitch = pitch;
    } else {
      const k = 1 - Math.exp(-dt * 5);
      shownYaw += (yaw - shownYaw) * k;
      shownPitch += (pitch - shownPitch) * k;
      if (Math.abs(yaw - shownYaw) < 1e-4) shownYaw = yaw;
      if (Math.abs(pitch - shownPitch) < 1e-4) shownPitch = pitch;
      moving = shownYaw !== yaw || shownPitch !== pitch;
    }
    if (flight) {
      const u = (now - flight.start) / flight.duration;
      shownProgress = flight.from + (flight.to - flight.from) * easeInOut(u);
      applyPose(flightPose(shownProgress));
      moving = true;
    } else {
      applyPose(poseAt(shownProgress, { reducedMotion: reduced }));
    }
    // Soufflantes en rotation lente, seulement à l'extérieur et hors « animations réduites ».
    const spinning = !reduced && shownProgress < 1.6;
    if (spinning) for (const fan of exterior.fans) fan.rotation.z += dt * 2.2;
    renderer.render(scene, camera);
    if (moving || spinning) schedule();
  }

  function schedule(): void {
    if (!raf && !disposed) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }

  window.addEventListener("resize", resize);
  resize();

  return {
    goTo(progress, animate) {
      const target = flight ? flight.to : shownProgress;
      if (progress === target) return;
      yaw = 0;
      pitch = 0;
      if (animate && !reduced) {
        const duration = flightDuration(shownProgress, progress) * 1000;
        flight = { from: shownProgress, to: progress, start: performance.now(), duration };
      } else {
        flight = null;
        shownProgress = progress;
        shownYaw = 0;
        shownPitch = 0;
      }
      schedule();
    },
    setReducedMotion(value) {
      reduced = value;
      schedule();
    },
    setCockpitDisplay(info) {
      interior.setDisplay(info);
      schedule();
    },
    look(deltaYaw, deltaPitch) {
      yaw = Math.max(-MAX_YAW, Math.min(MAX_YAW, yaw + deltaYaw));
      pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch + deltaPitch));
      schedule();
    },
    recenter() {
      yaw = 0;
      pitch = 0;
      schedule();
    },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (mat instanceof THREE.MeshBasicMaterial && mat.map) mat.map.dispose();
            mat.dispose();
          }
        }
      });
      renderer.dispose();
    },
  };
}
