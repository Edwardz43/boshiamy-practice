// Imperative Three.js 0.188.0 3D Battle Arena controller for 蝦米無雙 3D.
// Implements authored procedural silhouettes, local CanvasTextures (CSP-safe),
// RoomEnvironment IBL, selective HalfFloat HDR Bloom, InstancedMesh hordes & shards,
// 5-beat combat VFX, DPR capping, zero per-frame allocations, and automatic 2D fallback.

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import type { ArenaSkin } from "./arenaLogic";

export const ARENA_3D_TUNING = {
  ENEMY_COUNT: 36,
  SHARD_COUNT: 160,
  MOTE_COUNT: 48,
  BEAM_POOL: 10,
  SLASH_POOL: 6,
  RING_POOL: 4,
  MISSILE_POOL: 8,
  HITSTOP_HIT_MS: 0,
  HITSTOP_CRIT_MS: 45,
  HITSTOP_ULT_MS: 65,
  TRAUMA_DECAY: 1.9,
  FOV_DESKTOP: 46,
  FOV_MOBILE: 52,
  BLOOM_THRESHOLD: 1.45,
  BLOOM_STRENGTH_DESKTOP: 0.34,
  BLOOM_STRENGTH_MOBILE: 0.22,
  BLOOM_RADIUS: 0.28,
} as const;

export type ArenaAttackKind = "hit" | "crit" | "ult";

export type ArenaDiagnostics = {
  backend: "webgl2" | "canvas2d";
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  activeEnemies: number;
  bossActive: boolean;
  skin: ArenaSkin;
  bloomEnabled: boolean;
};

export interface ArenaEngineHandle {
  setSkin: (skin: ArenaSkin) => void;
  setBossActive: (active: boolean) => void;
  setPaused: (paused: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  triggerAttack: (kind: ArenaAttackKind, combo?: number) => void;
  triggerMiss: () => void;
  getDiagnostics: () => ArenaDiagnostics;
  dispose: () => void;
}

type EnemyUnit = {
  angle: number;
  radius: number;
  baseY: number;
  bobPhase: number;
  bobSpeed: number;
  orbitSpeed: number;
  scale: number;
  state: "alive" | "knockback" | "respawn";
  vx: number;
  vy: number;
  vz: number;
  px: number;
  py: number;
  pz: number;
  spinX: number;
  spinY: number;
  rotX: number;
  rotY: number;
  timer: number;
};

type ShardUnit = {
  active: boolean;
  life: number;
  maxLife: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  scale: number;
};

type BeamUnit = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  baseRadius: number;
};

type SlashUnit = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  spinSpeed: number;
};

type RingUnit = {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  endScale: number;
};

type MissileUnit = {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
};

type MoteUnit = {
  angle: number;
  radius: number;
  y: number;
  speed: number;
  phase: number;
  scale: number;
};

type SkinPalette = {
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  fog: number;
  hemiSky: number;
  hemiGround: number;
  keyColor: number;
  rimColor: number;
  accentColor: number;
  ringColor: number;
  enemyShell: number;
  enemyCore: number;
  heroGlow: number;
  ultColor: number;
};

const SKIN_PALETTES: Record<ArenaSkin, SkinPalette> = {
  mecha: {
    skyTop: 0x02050f,
    skyMid: 0x071228,
    skyHorizon: 0x102344,
    fog: 0x091428,
    hemiSky: 0x5c9ce6,
    hemiGround: 0x11131f,
    keyColor: 0xffe9c2,
    rimColor: 0x38bdf8,
    accentColor: 0x06b6d4,
    ringColor: 0xf59e0b,
    enemyShell: 0x111827,
    enemyCore: 0xff2950,
    heroGlow: 0x22e8ff,
    ultColor: 0x56ecff,
  },
  fantasy: {
    skyTop: 0x060414,
    skyMid: 0x140d2e,
    skyHorizon: 0x271947,
    fog: 0x140e29,
    hemiSky: 0x9b87f5,
    hemiGround: 0x0f1f18,
    keyColor: 0xffe2ad,
    rimColor: 0xec4899,
    accentColor: 0x10b981,
    ringColor: 0xf59e0b,
    enemyShell: 0x181229,
    enemyCore: 0xc084fc,
    heroGlow: 0xfacc15,
    ultColor: 0xf472b6,
  },
};

function createArenaFloorTexture(skin: ArenaSkin): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;

    if (skin === "mecha") {
      const grad = ctx.createRadialGradient(cx, cy, 24, cx, cy, size * 0.5);
      grad.addColorStop(0, "#172540");
      grad.addColorStop(0.58, "#0f172a");
      grad.addColorStop(1, "#090d1a");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Tactical hex-inspired grid lines
      ctx.strokeStyle = "rgba(56, 189, 248, 0.16)";
      ctx.lineWidth = 1.5;
      const step = 32;
      for (let i = 0; i <= size; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(size, i);
        ctx.stroke();
      }

      // Concentric glowing rings
      ctx.strokeStyle = "rgba(34, 211, 238, 0.65)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 92, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(245, 158, 11, 0.65)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 186, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(cx, cy, 224, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Radial sector ticks
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.strokeStyle = i % 3 === 0 ? "rgba(251, 191, 36, 0.65)" : "rgba(56, 189, 248, 0.3)";
        ctx.lineWidth = i % 3 === 0 ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 96, cy + Math.sin(a) * 96);
        ctx.lineTo(cx + Math.cos(a) * 238, cy + Math.sin(a) * 238);
        ctx.stroke();
      }
    } else {
      const grad = ctx.createRadialGradient(cx, cy, 16, cx, cy, size * 0.5);
      grad.addColorStop(0, "#243036");
      grad.addColorStop(0.55, "#191c2e");
      grad.addColorStop(1, "#12101f");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Stone slab concentric arcs
      ctx.strokeStyle = "rgba(196, 181, 253, 0.14)";
      ctx.lineWidth = 2;
      for (const r of [64, 128, 178, 226]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 64, cy + Math.sin(a) * 64);
        ctx.lineTo(cx + Math.cos(a) * 244, cy + Math.sin(a) * 244);
        ctx.stroke();
      }

      // Arcane golden-emerald summoning circle
      ctx.strokeStyle = "rgba(251, 191, 36, 0.72)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 118, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 194, 0, Math.PI * 2);
      ctx.stroke();

      // 6-point star sigil
      ctx.strokeStyle = "rgba(251, 191, 36, 0.48)";
      ctx.lineWidth = 2.5;
      for (let offset = 0; offset < 2; offset++) {
        ctx.beginPath();
        for (let k = 0; k <= 3; k++) {
          const a = (k / 3) * Math.PI * 2 + (offset * Math.PI) / 3;
          const x = cx + Math.cos(a) * 114;
          const y = cy + Math.sin(a) * 114;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Outer rune dashes
      ctx.fillStyle = "rgba(244, 114, 182, 0.6)";
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * 212, cy + Math.sin(a) * 212);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillRect(-3, -6, 6, 12);
        ctx.restore();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildSkyDome(palette: SkinPalette): {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  geo: THREE.SphereGeometry;
} {
  const geo = new THREE.SphereGeometry(52, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(palette.skyTop) },
      uMid: { value: new THREE.Color(palette.skyMid) },
      uHorizon: { value: new THREE.Color(palette.skyHorizon) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = h < 0.52
          ? mix(uHorizon, uMid, smoothstep(0.28, 0.52, h))
          : mix(uMid, uTop, smoothstep(0.52, 0.92, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, mat, geo };
}

type HeroRig = {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponPivot?: THREE.Group;
  thrusters: THREE.Mesh[];
  coreMat: THREE.MeshStandardMaterial;
  emissiveAccentMat: THREE.MeshStandardMaterial;
};

function buildMechaHero(): HeroRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const crimson = new THREE.MeshStandardMaterial({
    color: 0x9e111d,
    metalness: 0.78,
    roughness: 0.28,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xd99414,
    metalness: 0.85,
    roughness: 0.22,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.78,
    roughness: 0.34,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x22e8ff,
    emissiveIntensity: 2.35,
    roughness: 0.16,
    metalness: 0.1,
  });
  const emissiveAccentMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });

  // Sculpted torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.28, 0.95, 8), crimson);
  torso.position.y = 1.48;
  torso.castShadow = true;
  body.add(torso);

  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.48), crimson);
  chestPlate.position.set(0, 1.66, -0.06);
  chestPlate.castShadow = true;
  body.add(chestPlate);

  const goldCollar = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 12), gold);
  goldCollar.rotation.x = Math.PI / 2;
  goldCollar.position.set(0, 1.94, 0);
  body.add(goldCollar);

  // Arc Reactor on front & back so readable from any angle
  const arcFront = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16), coreMat);
  arcFront.rotation.x = Math.PI / 2;
  arcFront.position.set(0, 1.66, -0.31);
  body.add(arcFront);

  const arcBack = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 12), coreMat);
  arcBack.rotation.x = Math.PI / 2;
  arcBack.position.set(0, 1.66, 0.27);
  body.add(arcBack);

  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.26, 8), gold);
  waist.position.y = 0.96;
  body.add(waist);

  // Sculpted helmet + visor
  const head = new THREE.Group();
  head.position.set(0, 2.18, -0.02);
  const helm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), crimson);
  helm.scale.set(0.95, 1.1, 1.02);
  helm.castShadow = true;
  head.add(helm);

  const faceplate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.12), gold);
  faceplate.position.set(0, -0.02, -0.22);
  head.add(faceplate);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.06), coreMat);
  visor.position.set(0, 0.04, -0.28);
  head.add(visor);

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.36), gold);
  crest.position.set(0, 0.24, 0.04);
  head.add(crest);
  body.add(head);

  // Shoulder pauldrons & missile pods
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), crimson);
    pauldron.scale.set(1.15, 0.78, 1.0);
    pauldron.position.set(side * 0.56, 1.84, 0);
    pauldron.castShadow = true;
    body.add(pauldron);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.32), gold);
    trim.position.set(side * 0.56, 1.98, 0);
    body.add(trim);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.24), darkMetal);
    pod.position.set(side * 0.42, 2.08, 0.22);
    body.add(pod);
  }

  // Swept dorsal wing stabilizers
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.14), crimson);
    wing.position.set(side * 0.68, 1.78, 0.32);
    wing.rotation.z = side * 0.36;
    wing.rotation.y = side * -0.32;
    wing.castShadow = true;
    body.add(wing);

    const wingEdge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.08), emissiveAccentMat);
    wingEdge.position.set(side * 0.68, 1.88, 0.36);
    wingEdge.rotation.z = side * 0.36;
    wingEdge.rotation.y = side * -0.32;
    body.add(wingEdge);
  }

  // Articulated arms with palm repulsors
  function makeArm(side: number): THREE.Group {
    const arm = new THREE.Group();
    arm.position.set(side * 0.56, 1.74, -0.02);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.44, 8), gold);
    upper.position.y = -0.22;
    arm.add(upper);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.09, 0.44, 8), crimson);
    forearm.position.set(0, -0.58, -0.14);
    forearm.rotation.x = 0.55;
    arm.add(forearm);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), coreMat);
    palm.position.set(0, -0.78, -0.32);
    arm.add(palm);
    arm.rotation.x = side > 0 ? -0.45 : -0.18;
    return arm;
  }
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftArm, rightArm);

  // Armored hovering legs + thruster plumes
  const thrusters: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.48, 8), gold);
    thigh.position.set(side * 0.2, 0.62, side * -0.04);
    thigh.rotation.x = side * 0.08;
    body.add(thigh);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.46, 8), crimson);
    shin.position.set(side * 0.22, 0.24, side * 0.04);
    shin.castShadow = true;
    body.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.36), darkMetal);
    boot.position.set(side * 0.22, 0.04, side * 0.04 - 0.06);
    body.add(boot);

    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.48, 8), emissiveAccentMat);
    plume.rotation.x = Math.PI;
    plume.position.set(side * 0.22, -0.24, side * 0.04);
    body.add(plume);
    thrusters.push(plume);
  }

  // Hover lift
  body.position.y = 0.42;

  return { root, body, leftArm, rightArm, thrusters, coreMat, emissiveAccentMat };
}

function buildFantasyHero(): HeroRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const silver = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.82,
    roughness: 0.26,
  });
  const emerald = new THREE.MeshStandardMaterial({
    color: 0x0b5d56,
    metalness: 0.38,
    roughness: 0.5,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xd9820a,
    metalness: 0.84,
    roughness: 0.24,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xfacc15,
    emissiveIntensity: 2.1,
    roughness: 0.18,
  });
  const emissiveAccentMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    emissive: 0x10b981,
    emissiveIntensity: 1.75,
    roughness: 0.2,
  });

  // Paladin cuirass
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.28, 0.96, 8), silver);
  torso.position.y = 1.46;
  torso.castShadow = true;
  body.add(torso);

  const tabard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.92, 0.42), emerald);
  tabard.position.set(0, 1.18, 0);
  body.add(tabard);

  const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), coreMat);
  emblem.position.set(0, 1.62, -0.34);
  body.add(emblem);

  // Flowing cape
  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.25, 0.08), emerald);
  cape.position.set(0, 1.28, 0.36);
  cape.rotation.x = 0.22;
  cape.castShadow = true;
  body.add(cape);

  const capeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.1, 0.09), gold);
  capeTrim.position.set(0, 0.68, 0.5);
  capeTrim.rotation.x = 0.22;
  body.add(capeTrim);

  // Horned crown helm
  const head = new THREE.Group();
  head.position.set(0, 2.16, 0);
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), silver);
  helm.castShadow = true;
  head.add(helm);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.1), coreMat);
  visor.position.set(0, 0.02, -0.25);
  head.add(visor);

  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.36, 6), gold);
    horn.position.set(side * 0.26, 0.2, 0);
    horn.rotation.z = side * -0.52;
    head.add(horn);
  }
  body.add(head);

  // Shoulders
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), silver);
    pauldron.scale.set(1.2, 0.85, 1.0);
    pauldron.position.set(side * 0.56, 1.82, 0);
    pauldron.castShadow = true;
    body.add(pauldron);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 10), gold);
    rim.position.set(side * 0.56, 1.76, 0);
    rim.rotation.x = Math.PI / 2;
    body.add(rim);
  }

  // Left shield arm
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.56, 1.72, 0);
  const lMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.64, 8), silver);
  lMesh.position.y = -0.32;
  leftArm.add(lMesh);
  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.28, 0.1, 6), silver);
  shield.rotation.x = Math.PI / 2;
  shield.position.set(-0.18, -0.45, -0.24);
  leftArm.add(shield);
  const shieldCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), emissiveAccentMat);
  shieldCore.position.set(-0.18, -0.45, -0.32);
  leftArm.add(shieldCore);
  body.add(leftArm);

  // Right Runeblade arm
  const rightArm = new THREE.Group();
  rightArm.position.set(0.56, 1.72, 0);
  const rMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.64, 8), silver);
  rMesh.position.y = -0.3;
  rMesh.rotation.x = 0.45;
  rightArm.add(rMesh);

  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.06, -0.48, -0.32);
  weaponPivot.rotation.set(-0.95, 0, -0.2);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.42, 8), gold);
  weaponPivot.add(grip);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.09, 0.12), gold);
  guard.position.y = 0.24;
  weaponPivot.add(guard);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.85, 0.05), coreMat);
  blade.position.y = 1.2;
  blade.castShadow = true;
  weaponPivot.add(blade);
  const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.34, 4), coreMat);
  bladeTip.position.y = 2.28;
  bladeTip.rotation.y = Math.PI / 4;
  weaponPivot.add(bladeTip);
  rightArm.add(weaponPivot);
  body.add(rightArm);

  // Boots
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.86, 8), silver);
    leg.position.set(side * 0.22, 0.44, 0);
    leg.castShadow = true;
    body.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.36), gold);
    boot.position.set(side * 0.22, 0.08, -0.06);
    body.add(boot);
  }

  return { root, body, leftArm, rightArm, weaponPivot, thrusters: [], coreMat, emissiveAccentMat };
}

type BossRig = {
  root: THREE.Group;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  podsGroup: THREE.Group;
  eyeMat: THREE.MeshStandardMaterial;
  dangerRing: THREE.Mesh;
  dangerMat: THREE.MeshBasicMaterial;
};

function buildBoss(skin: ArenaSkin): BossRig {
  const root = new THREE.Group();
  const isMecha = skin === "mecha";

  const armorMat = new THREE.MeshStandardMaterial({
    color: isMecha ? 0x1e2436 : 0x2a183b,
    metalness: isMecha ? 0.88 : 0.52,
    roughness: isMecha ? 0.24 : 0.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isMecha ? 0xe11d48 : 0xf59e0b,
    metalness: 0.78,
    roughness: 0.26,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: isMecha ? 0xbe123c : 0xd97706,
    emissive: isMecha ? 0xff2244 : 0xf97316,
    emissiveIntensity: 2.4,
    roughness: 0.14,
  });

  // Armored core body
  const core = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), armorMat);
  core.castShadow = true;
  root.add(core);

  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 16), eyeMat);
  eye.position.set(0, 0.05, 1.02);
  root.add(eye);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.28, 0.46, 6), trimMat);
  crown.position.y = 1.38;
  root.add(crown);

  // Two tilted counter-rotating shield rings
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.14, 10, 28), trimMat);
  ringA.rotation.x = Math.PI * 0.38;
  root.add(ringA);

  const ringB = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.1, 8, 32), eyeMat);
  ringB.rotation.y = Math.PI * 0.25;
  ringB.rotation.x = Math.PI * -0.25;
  root.add(ringB);

  // 4 orbiting cannon/crystal pods
  const podsGroup = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const pod = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), armorMat);
    pod.position.set(Math.cos(a) * 3.15, 0.35 * Math.sin(a * 2), Math.sin(a) * 3.15);
    const podGlow = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), eyeMat);
    podGlow.position.set(0, 0, 0.38);
    pod.add(podGlow);
    podsGroup.add(pod);
  }
  root.add(podsGroup);

  // Ground telegraph danger ring
  const dangerMat = new THREE.MeshBasicMaterial({
    color: isMecha ? 0xff2244 : 0xf97316,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const dangerRing = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.35, 36), dangerMat);
  dangerRing.rotation.x = -Math.PI / 2;
  dangerRing.position.y = -2.92;
  root.add(dangerRing);

  return { root, ringA, ringB, podsGroup, eyeMat, dangerRing, dangerMat };
}

function disposeObjectTree(obj: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) geos.add(mesh.geometry);
    if (Array.isArray(mesh.material)) {
      for (const m of mesh.material) mats.add(m);
    } else if (mesh.material) {
      mats.add(mesh.material);
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}

// Lightweight 2D Canvas fallback (if a device/browser cannot create a WebGL2 context).
function createCanvas2DFallback(
  canvas: HTMLCanvasElement,
  initialSkin: ArenaSkin,
): ArenaEngineHandle {
  const ctx = canvas.getContext("2d");
  let skin = initialSkin;
  let bossActive = false;
  let paused = false;
  let disposed = false;
  let flash = 0;
  let ultFlash = 0;
  let raf = 0;
  let t = 0;
  let lastTs = performance.now();

  const ro = new ResizeObserver(() => resize());
  const parent = canvas.parentElement;
  if (parent) ro.observe(parent);

  function resize(): void {
    const w = parent?.clientWidth || canvas.clientWidth || 640;
    const h = parent?.clientHeight || canvas.clientHeight || 360;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
  }
  resize();

  function draw(now: number): void {
    if (disposed) return;
    raf = requestAnimationFrame(draw);
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    if (!paused) t += dt;
    flash = Math.max(0, flash - dt * 2.8);
    ultFlash = Math.max(0, ultFlash - dt * 1.4);
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.58;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (skin === "mecha") {
      grad.addColorStop(0, "#050918");
      grad.addColorStop(1, "#1e3a5f");
    } else {
      grad.addColorStop(0, "#120c2b");
      grad.addColorStop(1, "#3d2f52");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Enemies ring
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + t * 0.35;
      const rx = cx + Math.cos(a) * w * 0.34;
      const ry = cy + Math.sin(a) * h * 0.22;
      ctx.fillStyle = skin === "mecha" ? "#ff3b5c" : "#c084fc";
      ctx.beginPath();
      ctx.arc(rx, ry, Math.min(w, h) * 0.025, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hero
    ctx.fillStyle = skin === "mecha" ? "#e11d48" : "#34d399";
    ctx.beginPath();
    ctx.arc(cx, cy + Math.sin(t * 3) * 6, Math.min(w, h) * 0.06, 0, Math.PI * 2);
    ctx.fill();

    if (bossActive) {
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.arc(cx, h * 0.3, Math.min(w, h) * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }

    if (flash > 0 || ultFlash > 0) {
      ctx.fillStyle =
        ultFlash > 0
          ? `rgba(124,238,255,${ultFlash * 0.5})`
          : `rgba(251,191,36,${flash * 0.35})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
  raf = requestAnimationFrame(draw);

  return {
    setSkin: (s) => {
      skin = s;
    },
    setBossActive: (a) => {
      bossActive = a;
    },
    setPaused: (p) => {
      paused = p;
    },
    setReducedMotion: () => undefined,
    triggerAttack: (kind) => {
      if (kind === "ult") ultFlash = 1;
      else flash = 1;
    },
    triggerMiss: () => {
      flash = 0.5;
    },
    getDiagnostics: () => ({
      backend: "canvas2d",
      calls: 1,
      triangles: 0,
      geometries: 0,
      textures: 0,
      activeEnemies: 16,
      bossActive,
      skin,
      bloomEnabled: false,
    }),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
    },
  };
}

export function createArena3DEngine(
  canvas: HTMLCanvasElement,
  opts: { initialSkin: ArenaSkin; isMobile: boolean; reducedMotion?: boolean },
): ArenaEngineHandle {
  // Probe WebGL2 cleanly first so unavailable hardware never spams errors.
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
  } catch {
    gl = null;
  }
  if (!gl) {
    return createCanvas2DFallback(canvas, opts.initialSkin);
  }

  let skin: ArenaSkin = opts.initialSkin;
  let isMobile = opts.isMobile;
  let reducedMotion = Boolean(opts.reducedMotion);
  let paused = false;
  let bossActive = false;
  let disposed = false;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    context: gl,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const initialPalette = SKIN_PALETTES[skin];
  const fog = new THREE.FogExp2(initialPalette.fog, 0.015);
  scene.fog = fog;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envSrc = new RoomEnvironment();
  const envRT = pmrem.fromScene(envSrc, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.34;
  envSrc.dispose();

  const camera = new THREE.PerspectiveCamera(
    isMobile ? ARENA_3D_TUNING.FOV_MOBILE : ARENA_3D_TUNING.FOV_DESKTOP,
    16 / 9,
    0.2,
    120,
  );
  const baseCamPos = new THREE.Vector3();
  const baseLookAt = new THREE.Vector3(0, 1.35, -1.2);
  const curCamPos = new THREE.Vector3();
  const curLookAt = new THREE.Vector3(0, 1.35, -1.2);

  // Sky dome
  const sky = buildSkyDome(initialPalette);
  scene.add(sky.mesh);

  // Lighting: Hemisphere + tight-frustum Key + Rim + Combat Flash PointLight
  const hemiLight = new THREE.HemisphereLight(initialPalette.hemiSky, initialPalette.hemiGround, 0.45);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(initialPalette.keyColor, 1.55);
  keyLight.position.set(8, 14, 9);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(isMobile ? 512 : 1024, isMobile ? 512 : 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 36;
  const sc = keyLight.shadow.camera;
  sc.left = -13;
  sc.right = 13;
  sc.top = 13;
  sc.bottom = -13;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(initialPalette.rimColor, 1.15);
  rimLight.position.set(-9, 6, -12);
  scene.add(rimLight);

  const flashLight = new THREE.PointLight(initialPalette.heroGlow, 0, 22, 1.4);
  flashLight.position.set(0, 2.5, 0);
  scene.add(flashLight);

  // Arena Platform & Environment
  const floorTexCache: Partial<Record<ArenaSkin, THREE.CanvasTexture>> = {
    mecha: createArenaFloorTexture("mecha"),
    fantasy: createArenaFloorTexture("fantasy"),
  };
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTexCache[skin],
    roughness: skin === "mecha" ? 0.56 : 0.72,
    metalness: skin === "mecha" ? 0.42 : 0.14,
  });
  const arenaGroup = new THREE.Group();
  const floorGeo = new THREE.CylinderGeometry(11.6, 12.2, 0.75, 48);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -0.38;
  floorMesh.receiveShadow = true;
  arenaGroup.add(floorMesh);

  const rimGlowMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: initialPalette.accentColor,
    emissiveIntensity: 1.55,
    roughness: 0.25,
  });
  const rimRingGeo = new THREE.TorusGeometry(11.4, 0.085, 8, 64);
  const rimRing = new THREE.Mesh(rimRingGeo, rimGlowMat);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.04;
  arenaGroup.add(rimRing);

  const pillarTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: initialPalette.ringColor,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const pillarBodyMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.72,
    roughness: 0.42,
  });
  const pillarGeo = new THREE.CylinderGeometry(0.28, 0.46, 3.8, 6);
  const capGeo = new THREE.OctahedronGeometry(0.28, 0);
  const pillarCount = 8;
  for (let i = 0; i < pillarCount; i++) {
    const a = (i / pillarCount) * Math.PI * 2 + Math.PI / 8;
    const p = new THREE.Mesh(pillarGeo, pillarBodyMat);
    p.position.set(Math.cos(a) * 11.4, 1.55, Math.sin(a) * 11.4);
    p.castShadow = !isMobile;
    arenaGroup.add(p);
    const cap = new THREE.Mesh(capGeo, pillarTrimMat);
    cap.position.set(Math.cos(a) * 11.4, 3.82, Math.sin(a) * 11.4);
    arenaGroup.add(cap);
  }

  // Slowly rotating halo ring above the arena
  const skyRingGeo = new THREE.TorusGeometry(14.5, 0.06, 6, 48);
  const skyRing = new THREE.Mesh(skyRingGeo, rimGlowMat);
  skyRing.position.y = 6.2;
  skyRing.rotation.x = Math.PI * 0.46;
  arenaGroup.add(skyRing);
  scene.add(arenaGroup);

  // Ambient floating motes (InstancedMesh = 1 draw call)
  const moteGeo = new THREE.OctahedronGeometry(0.08, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: initialPalette.heroGlow,
    transparent: true,
    opacity: 0.72,
  });
  const motesMesh = new THREE.InstancedMesh(moteGeo, moteMat, ARENA_3D_TUNING.MOTE_COUNT);
  const motes: MoteUnit[] = [];
  for (let i = 0; i < ARENA_3D_TUNING.MOTE_COUNT; i++) {
    motes.push({
      angle: Math.random() * Math.PI * 2,
      radius: 3.5 + Math.random() * 10.5,
      y: 0.8 + Math.random() * 6.5,
      speed: 0.08 + Math.random() * 0.14,
      phase: Math.random() * Math.PI * 2,
      scale: 0.55 + Math.random() * 1.15,
    });
  }
  scene.add(motesMesh);

  // Hero & Boss rigs
  let heroRig: HeroRig = skin === "mecha" ? buildMechaHero() : buildFantasyHero();
  heroRig.root.position.set(-0.2, 0, 2.3);
  heroRig.root.rotation.y = 0.08;
  scene.add(heroRig.root);

  let bossRig: BossRig = buildBoss(skin);
  bossRig.root.position.set(0.2, 12.0, -5.2);
  bossRig.root.visible = false;
  scene.add(bossRig.root);

  // Enemy Horde (2 InstancedMeshes = 2 draw calls total for 36 enemies!)
  const enemyShellGeo = new THREE.OctahedronGeometry(0.38, 0);
  const enemyShellMat = new THREE.MeshStandardMaterial({
    color: initialPalette.enemyShell,
    metalness: 0.78,
    roughness: 0.34,
  });
  const enemyShellMesh = new THREE.InstancedMesh(enemyShellGeo, enemyShellMat, ARENA_3D_TUNING.ENEMY_COUNT);
  enemyShellMesh.castShadow = !isMobile;

  // Outer glowing hexagonal energy ring around each drone/spirit so swarms pop sharply!
  const enemyCoreGeo = new THREE.TorusGeometry(0.49, 0.075, 6, 6);
  const enemyCoreMat = new THREE.MeshStandardMaterial({
    color: 0x111111,
    emissive: initialPalette.enemyCore,
    emissiveIntensity: 2.35,
    roughness: 0.15,
  });
  const enemyCoreMesh = new THREE.InstancedMesh(enemyCoreGeo, enemyCoreMat, ARENA_3D_TUNING.ENEMY_COUNT);

  const enemies: EnemyUnit[] = [];
  function resetEnemy(e: EnemyUnit, idx: number, initial: boolean): void {
    // Cluster enemies primarily in front 240-degree arc so the battle frame looks full!
    const spread = ((idx / ARENA_3D_TUNING.ENEMY_COUNT) * Math.PI * 1.48) - Math.PI * 0.74;
    e.angle = -Math.PI / 2 + spread + (Math.random() - 0.5) * 0.14;
    e.radius = initial ? 4.4 + (idx % 4) * 1.45 + Math.random() * 0.6 : 9.6 + Math.random() * 1.6;
    e.baseY = 0.85 + Math.random() * 1.65;
    e.bobPhase = Math.random() * Math.PI * 2;
    e.bobSpeed = 2.0 + Math.random() * 1.4;
    e.orbitSpeed = (Math.random() > 0.5 ? 1 : -1) * (0.04 + Math.random() * 0.08);
    e.scale = 0.78 + Math.random() * 0.42;
    e.state = "alive";
    e.vx = 0;
    e.vy = 0;
    e.vz = 0;
    e.px = Math.cos(e.angle) * e.radius;
    e.pz = Math.sin(e.angle) * e.radius + 1.0;
    e.py = e.baseY;
    e.spinX = 0;
    e.spinY = 0;
    e.rotX = Math.random() * Math.PI;
    e.rotY = Math.random() * Math.PI;
    e.timer = 0;
  }
  for (let i = 0; i < ARENA_3D_TUNING.ENEMY_COUNT; i++) {
    const unit: EnemyUnit = {
      angle: 0,
      radius: 6,
      baseY: 1,
      bobPhase: 0,
      bobSpeed: 2,
      orbitSpeed: 0.05,
      scale: 1,
      state: "alive",
      vx: 0,
      vy: 0,
      vz: 0,
      px: 0,
      py: 1,
      pz: 0,
      spinX: 0,
      spinY: 0,
      rotX: 0,
      rotY: 0,
      timer: 0,
    };
    resetEnemy(unit, i, true);
    enemies.push(unit);
  }
  scene.add(enemyShellMesh, enemyCoreMesh);

  // Shards Pool (InstancedMesh = 1 draw call)
  const shardGeo = new THREE.TetrahedronGeometry(0.14, 0);
  const shardMat = new THREE.MeshBasicMaterial({ color: initialPalette.heroGlow });
  const shardsMesh = new THREE.InstancedMesh(shardGeo, shardMat, ARENA_3D_TUNING.SHARD_COUNT);
  const shards: ShardUnit[] = Array.from({ length: ARENA_3D_TUNING.SHARD_COUNT }, () => ({
    active: false,
    life: 0,
    maxLife: 0.6,
    px: 0,
    py: -20,
    pz: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    vrx: 0,
    vry: 0,
    scale: 1,
  }));
  scene.add(shardsMesh);

  // Pooled laser beams
  const beamGeo = new THREE.CylinderGeometry(1, 0.55, 1, 10, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beams: BeamUnit[] = [];
  for (let i = 0; i < ARENA_3D_TUNING.BEAM_POOL; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: initialPalette.heroGlow,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(beamGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    beams.push({ mesh, mat, active: false, life: 0, maxLife: 0.25, baseRadius: 0.14 });
  }

  // Pooled crescent slash arcs
  const slashGeo = new THREE.RingGeometry(1.1, 2.25, 28, 1, -Math.PI * 0.62, Math.PI * 1.24);
  const slashes: SlashUnit[] = [];
  for (let i = 0; i < ARENA_3D_TUNING.SLASH_POOL; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: initialPalette.heroGlow,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(slashGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    slashes.push({ mesh, mat, active: false, life: 0, maxLife: 0.3, startScale: 0.8, endScale: 2.2, spinSpeed: 4 });
  }

  // Pooled shockwave rings
  const shockGeo = new THREE.RingGeometry(0.8, 1.15, 36);
  shockGeo.rotateX(-Math.PI / 2);
  const rings: RingUnit[] = [];
  for (let i = 0; i < ARENA_3D_TUNING.RING_POOL; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: initialPalette.ringColor,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(shockGeo, mat);
    mesh.position.y = 0.09;
    mesh.visible = false;
    scene.add(mesh);
    rings.push({ mesh, mat, active: false, life: 0, maxLife: 0.45, endScale: 10 });
  }

  // Pooled arching micro-missiles (for Mecha crit bursts!)
  const missileGeo = new THREE.ConeGeometry(0.11, 0.52, 6);
  missileGeo.rotateX(Math.PI / 2);
  const missileMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const missiles: MissileUnit[] = [];
  for (let i = 0; i < ARENA_3D_TUNING.MISSILE_POOL; i++) {
    const mesh = new THREE.Mesh(missileGeo, missileMat);
    mesh.visible = false;
    scene.add(mesh);
    missiles.push({
      mesh,
      active: false,
      life: 0,
      maxLife: 0.32,
      p0: new THREE.Vector3(),
      p1: new THREE.Vector3(),
      p2: new THREE.Vector3(),
    });
  }

  // Selective HDR Bloom composer (with HalfFloatType & graceful fallback)
  let composer: EffectComposer | null = null;
  let composerRT: THREE.WebGLRenderTarget | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let bloomEnabled = false;

  function setupComposer(w: number, h: number): void {
    if (composer) {
      composer.dispose();
      composer = null;
    }
    if (composerRT) {
      composerRT.dispose();
      composerRT = null;
    }
    bloomPass = null;
    bloomEnabled = false;

    try {
      const targetScale = isMobile ? 0.75 : 1.0;
      composerRT = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(w * targetScale)),
        Math.max(1, Math.floor(h * targetScale)),
        { type: THREE.HalfFloatType },
      );
      composer = new EffectComposer(renderer, composerRT);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * targetScale)), Math.max(1, Math.floor(h * targetScale))),
        isMobile ? ARENA_3D_TUNING.BLOOM_STRENGTH_MOBILE : ARENA_3D_TUNING.BLOOM_STRENGTH_DESKTOP,
        ARENA_3D_TUNING.BLOOM_RADIUS,
        ARENA_3D_TUNING.BLOOM_THRESHOLD,
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
      bloomEnabled = true;
    } catch {
      composer = null;
      composerRT = null;
      bloomPass = null;
      bloomEnabled = false;
    }
  }

  let viewW = 800;
  let viewH = 400;

  function handleResize(): void {
    if (disposed) return;
    const parent = canvas.parentElement;
    viewW = Math.max(1, Math.floor(parent?.clientWidth || canvas.clientWidth || 800));
    viewH = Math.max(1, Math.floor(parent?.clientHeight || canvas.clientHeight || 400));
    const aspect = viewW / viewH;
    isMobile = viewW < 640;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(viewW, viewH, false);
    camera.aspect = aspect;
    camera.fov = aspect < 1.35 ? ARENA_3D_TUNING.FOV_MOBILE : ARENA_3D_TUNING.FOV_DESKTOP;
    camera.updateProjectionMatrix();
    setupComposer(viewW, viewH);
  }

  const ro = new ResizeObserver(handleResize);
  if (canvas.parentElement) ro.observe(canvas.parentElement);
  handleResize();

  // Animation & Combat State
  const timer = new THREE.Timer();
  timer.connect(document);

  let simTime = 0;
  let hitstopRemaining = 0;
  let trauma = 0;
  let fovPunch = 0;
  let heroAtkTimer = 0;
  let heroAtkKind: ArenaAttackKind = "hit";
  let bossDropProgress = 0;
  let shardCursor = 0;
  let missShake = 0;

  // Scratch math objects (ZERO per-frame heap allocations!)
  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpStart = new THREE.Vector3();
  const tmpEnd = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();

  function spawnShards(x: number, y: number, z: number, count: number, colorHex: number): void {
    shardMat.color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const s = shards[shardCursor];
      shardCursor = (shardCursor + 1) % shards.length;
      const a = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 6.8;
      s.active = true;
      s.life = 0;
      s.maxLife = 0.42 + Math.random() * 0.36;
      s.px = x;
      s.py = y;
      s.pz = z;
      s.vx = Math.cos(a) * spd;
      s.vy = 2.8 + Math.random() * 5.2;
      s.vz = Math.sin(a) * spd;
      s.rx = Math.random() * Math.PI;
      s.ry = Math.random() * Math.PI;
      s.vrx = (Math.random() - 0.5) * 14;
      s.vry = (Math.random() - 0.5) * 14;
      s.scale = 0.65 + Math.random() * 1.15;
    }
  }

  function spawnBeam(
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    radius: number,
    colorHex: number,
    duration: number,
  ): void {
    const slot = beams.find((b) => !b.active) ?? beams[0];
    tmpStart.set(sx, sy, sz);
    tmpEnd.set(ex, ey, ez);
    const len = Math.max(0.2, tmpStart.distanceTo(tmpEnd));
    tmpMid.copy(tmpStart).add(tmpEnd).multiplyScalar(0.5);
    slot.mesh.position.copy(tmpMid);
    slot.mesh.lookAt(tmpEnd);
    slot.mesh.scale.set(radius, radius, len);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 1;
    slot.mesh.visible = true;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.baseRadius = radius;
  }

  function spawnSlash(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    tiltX: number,
    duration: number,
    spinSpeed = 5.0,
  ): void {
    const slot = slashes.find((s) => !s.active) ?? slashes[0];
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(tiltX, Math.random() * Math.PI, (Math.random() - 0.5) * 0.6);
    slot.mesh.scale.setScalar(startScale);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 1;
    slot.mesh.visible = true;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.spinSpeed = spinSpeed;
  }

  function spawnRing(x: number, z: number, colorHex: number, endScale: number, duration: number): void {
    const slot = rings.find((r) => !r.active) ?? rings[0];
    slot.mesh.position.set(x, 0.12, z);
    slot.mesh.scale.setScalar(0.8);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.95;
    slot.mesh.visible = true;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = duration;
    slot.endScale = endScale;
  }

  function spawnMissile(tx: number, ty: number, tz: number, side: number): void {
    const slot = missiles.find((m) => !m.active) ?? missiles[0];
    slot.p0.set(heroRig.root.position.x + side * 0.55, 2.25, heroRig.root.position.z + 0.1);
    slot.p1.set(heroRig.root.position.x + side * (2.6 + Math.random() * 1.4), 4.6 + Math.random() * 1.2, -0.5);
    slot.p2.set(tx, ty, tz);
    slot.mesh.visible = true;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.28 + Math.random() * 0.1;
  }

  function applySkin(nextSkin: ArenaSkin): void {
    skin = nextSkin;
    const p = SKIN_PALETTES[skin];
    sky.mat.uniforms.uTop.value.setHex(p.skyTop);
    sky.mat.uniforms.uMid.value.setHex(p.skyMid);
    sky.mat.uniforms.uHorizon.value.setHex(p.skyHorizon);
    fog.color.setHex(p.fog);
    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    keyLight.color.setHex(p.keyColor);
    rimLight.color.setHex(p.rimColor);
    rimGlowMat.emissive.setHex(p.accentColor);
    pillarTrimMat.emissive.setHex(p.ringColor);
    enemyShellMat.color.setHex(p.enemyShell);
    enemyCoreMat.emissive.setHex(p.enemyCore);
    moteMat.color.setHex(p.heroGlow);
    shardMat.color.setHex(p.heroGlow);
    floorMat.map = floorTexCache[skin] ?? null;
    floorMat.roughness = skin === "mecha" ? 0.56 : 0.72;
    floorMat.metalness = skin === "mecha" ? 0.42 : 0.14;
    floorMat.needsUpdate = true;

    scene.remove(heroRig.root);
    disposeObjectTree(heroRig.root);
    heroRig = skin === "mecha" ? buildMechaHero() : buildFantasyHero();
    heroRig.root.position.set(-0.2, 0, 2.3);
    heroRig.root.rotation.y = 0.08;
    scene.add(heroRig.root);

    scene.remove(bossRig.root);
    disposeObjectTree(bossRig.root);
    bossRig = buildBoss(skin);
    bossRig.root.position.set(0.2, bossActive ? 3.1 : 12.0, -5.2);
    bossRig.root.visible = bossActive;
    scene.add(bossRig.root);
  }

  function knockbackEnemies(count: number, power: number, burstColor: number): EnemyUnit[] {
    const alive = enemies.filter((e) => e.state === "alive");
    alive.sort((a, b) => a.radius - b.radius);
    const targets = alive.slice(0, Math.min(count, alive.length));
    const hx = heroRig.root.position.x;
    const hz = heroRig.root.position.z;
    for (const e of targets) {
      tmpDir.set(e.px - hx, 0, e.pz - hz);
      if (tmpDir.lengthSq() < 0.01) tmpDir.set(Math.random() - 0.5, 0, -1);
      tmpDir.normalize();
      e.state = "knockback";
      e.timer = 0.48 + Math.random() * 0.25;
      e.vx = tmpDir.x * power * (0.85 + Math.random() * 0.35);
      e.vy = 4.2 + Math.random() * 4.4;
      e.vz = tmpDir.z * power * (0.85 + Math.random() * 0.35);
      e.spinX = (Math.random() - 0.5) * 18;
      e.spinY = (Math.random() - 0.5) * 18;
      spawnShards(e.px, e.py, e.pz, 4, burstColor);
    }
    return targets;
  }

  function triggerAttack(kind: ArenaAttackKind): void {
    const p = SKIN_PALETTES[skin];
    heroAtkKind = kind;
    heroAtkTimer = kind === "ult" ? 0.85 : kind === "crit" ? 0.42 : 0.24;

    const hx = heroRig.root.position.x;
    const hz = heroRig.root.position.z;

    if (kind === "ult") {
      hitstopRemaining = reducedMotion ? 0 : ARENA_3D_TUNING.HITSTOP_ULT_MS / 1000;
      trauma = reducedMotion ? 0.1 : 1.0;
      fovPunch = reducedMotion ? 0 : 7.5;
      flashLight.color.setHex(p.ultColor);
      flashLight.intensity = 18;
      flashLight.position.set(hx, 3.2, -1.0);

      const blasted = knockbackEnemies(ARENA_3D_TUNING.ENEMY_COUNT, 18.5, p.ultColor);
      spawnRing(hx, hz, p.ultColor, 13.5, 0.65);
      spawnRing(0.2, -4.8, p.ringColor, 11.5, 0.72);
      if (skin === "mecha") {
        // Hyper Unibeam blast straight through the arena & Boss!
        spawnBeam(hx, 1.9, hz - 0.4, 0.2, 2.7, -14.0, 0.78, 0x7ceeff, 0.68);
        spawnBeam(hx, 1.9, hz - 0.4, 0.2, 2.7, -14.0, 0.34, 0xffffff, 0.62);
        for (let i = 0; i < 6; i++) {
          const target = blasted[i % Math.max(1, blasted.length)];
          if (target) spawnMissile(target.px, target.py, target.pz, i % 2 === 0 ? -1 : 1);
        }
      } else {
        // Sky Meteor Pillar + 360° Sakura-Gold Slash Vortex!
        spawnBeam(0.2, 13.0, -4.2, 0.2, 0.0, -4.2, 1.1, 0xf472b6, 0.75);
        spawnBeam(0.2, 13.0, -4.2, 0.2, 0.0, -4.2, 0.48, 0xfef08a, 0.68);
        spawnSlash(hx, 1.5, hz - 1.2, 0xffa6d8, 1.0, 5.2, Math.PI * 0.46, 0.56, 9.0);
        spawnSlash(hx, 1.8, hz - 1.2, 0xfde047, 1.0, 4.6, -Math.PI * 0.42, 0.52, -8.0);
      }
      spawnShards(0.2, 2.4, -4.8, 36, p.ultColor);
      return;
    }

    if (kind === "crit") {
      hitstopRemaining = reducedMotion ? 0 : ARENA_3D_TUNING.HITSTOP_CRIT_MS / 1000;
      trauma = reducedMotion ? 0.06 : 0.62;
      fovPunch = reducedMotion ? 0 : 4.0;
      flashLight.color.setHex(p.heroGlow);
      flashLight.intensity = 10.5;
      flashLight.position.set(hx, 2.2, hz - 2.0);

      const blasted = knockbackEnemies(12, 13.0, p.heroGlow);
      spawnRing(hx, hz, p.heroGlow, 7.6, 0.42);
      if (skin === "mecha") {
        // Dual repulsor beams + shoulder micro-missile salvo
        const t0 = blasted[0] ?? { px: 0, py: 1.5, pz: -4.2 };
        spawnBeam(hx - 0.55, 1.55, hz - 0.3, t0.px, t0.py, t0.pz, 0.2, 0x38e8ff, 0.32);
        spawnBeam(hx + 0.55, 1.55, hz - 0.3, t0.px + 0.8, t0.py + 0.2, t0.pz, 0.2, 0x38e8ff, 0.32);
        for (let i = 0; i < Math.min(4, blasted.length); i++) {
          spawnMissile(blasted[i].px, blasted[i].py, blasted[i].pz, i % 2 === 0 ? -1 : 1);
        }
      } else {
        // Wide golden-emerald crescent sword slashes
        spawnSlash(hx, 1.45, hz - 1.4, 0xfde047, 0.8, 3.1, Math.PI * 0.48, 0.34, 7.2);
        spawnSlash(hx, 1.65, hz - 1.4, 0x34d399, 0.6, 2.7, -Math.PI * 0.38, 0.3, -6.5);
      }
      return;
    }

    // Standard hit
    trauma = reducedMotion ? 0 : 0.26;
    fovPunch = reducedMotion ? 0 : 1.5;
    flashLight.color.setHex(p.accentColor);
    flashLight.intensity = 6.0;
    flashLight.position.set(hx, 2.0, hz - 1.5);
    const blasted = knockbackEnemies(4, 9.2, p.accentColor);
    const tgt = blasted[0] ?? { px: 0, py: 1.4, pz: -3.5 };
    if (skin === "mecha") {
      spawnBeam(hx + 0.52, 1.48, hz - 0.35, tgt.px, tgt.py, tgt.pz, 0.12, 0x38e8ff, 0.22);
    } else {
      spawnSlash(hx, 1.42, hz - 1.4, 0xfef08a, 0.65, 2.15, Math.PI * 0.44, 0.26, 6.0);
    }
    spawnRing(tgt.px, tgt.pz, p.accentColor, 2.8, 0.28);
  }

  function triggerMiss(): void {
    trauma = reducedMotion ? 0 : 0.42;
    missShake = 0.28;
    flashLight.color.setHex(0xff3355);
    flashLight.intensity = 6.0;
    flashLight.position.set(heroRig.root.position.x, 2.0, heroRig.root.position.z);
  }

  // Main render loop (single requestAnimationFrame via setAnimationLoop)
  renderer.setAnimationLoop((timestamp: number) => {
    if (disposed) return;
    timer.update(timestamp);
    const rawDt = Math.min(0.05, Math.max(0.0001, timer.getDelta()));

    // Keep camera framing responsive even during brief hitstop
    trauma = Math.max(0, trauma - rawDt * ARENA_3D_TUNING.TRAUMA_DECAY);
    fovPunch = Math.max(0, fovPunch - rawDt * 18);
    missShake = Math.max(0, missShake - rawDt);
    flashLight.intensity = Math.max(0, flashLight.intensity - rawDt * 28);

    const effectiveDt = paused || document.hidden
      ? 0
      : hitstopRemaining > 0
        ? rawDt * 0.12
        : rawDt;
    if (hitstopRemaining > 0 && !paused && !document.hidden) {
      hitstopRemaining = Math.max(0, hitstopRemaining - rawDt);
    }
    simTime += effectiveDt;

    // Camera composition (pulls back cleanly when Boss looms!)
    const aspect = viewW / viewH;
    const narrowBoost = aspect < 1.35 ? 2.4 : 0;
    const bossPull = bossActive ? 2.1 : 0;
    baseCamPos.set(
      2.65 + (bossActive ? 0.55 : 0),
      4.85 + bossPull * 0.55 + narrowBoost * 0.45,
      9.4 + bossPull + narrowBoost,
    );
    baseLookAt.set(0, bossActive ? 1.95 : 1.3, bossActive ? -1.9 : -0.9);
    curCamPos.lerp(baseCamPos, Math.min(1, rawDt * 4.5));
    curLookAt.lerp(baseLookAt, Math.min(1, rawDt * 4.5));

    const shakeAmt = trauma * trauma * (reducedMotion ? 0.08 : 0.42);
    camera.position.set(
      curCamPos.x + (Math.random() - 0.5) * shakeAmt,
      curCamPos.y + (Math.random() - 0.5) * shakeAmt,
      curCamPos.z,
    );
    camera.lookAt(curLookAt);
    const targetFov = (aspect < 1.35 ? ARENA_3D_TUNING.FOV_MOBILE : ARENA_3D_TUNING.FOV_DESKTOP) + fovPunch;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    // Rotate atmospheric sky ring
    skyRing.rotation.z += effectiveDt * 0.12;

    // Hero idle + attack animation
    if (heroAtkTimer > 0) {
      heroAtkTimer = Math.max(0, heroAtkTimer - effectiveDt);
      const kick = Math.sin((heroAtkTimer / (heroAtkKind === "ult" ? 0.85 : 0.35)) * Math.PI);
      heroRig.body.position.y = (skin === "mecha" ? 0.42 : 0) + kick * (heroAtkKind === "ult" ? 0.85 : 0.18);
      heroRig.rightArm.rotation.x = -0.35 - kick * 1.15;
      heroRig.leftArm.rotation.x = heroAtkKind === "ult" ? -0.35 - kick * 1.05 : -0.2;
      if (heroRig.weaponPivot) {
        heroRig.weaponPivot.rotation.x = -0.95 - kick * 1.35;
      }
      heroRig.coreMat.emissiveIntensity = 3.0 + kick * 2.4;
    } else {
      heroRig.body.position.y = (skin === "mecha" ? 0.42 : 0) + Math.sin(simTime * 2.8) * 0.08;
      heroRig.rightArm.rotation.x = -0.35 + Math.sin(simTime * 2.2) * 0.08;
      heroRig.leftArm.rotation.x = -0.18 - Math.sin(simTime * 2.2) * 0.06;
      if (heroRig.weaponPivot) {
        heroRig.weaponPivot.rotation.x = -0.95 + Math.sin(simTime * 2.2) * 0.06;
      }
      heroRig.coreMat.emissiveIntensity = 2.9 + Math.sin(simTime * 5.0) * 0.35;
    }
    if (missShake > 0) {
      heroRig.root.position.x = -0.2 + Math.sin(simTime * 52) * 0.14;
    } else {
      heroRig.root.position.x = -0.2;
    }
    for (let i = 0; i < heroRig.thrusters.length; i++) {
      const th = heroRig.thrusters[i];
      const pulse = 0.88 + Math.sin(simTime * 22 + i * 2) * 0.18;
      th.scale.set(1, heroAtkTimer > 0 ? pulse * 1.5 : pulse, 1);
    }

    // Boss drop-in & menacing orbit
    if (bossActive) {
      bossRig.root.visible = true;
      bossDropProgress = Math.min(1, bossDropProgress + effectiveDt * 2.4);
      const easeOut = 1 - Math.pow(1 - bossDropProgress, 3);
      bossRig.root.position.y = THREE.MathUtils.lerp(12.0, 3.15, easeOut) + Math.sin(simTime * 1.8) * 0.22;
      bossRig.ringA.rotation.z += effectiveDt * 0.9;
      bossRig.ringB.rotation.z -= effectiveDt * 1.25;
      bossRig.podsGroup.rotation.y += effectiveDt * 0.85;
      const pulse = 0.35 + Math.sin(simTime * 6.5) * 0.15;
      bossRig.dangerMat.opacity = pulse;
      bossRig.dangerRing.scale.setScalar(1 + Math.sin(simTime * 4.5) * 0.06);
    } else if (bossRig.root.visible) {
      bossDropProgress = Math.max(0, bossDropProgress - effectiveDt * 3.0);
      bossRig.root.position.y = THREE.MathUtils.lerp(12.0, 3.15, bossDropProgress);
      if (bossDropProgress <= 0.01) bossRig.root.visible = false;
    }

    // Update enemy horde instances
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.state === "alive") {
        e.angle += e.orbitSpeed * effectiveDt;
        e.radius = Math.max(3.1 + (i % 3) * 0.8, e.radius - effectiveDt * 0.14);
        e.px = Math.cos(e.angle) * e.radius;
        e.pz = Math.sin(e.angle) * e.radius + 1.0;
        e.py = e.baseY + Math.sin(simTime * e.bobSpeed + e.bobPhase) * 0.22;
        e.rotY += effectiveDt * 1.2;
        tmpScale.setScalar(e.scale);
      } else if (e.state === "knockback") {
        e.timer -= effectiveDt;
        e.px += e.vx * effectiveDt;
        e.py += e.vy * effectiveDt;
        e.pz += e.vz * effectiveDt;
        e.vy -= 14.5 * effectiveDt;
        e.rotX += e.spinX * effectiveDt;
        e.rotY += e.spinY * effectiveDt;
        tmpScale.setScalar(Math.max(0.01, e.scale * Math.min(1, e.timer * 2.2)));
        if (e.timer <= 0 || e.py < -2) {
          e.state = "respawn";
          e.timer = 0.25 + Math.random() * 0.55;
        }
      } else {
        e.timer -= effectiveDt;
        tmpScale.setScalar(0.0001);
        if (e.timer <= 0) {
          resetEnemy(e, i, false);
        }
      }
      tmpPos.set(e.px, e.py, e.pz);
      tmpEuler.set(e.rotX, e.rotY, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      enemyShellMesh.setMatrixAt(i, tmpMat);
      enemyCoreMesh.setMatrixAt(i, tmpMat);
    }
    enemyShellMesh.instanceMatrix.needsUpdate = true;
    enemyCoreMesh.instanceMatrix.needsUpdate = true;

    // Ambient floating motes
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      m.angle += m.speed * effectiveDt;
      tmpPos.set(
        Math.cos(m.angle) * m.radius,
        m.y + Math.sin(simTime * 1.4 + m.phase) * 0.35,
        Math.sin(m.angle) * m.radius,
      );
      tmpEuler.set(simTime + m.phase, m.angle, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.setScalar(m.scale);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      motesMesh.setMatrixAt(i, tmpMat);
    }
    motesMesh.instanceMatrix.needsUpdate = true;

    // Pooled combat shards
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      if (!s.active) {
        tmpPos.set(0, -30, 0);
        tmpScale.setScalar(0.0001);
      } else {
        s.life += effectiveDt;
        if (s.life >= s.maxLife) {
          s.active = false;
          tmpPos.set(0, -30, 0);
          tmpScale.setScalar(0.0001);
        } else {
          s.px += s.vx * effectiveDt;
          s.py += s.vy * effectiveDt;
          s.pz += s.vz * effectiveDt;
          s.vy -= 12.5 * effectiveDt;
          s.rx += s.vrx * effectiveDt;
          s.ry += s.vry * effectiveDt;
          const k = 1 - s.life / s.maxLife;
          tmpPos.set(s.px, s.py, s.pz);
          tmpScale.setScalar(s.scale * k);
        }
      }
      tmpEuler.set(s.rx, s.ry, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      shardsMesh.setMatrixAt(i, tmpMat);
    }
    shardsMesh.instanceMatrix.needsUpdate = true;

    // Beams
    for (let i = 0; i < beams.length; i++) {
      const b = beams[i];
      if (!b.active) continue;
      b.life += effectiveDt;
      if (b.life >= b.maxLife) {
        b.active = false;
        b.mesh.visible = false;
      } else {
        const k = 1 - b.life / b.maxLife;
        b.mat.opacity = k * k;
        b.mesh.scale.x = b.baseRadius * (0.4 + k * 0.9);
        b.mesh.scale.y = b.baseRadius * (0.4 + k * 0.9);
      }
    }

    // Slashes
    for (let i = 0; i < slashes.length; i++) {
      const s = slashes[i];
      if (!s.active) continue;
      s.life += effectiveDt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const t = s.life / s.maxLife;
        const scVal = THREE.MathUtils.lerp(s.startScale, s.endScale, 1 - Math.pow(1 - t, 3));
        s.mesh.scale.setScalar(scVal);
        s.mesh.rotation.z += s.spinSpeed * effectiveDt;
        s.mat.opacity = Math.max(0, (1 - t) * 1.15);
      }
    }

    // Shockwave rings
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (!r.active) continue;
      r.life += effectiveDt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
      } else {
        const t = r.life / r.maxLife;
        const scVal = THREE.MathUtils.lerp(0.8, r.endScale, 1 - Math.pow(1 - t, 2));
        r.mesh.scale.setScalar(scVal);
        r.mat.opacity = Math.max(0, 1 - t);
      }
    }

    // Micro-missiles (quadratic Bezier arc)
    for (let i = 0; i < missiles.length; i++) {
      const m = missiles[i];
      if (!m.active) continue;
      m.life += effectiveDt;
      if (m.life >= m.maxLife) {
        m.active = false;
        m.mesh.visible = false;
        spawnShards(m.p2.x, m.p2.y, m.p2.z, 6, 0xfbbf24);
      } else {
        const t = m.life / m.maxLife;
        const u = 1 - t;
        tmpPos.set(
          u * u * m.p0.x + 2 * u * t * m.p1.x + t * t * m.p2.x,
          u * u * m.p0.y + 2 * u * t * m.p1.y + t * t * m.p2.y,
          u * u * m.p0.z + 2 * u * t * m.p1.z + t * t * m.p2.z,
        );
        const nt = Math.min(1, t + 0.05);
        const nu = 1 - nt;
        tmpDir.set(
          nu * nu * m.p0.x + 2 * nu * nt * m.p1.x + nt * nt * m.p2.x,
          nu * nu * m.p0.y + 2 * nu * nt * m.p1.y + nt * nt * m.p2.y,
          nu * nu * m.p0.z + 2 * nu * nt * m.p1.z + nt * nt * m.p2.z,
        );
        m.mesh.position.copy(tmpPos);
        m.mesh.lookAt(tmpDir);
      }
    }

    // Render frame
    renderer.info.autoReset = true;
    if (composer && bloomEnabled && !reducedMotion) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  });

  return {
    setSkin: (nextSkin) => {
      if (disposed || nextSkin === skin) return;
      applySkin(nextSkin);
    },
    setBossActive: (active) => {
      if (disposed) return;
      bossActive = active;
      if (active) {
        bossRig.root.visible = true;
        bossDropProgress = Math.max(0.05, bossDropProgress);
      }
    },
    setPaused: (p) => {
      paused = p;
    },
    setReducedMotion: (rm) => {
      reducedMotion = rm;
    },
    triggerAttack: (kind) => {
      if (disposed) return;
      triggerAttack(kind);
    },
    triggerMiss: () => {
      if (disposed) return;
      triggerMiss();
    },
    getDiagnostics: () => ({
      backend: "webgl2",
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      activeEnemies: enemies.filter((e) => e.state === "alive").length,
      bossActive,
      skin,
      bloomEnabled,
    }),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      timer.dispose();
      if (composer) composer.dispose();
      if (composerRT) composerRT.dispose();
      envRT.dispose();
      pmrem.dispose();
      sky.geo.dispose();
      sky.mat.dispose();
      disposeObjectTree(arenaGroup);
      disposeObjectTree(heroRig.root);
      disposeObjectTree(bossRig.root);
      floorTexCache.mecha?.dispose();
      floorTexCache.fantasy?.dispose();
      enemyShellGeo.dispose();
      enemyShellMat.dispose();
      enemyCoreGeo.dispose();
      enemyCoreMat.dispose();
      moteGeo.dispose();
      moteMat.dispose();
      shardGeo.dispose();
      shardMat.dispose();
      beamGeo.dispose();
      for (const b of beams) b.mat.dispose();
      slashGeo.dispose();
      for (const s of slashes) s.mat.dispose();
      shockGeo.dispose();
      for (const r of rings) r.mat.dispose();
      missileGeo.dispose();
      missileMat.dispose();
      renderer.dispose();
    },
  };
}
