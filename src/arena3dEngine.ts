// Imperative Three.js 0.188.0 3D Battle Arena controller for 蝦米無雙 3D.
// Uses CC0-1.0 sculpted, rigged, animated GLB models from KayKit & Quaternius
// with external same-origin PNG textures (strict CSP-safe, zero blob: URLs),
// RoomEnvironment IBL, selective HalfFloat HDR Bloom, SkeletonUtils clones,
// 5-beat combat VFX, DPR capping, zero per-frame allocations, and 2D fallback.

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { ArenaAttackKind, ArenaSkin, FantasyHeroClass } from "./arenaLogic";

export type { ArenaAttackKind } from "./arenaLogic";

export const ARENA_3D_TUNING = {
  ENEMY_COUNT: 9,
  ENEMY_COUNT_MOBILE: 6,
  SHARD_COUNT: 140,
  MOTE_COUNT: 42,
  BEAM_POOL: 10,
  SLASH_POOL: 6,
  RING_POOL: 6,
  MISSILE_POOL: 8,
  HITSTOP_HIT_MS: 0,
  HITSTOP_CRIT_MS: 45,
  HITSTOP_ULT_MS: 65,
  TRAUMA_DECAY: 1.9,
  FOV_DESKTOP: 46,
  FOV_MOBILE: 52,
  BLOOM_THRESHOLD: 1.4,
  BLOOM_STRENGTH_DESKTOP: 0.3,
  BLOOM_STRENGTH_MOBILE: 0.2,
  BLOOM_RADIUS: 0.28,
} as const;

export type ArenaDiagnostics = {
  backend: "webgl2" | "canvas2d";
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  activeEnemies: number;
  bossActive: boolean;
  skin: ArenaSkin;
  heroClass: FantasyHeroClass;
  zoneIndex: number;
  feverActive: boolean;
  bloomEnabled: boolean;
  modelsLoaded: boolean;
  modelError: string | null;
};

export interface ArenaEngineHandle {
  setSkin: (skin: ArenaSkin) => void;
  setHeroClass: (heroClass: FantasyHeroClass) => void;
  setBossActive: (active: boolean) => void;
  setZoneIndex: (zoneIndex: number, snap?: boolean) => void;
  setFeverActive: (active: boolean) => void;
  setEliteActive: (active: boolean) => void;
  setPaused: (paused: boolean) => void;
  setStandby: (standby: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  setDifficultyScale: (scale: number) => void;
  triggerAttack: (
    kind: ArenaAttackKind,
    combo?: number,
    opts?: { isCrit?: boolean; chargeRatio?: number; extraBurst?: boolean },
  ) => void;
  triggerBossHit: (remainingHp: number, maxHp: number, isCrit: boolean) => void;
  triggerShieldBlock: () => void;
  triggerMiss: () => void;
  getDiagnostics: () => ArenaDiagnostics;
  dispose: () => void;
}

type ActorFlashMat = {
  mat: THREE.MeshStandardMaterial;
  baseEmissiveHex: number;
  baseEmissiveIntensity: number;
};

type AnimRole = "idle" | "run" | "attack" | "crit" | "ult" | "hit" | "death" | "taunt";

type AnimRig = {
  mixer: THREE.AnimationMixer;
  root: THREE.Object3D;
  clips: Partial<Record<AnimRole, THREE.AnimationClip>>;
  activeAction: THREE.AnimationAction | null;
  activeRole: AnimRole | null;
  returnRole: AnimRole | null;
  returnTimer: number;
  playLoop: (role: AnimRole, speed?: number, startOffset?: number) => void;
  playOnce: (role: AnimRole, returnTo: AnimRole, speed?: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
};

type ModelTemplate = {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  roleClips: Partial<Record<AnimRole, THREE.AnimationClip>>;
};

type SkinAssetPack = {
  skin: ArenaSkin;
  hero: ModelTemplate;
  enemies: ModelTemplate[];
  boss: ModelTemplate;
  props: Record<string, ModelTemplate>;
};

type EnemyActor = {
  pivot: THREE.Group;
  rig: AnimRig;
  mats: ActorFlashMat[];
  hitFlash: number;
  kind: "walker" | "flying";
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
  heroGlow: number;
  ultColor: number;
  bossGlow: number;
  propLightA: number;
  propLightB: number;
};

const SKIN_PALETTES: Record<ArenaSkin, SkinPalette> = {
  mecha: {
    skyTop: 0x040918,
    skyMid: 0x0a1c3a,
    skyHorizon: 0x16345e,
    fog: 0x0b1933,
    hemiSky: 0x8bc2ff,
    hemiGround: 0x191d2e,
    keyColor: 0xfff0d6,
    rimColor: 0x38bdf8,
    accentColor: 0x22d3ee,
    ringColor: 0xf59e0b,
    heroGlow: 0x22e8ff,
    ultColor: 0x56ecff,
    bossGlow: 0xff2950,
    propLightA: 0x38bdf8,
    propLightB: 0xf59e0b,
  },
  fantasy: {
    skyTop: 0x120b1f,
    skyMid: 0x261738,
    skyHorizon: 0x452b3b,
    fog: 0x21152b,
    hemiSky: 0xd8b48e,
    hemiGround: 0x2b1e16,
    keyColor: 0xffe4b5,
    rimColor: 0xf59e0b,
    accentColor: 0xd97706,
    ringColor: 0xfbbf24,
    heroGlow: 0xfde047,
    ultColor: 0xfbbf24,
    bossGlow: 0xf97316,
    propLightA: 0xff9636,
    propLightB: 0xff7b28,
  },
};

const ZONE_PALETTES: Record<ArenaSkin, readonly SkinPalette[]> = {
  fantasy: [
    // Zone 0: 聖焰中庭 (Warm ember dungeon)
    SKIN_PALETTES.fantasy,
    // Zone 1: 秘法星殿 (Mystic violet/cyan)
    {
      skyTop: 0x0b0820,
      skyMid: 0x1f1448,
      skyHorizon: 0x3b235c,
      fog: 0x1a1238,
      hemiSky: 0xc4b5fd,
      hemiGround: 0x1e1635,
      keyColor: 0xe9d5ff,
      rimColor: 0x38bdf8,
      accentColor: 0xa855f7,
      ringColor: 0xc084fc,
      heroGlow: 0x38bdf8,
      ultColor: 0xc084fc,
      bossGlow: 0xe879f9,
      propLightA: 0xa855f7,
      propLightB: 0x38bdf8,
    },
    // Zone 2: 霜盾玄廊 (Frost cavern)
    {
      skyTop: 0x061322,
      skyMid: 0x112a45,
      skyHorizon: 0x224a68,
      fog: 0x102338,
      hemiSky: 0xbae6fd,
      hemiGround: 0x132231,
      keyColor: 0xe0f2fe,
      rimColor: 0x7dd3fc,
      accentColor: 0x0ea5e9,
      ringColor: 0x7dd3fc,
      heroGlow: 0x67e8f9,
      ultColor: 0x38bdf8,
      bossGlow: 0x06b6d4,
      propLightA: 0x38bdf8,
      propLightB: 0x93c5fd,
    },
    // Zone 3: 晨曦聖域 (Golden dawn sanctum)
    {
      skyTop: 0x1d1226,
      skyMid: 0x452233,
      skyHorizon: 0x6f3b31,
      fog: 0x321c27,
      hemiSky: 0xfde68a,
      hemiGround: 0x36201a,
      keyColor: 0xfff3c4,
      rimColor: 0xfb7185,
      accentColor: 0xf59e0b,
      ringColor: 0xfcd34d,
      heroGlow: 0xfef08a,
      ultColor: 0xfb923c,
      bossGlow: 0xf43f5e,
      propLightA: 0xfbbf24,
      propLightB: 0xfb7185,
    },
  ],
  mecha: [
    SKIN_PALETTES.mecha,
    {
      skyTop: 0x120612,
      skyMid: 0x2e1121,
      skyHorizon: 0x521e2b,
      fog: 0x241019,
      hemiSky: 0xfecaca,
      hemiGround: 0x20151c,
      keyColor: 0xffe4c4,
      rimColor: 0xf97316,
      accentColor: 0xfb923c,
      ringColor: 0xfbbf24,
      heroGlow: 0xf97316,
      ultColor: 0xfbbf24,
      bossGlow: 0xef4444,
      propLightA: 0xf97316,
      propLightB: 0xef4444,
    },
    {
      skyTop: 0x03131c,
      skyMid: 0x083344,
      skyHorizon: 0x115e59,
      fog: 0x082a34,
      hemiSky: 0x99f6e4,
      hemiGround: 0x0f2529,
      keyColor: 0xccfbf1,
      rimColor: 0x2dd4bf,
      accentColor: 0x14b8a6,
      ringColor: 0x5eead4,
      heroGlow: 0x2dd4bf,
      ultColor: 0x67e8f9,
      bossGlow: 0xf43f5e,
      propLightA: 0x2dd4bf,
      propLightB: 0x38bdf8,
    },
    {
      skyTop: 0x09061d,
      skyMid: 0x1e1b4b,
      skyHorizon: 0x312e81,
      fog: 0x17153b,
      hemiSky: 0xc7d2fe,
      hemiGround: 0x15142e,
      keyColor: 0xe0e7ff,
      rimColor: 0xf59e0b,
      accentColor: 0x818cf8,
      ringColor: 0xfcd34d,
      heroGlow: 0xfde047,
      ultColor: 0xa5b4fc,
      bossGlow: 0xf43f5e,
      propLightA: 0x818cf8,
      propLightB: 0xfbbf24,
    },
  ],
};

function zonePalette(skin: ArenaSkin, zoneIndex: number): SkinPalette {
  const list = ZONE_PALETTES[skin];
  const idx = ((Math.floor(zoneIndex) % list.length) + list.length) % list.length;
  return list[idx];
}

const HERO_HIDDEN_NODES: Record<FantasyHeroClass, Set<string>> = {
  knight: new Set([
    "1H_Sword_Offhand",
    "Rectangle_Shield",
    "Round_Shield",
    "Spike_Shield",
    "2H_Sword",
  ]),
  mage: new Set(["Spellbook", "1H_Wand"]),
  barbarian: new Set(["1H_Axe_Offhand", "Barbarian_Round_Shield", "1H_Axe", "Mug"]),
  rogue: new Set(["1H_Crossbow", "2H_Crossbow", "Throwable"]),
};

const HERO_ROLE_MAPS: Record<FantasyHeroClass, Partial<Record<AnimRole, string[]>>> = {
  knight: {
    idle: ["Idle"],
    run: ["Running_A"],
    attack: ["1H_Melee_Attack_Slice_Diagonal"],
    crit: ["1H_Melee_Attack_Slice_Horizontal"],
    ult: ["2H_Melee_Attack_Spin", "Cheer"],
    hit: ["Hit_A"],
  },
  mage: {
    idle: ["Idle"],
    run: ["Running_A"],
    attack: ["Spellcast_Shoot"],
    crit: ["Spellcast_Long", "Spellcast_Raise"],
    ult: ["Spellcast_Raise", "Cheer"],
    hit: ["Hit_A"],
  },
  barbarian: {
    idle: ["Idle"],
    run: ["Running_A"],
    attack: ["2H_Melee_Attack_Slice", "2H_Melee_Attack_Chop"],
    crit: ["2H_Melee_Attack_Spin"],
    ult: ["2H_Melee_Attack_Spin", "Cheer"],
    hit: ["Hit_A"],
  },
  rogue: {
    idle: ["Idle"],
    run: ["Running_A"],
    attack: ["Dualwield_Melee_Attack_Slice"],
    crit: ["Dualwield_Melee_Attack_Chop", "Dualwield_Melee_Attack_Stab"],
    ult: ["Dualwield_Melee_Attack_Slice", "Cheer"],
    hit: ["Hit_A"],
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
      const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, size * 0.5);
      grad.addColorStop(0, "#1e3252");
      grad.addColorStop(0.56, "#111c33");
      grad.addColorStop(1, "#0a1020");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Metallic deck paneling
      ctx.strokeStyle = "rgba(96, 165, 250, 0.22)";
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
      ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
      ctx.lineWidth = 1;
      for (let y = 16; y < size; y += 64) {
        for (let x = 16; x < size; x += 64) {
          ctx.strokeRect(x, y, 32, 32);
        }
      }

      ctx.strokeStyle = "rgba(34, 211, 238, 0.72)";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 88, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(245, 158, 11, 0.72)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 184, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(cx, cy, 224, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.strokeStyle = i % 3 === 0 ? "rgba(251, 191, 36, 0.72)" : "rgba(56, 189, 248, 0.34)";
        ctx.lineWidth = i % 3 === 0 ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 92, cy + Math.sin(a) * 92);
        ctx.lineTo(cx + Math.cos(a) * 238, cy + Math.sin(a) * 238);
        ctx.stroke();
      }
    } else {
      // Warm weathered medieval dungeon flagstone courtyard
      const grad = ctx.createRadialGradient(cx, cy, 16, cx, cy, size * 0.52);
      grad.addColorStop(0, "#5a4e50");
      grad.addColorStop(0.55, "#3d353c");
      grad.addColorStop(0.88, "#292128");
      grad.addColorStop(1, "#181217");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Stone flagstone concentric rings with worn mortar lines
      ctx.strokeStyle = "rgba(20, 14, 16, 0.65)";
      ctx.lineWidth = 3.5;
      for (const r of [56, 104, 152, 200, 242]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let ring = 0; ring < 5; ring++) {
        const r0 = ring === 0 ? 18 : 56 + (ring - 1) * 48;
        const r1 = ring === 0 ? 56 : 56 + ring * 48;
        const segs = 10 + ring * 4;
        const offset = (ring % 2) * (Math.PI / segs);
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2 + offset;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
          ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.stroke();
        }
      }
      // Subtle weathered warm stone grain & moss hints
      for (let i = 0; i < 480; i++) {
        const sx = (i * 97) % size;
        const sy = (i * 193) % size;
        ctx.fillStyle =
          i % 5 === 0
            ? "rgba(245,190,120,0.06)"
            : i % 2 === 0
              ? "rgba(255,240,220,0.04)"
              : "rgba(12,8,10,0.14)";
        ctx.fillRect(sx, sy, 3 + (i % 5), 2 + (i % 4));
      }

      // Antique warm-gold arcane summoning circle
      ctx.strokeStyle = "rgba(245, 184, 65, 0.72)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 108, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(217, 119, 6, 0.45)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 196, 0, Math.PI * 2);
      ctx.stroke();

      for (let offset = 0; offset < 2; offset++) {
        ctx.beginPath();
        for (let k = 0; k <= 3; k++) {
          const a = (k / 3) * Math.PI * 2 + (offset * Math.PI) / 3;
          const x = cx + Math.cos(a) * 104;
          const y = cy + Math.sin(a) * 104;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Outer stone wall ambient shadow ring (no sci-fi cyan!)
      const edgeGrad = ctx.createRadialGradient(cx, cy, 188, cx, cy, 256);
      edgeGrad.addColorStop(0, "rgba(0,0,0,0)");
      edgeGrad.addColorStop(1, "rgba(10,6,8,0.68)");
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, size, size);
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

function findClip(clips: THREE.AnimationClip[], patterns: string[]): THREE.AnimationClip | undefined {
  if (clips.length === 0) return undefined;
  for (const pat of patterns) {
    const low = pat.toLowerCase();
    const exact = clips.find((c) => c.name.toLowerCase() === low);
    if (exact) return exact;
  }
  for (const pat of patterns) {
    const low = pat.toLowerCase();
    const part = clips.find((c) => c.name.toLowerCase().includes(low));
    if (part) return part;
  }
  return undefined;
}

function mapRoleClips(
  animations: THREE.AnimationClip[],
  roleMap: Partial<Record<AnimRole, string[]>>,
): Partial<Record<AnimRole, THREE.AnimationClip>> {
  const out: Partial<Record<AnimRole, THREE.AnimationClip>> = {};
  for (const [role, pats] of Object.entries(roleMap) as [AnimRole, string[]][]) {
    const found = findClip(animations, pats);
    if (found) out[role] = found;
  }
  if (!out.idle && animations[0]) out.idle = animations[0];
  return out;
}

function createAnimRig(root: THREE.Object3D, clips: Partial<Record<AnimRole, THREE.AnimationClip>>): AnimRig {
  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<AnimRole, THREE.AnimationAction>();

  for (const [role, clip] of Object.entries(clips) as [AnimRole, THREE.AnimationClip | undefined][]) {
    if (!clip) continue;
    actions.set(role, mixer.clipAction(clip));
  }

  let activeAction: THREE.AnimationAction | null = null;
  let activeRole: AnimRole | null = null;
  let returnRole: AnimRole | null = null;
  let returnTimer = 0;

  function playLoop(role: AnimRole, speed = 1, startOffset = 0): void {
    const target = actions.get(role) ?? actions.get("idle");
    if (!target) return;
    if (activeAction === target && target.isRunning() && returnRole === null) {
      target.setEffectiveTimeScale(speed);
      return;
    }
    returnRole = null;
    returnTimer = 0;
    target.reset();
    target.setLoop(THREE.LoopRepeat, Infinity);
    target.clampWhenFinished = false;
    target.setEffectiveTimeScale(speed);
    target.setEffectiveWeight(1);
    if (startOffset > 0) target.time = startOffset % Math.max(0.01, target.getClip().duration);
    if (activeAction && activeAction !== target) {
      target.crossFadeFrom(activeAction, 0.12, true);
    }
    target.play();
    activeAction = target;
    activeRole = role;
  }

  function playOnce(role: AnimRole, returnTo: AnimRole, speed = 1.15): void {
    const target = actions.get(role) ?? actions.get("attack") ?? actions.get("idle");
    if (!target) return;
    target.reset();
    target.setLoop(THREE.LoopOnce, 1);
    target.clampWhenFinished = true;
    target.setEffectiveTimeScale(speed);
    target.setEffectiveWeight(1);
    if (activeAction && activeAction !== target) {
      target.crossFadeFrom(activeAction, 0.08, true);
    }
    target.play();
    activeAction = target;
    activeRole = role;
    returnRole = returnTo;
    returnTimer = Math.max(0.2, target.getClip().duration / Math.max(0.2, speed));
  }

  function update(dt: number): void {
    if (dt <= 0) return;
    mixer.update(dt);
    if (returnRole !== null) {
      returnTimer -= dt;
      if (returnTimer <= 0) {
        const next = returnRole;
        returnRole = null;
        playLoop(next);
      }
    }
  }

  function dispose(): void {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
  }

  return {
    mixer,
    root,
    clips,
    get activeAction() {
      return activeAction;
    },
    get activeRole() {
      return activeRole;
    },
    get returnRole() {
      return returnRole;
    },
    get returnTimer() {
      return returnTimer;
    },
    playLoop,
    playOnce,
    update,
    dispose,
  };
}

function stripLights(root: THREE.Object3D): void {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Light).isLight) toRemove.push(obj);
  });
  for (const l of toRemove) l.parent?.remove(l);
}

function polishMaterials(
  root: THREE.Object3D,
  opts: {
    kind:
      | "knight"
      | "minion"
      | "skelBoss"
      | "dungeonProp"
      | "cyberHero"
      | "drone"
      | "mechBoss"
      | "scifiProp";
    castShadow: boolean;
    receiveShadow?: boolean;
  },
): void {
  const visited = new Set<THREE.Material>();
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = opts.castShadow;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const rawMat of mats) {
      if (!rawMat || visited.has(rawMat)) continue;
      visited.add(rawMat);
      const mat = rawMat as THREE.MeshStandardMaterial;
      if (!mat.isMeshStandardMaterial) continue;
      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.needsUpdate = true;
      }
      const n = (mat.name || "").toLowerCase();
      if (opts.kind === "knight" || opts.kind === "dungeonProp") {
        mat.roughness = Math.max(mat.roughness ?? 0.6, 0.58);
        mat.metalness = opts.kind === "knight" ? 0.22 : 0.08;
      } else if (opts.kind === "minion" || opts.kind === "skelBoss") {
        if (n.includes("glow")) {
          const glowHex = opts.kind === "skelBoss" ? 0xff5522 : 0x38bdf8;
          mat.color.setHex(glowHex);
          mat.emissive.setHex(glowHex);
          mat.emissiveIntensity = 2.1;
          mat.roughness = 0.2;
        } else {
          mat.roughness = Math.max(mat.roughness ?? 0.65, 0.6);
          mat.metalness = 0.14;
        }
      } else if (opts.kind === "cyberHero") {
        if (n === "main") {
          mat.color.setHex(0xb91c1c);
          mat.metalness = 0.72;
          mat.roughness = 0.28;
        } else if (n === "accent") {
          mat.color.setHex(0xf59e0b);
          mat.metalness = 0.82;
          mat.roughness = 0.24;
        } else if (n === "accent_dark") {
          mat.color.setHex(0x92400e);
          mat.metalness = 0.68;
          mat.roughness = 0.34;
        } else if (n.includes("blade")) {
          mat.color.setHex(0x38bdf8);
          mat.emissive.setHex(0x22e8ff);
          mat.emissiveIntensity = 1.9;
          mat.roughness = 0.16;
          mat.metalness = 0.2;
        } else if (n === "black") {
          mat.color.setHex(0x111827);
          mat.metalness = 0.65;
          mat.roughness = 0.36;
        }
      } else if (opts.kind === "drone" || opts.kind === "mechBoss") {
        if (n === "eye" || n === "material") {
          mat.color.setHex(0xff2244);
          mat.emissive.setHex(0xff2244);
          mat.emissiveIntensity = 2.2;
          mat.roughness = 0.18;
        } else if (n === "lightgreen" && opts.kind === "mechBoss") {
          mat.color.setHex(0xff5511);
          mat.emissive.setHex(0xff5511);
          mat.emissiveIntensity = 2.1;
          mat.roughness = 0.18;
        } else if (n === "main" || n === "material.001") {
          mat.metalness = 0.58;
          mat.roughness = 0.34;
        } else if (n === "grey" || n === "lightgrey" || n === "dark") {
          mat.metalness = 0.62;
          mat.roughness = 0.38;
        }
      } else if (opts.kind === "scifiProp") {
        mat.metalness = 0.52;
        mat.roughness = 0.42;
        if (n.includes("light") || n.includes("glow") || n.includes("emission")) {
          mat.emissive.setHex(0x38bdf8);
          mat.emissiveIntensity = 1.65;
        }
      }
      mat.needsUpdate = true;
    }
  });
}

/**
 * Normalize any model (excluding hidden nodes!) so it stands squarely on y=0
 * centered on X/Z with exact world height `targetHeight`.
 */
function wrapAndGroundModel(model: THREE.Object3D, targetHeight: number, maxSpan?: number): THREE.Group {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  model.traverse((obj) => {
    // Skip descendants under any hidden node
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return;
      cur = cur.parent;
    }
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    tmpBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    box.union(tmpBox);
  });

  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  let scale = targetHeight / Math.max(0.05, size.y);
  if (maxSpan !== undefined) {
    const horiz = Math.max(0.05, size.x, size.z);
    scale = Math.min(scale, maxSpan / horiz);
  }
  model.scale.multiplyScalar(scale);
  model.position.set(
    -center.x * scale,
    -box.min.y * scale,
    -center.z * scale,
  );

  const pivot = new THREE.Group();
  pivot.add(model);
  return pivot;
}

function disposeObjectTreeUnique(obj: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) geos.add(mesh.geometry);
    const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of list) {
      mats.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) texs.add(std.map);
      if (std.normalMap) texs.add(std.normalMap);
      if (std.roughnessMap) texs.add(std.roughnessMap);
      if (std.metalnessMap) texs.add(std.metalnessMap);
      if (std.emissiveMap) texs.add(std.emissiveMap);
    }
  });
  for (const t of texs) t.dispose();
  for (const m of mats) m.dispose();
  for (const g of geos) g.dispose();
}

function disposeSkinPack(pack: SkinAssetPack): void {
  if (pack.skin !== "fantasy") disposeObjectTreeUnique(pack.hero.scene);
  for (const e of pack.enemies) disposeObjectTreeUnique(e.scene);
  disposeObjectTreeUnique(pack.boss.scene);
  for (const p of Object.values(pack.props)) disposeObjectTreeUnique(p.scene);
}

// Lightweight 2D Canvas fallback (if a device/browser cannot create a WebGL2 context).
function createCanvas2DFallback(
  canvas: HTMLCanvasElement,
  initialSkin: ArenaSkin,
  onModelsLoaded?: (loaded: boolean, error: string | null) => void,
): ArenaEngineHandle {
  const ctx = canvas.getContext("2d");
  let skin = initialSkin;
  let bossActive = false;
  let paused = false;
  let disposed = false;
  let flash = 0;
  let flashColor = "251,191,36";
  let ultFlash = 0;
  let raf = 0;
  let t = 0;
  let lastTs = performance.now();

  onModelsLoaded?.(true, null);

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

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t * 0.35;
      const rx = cx + Math.cos(a) * w * 0.34;
      const ry = cy + Math.sin(a) * h * 0.22;
      ctx.fillStyle = skin === "mecha" ? "#ff3b5c" : "#c084fc";
      ctx.beginPath();
      ctx.arc(rx, ry, Math.min(w, h) * 0.025, 0, Math.PI * 2);
      ctx.fill();
    }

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
          ? `rgba(${flashColor},${ultFlash * 0.5})`
          : `rgba(${flashColor},${flash * 0.35})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
  raf = requestAnimationFrame(draw);

  return {
    setSkin: (s) => {
      skin = s;
    },
    setHeroClass: () => undefined,
    setBossActive: (a) => {
      bossActive = a;
    },
    setZoneIndex: () => undefined,
    setFeverActive: () => undefined,
    setEliteActive: () => undefined,
    setPaused: (p) => {
      paused = p;
    },
    setStandby: () => undefined,
    setReducedMotion: () => undefined,
    setDifficultyScale: () => undefined,
    triggerAttack: (kind, _combo, opts) => {
      const charge = opts?.chargeRatio ?? 0.5;
      if (kind === "ult") {
        flashColor = "124,238,255";
        ultFlash = 1;
      } else if (kind === "arcane") {
        flashColor = "192,132,252";
        ultFlash = 0.88;
      } else if (kind === "boss-break") {
        flashColor = "251,146,60";
        flash = 0.95;
      } else if (kind === "iaido") {
        flashColor = "56,232,255";
        flash = 1;
      } else if (kind === "purify") {
        flashColor = "254,240,138";
        flash = 0.85;
      } else if (kind === "phrase-step") {
        flashColor = charge >= 0.7 ? "251,191,36" : charge >= 0.45 ? "168,85,247" : "56,189,248";
        flash = 0.4 + charge * 0.35;
      } else if (kind === "basic") {
        flashColor = "226,232,240";
        flash = opts?.isCrit ? 0.55 : 0.35;
      } else {
        flashColor = "251,191,36";
        flash = kind === "crit" || opts?.isCrit ? 0.9 : 0.6;
      }
    },
    triggerBossHit: (_rem, _max, isCrit) => {
      flashColor = "251,146,60";
      flash = isCrit ? 1 : 0.85;
    },
    triggerShieldBlock: () => {
      flashColor = "253,224,71";
      flash = 0.7;
    },
    triggerMiss: () => {
      flashColor = "244,63,94";
      flash = 0.5;
    },
    getDiagnostics: () => ({
      backend: "canvas2d",
      calls: 1,
      triangles: 0,
      geometries: 0,
      textures: 0,
      activeEnemies: 9,
      bossActive,
      skin,
      heroClass: "knight",
      zoneIndex: 0,
      feverActive: false,
      bloomEnabled: false,
      modelsLoaded: true,
      modelError: null,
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
  opts: {
    initialSkin: ArenaSkin;
    initialHeroClass?: FantasyHeroClass;
    isMobile: boolean;
    reducedMotion?: boolean;
    onModelsLoaded?: (loaded: boolean, error: string | null) => void;
  },
): ArenaEngineHandle {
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
    return createCanvas2DFallback(canvas, opts.initialSkin, opts.onModelsLoaded);
  }

  let skin: ArenaSkin = opts.initialSkin;
  let heroClass: FantasyHeroClass = opts.initialHeroClass ?? "knight";
  let isMobile = opts.isMobile;
  let difficultyScale = 1.0;
  let reducedMotion = Boolean(opts.reducedMotion);
  let paused = false;
  let needsStaticRender = true;
  let standby = false;
  let bossActive = false;
  let bossHpRatio = 1;
  let zoneIndex = 0;
  let feverActive = false;
  let eliteActive = false;
  let disposed = false;
  let modelsLoaded = false;
  let modelError: string | null = null;
  let skinRequestSeq = 0;
  let heroRequestSeq = 0;

  const activeEnemyCount = opts.isMobile
    ? ARENA_3D_TUNING.ENEMY_COUNT_MOBILE
    : ARENA_3D_TUNING.ENEMY_COUNT;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    context: gl,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const initialPalette = zonePalette(skin, zoneIndex);
  let targetPalette: SkinPalette = initialPalette;
  const targetSkyTop = new THREE.Color(initialPalette.skyTop);
  const targetSkyMid = new THREE.Color(initialPalette.skyMid);
  const targetSkyHorizon = new THREE.Color(initialPalette.skyHorizon);
  const targetFog = new THREE.Color(initialPalette.fog);
  const targetHemiSky = new THREE.Color(initialPalette.hemiSky);
  const targetHemiGround = new THREE.Color(initialPalette.hemiGround);
  const targetKeyColor = new THREE.Color(initialPalette.keyColor);
  const targetRimColor = new THREE.Color(initialPalette.rimColor);
  const targetPropA = new THREE.Color(initialPalette.propLightA);
  const targetPropB = new THREE.Color(initialPalette.propLightB);
  const targetMoteColor = new THREE.Color(skin === "fantasy" ? 0xfbbf24 : initialPalette.heroGlow);
  const targetRimEmissive = new THREE.Color(skin === "fantasy" ? 0xd97706 : initialPalette.accentColor);
  const tmpFlashWhite = new THREE.Color(0xfffbeb);

  const fog = new THREE.FogExp2(initialPalette.fog, 0.018);
  scene.fog = fog;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envSrc = new RoomEnvironment();
  const envRT = pmrem.fromScene(envSrc, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.36;
  envSrc.dispose();

  const camera = new THREE.PerspectiveCamera(
    isMobile ? ARENA_3D_TUNING.FOV_MOBILE : ARENA_3D_TUNING.FOV_DESKTOP,
    16 / 9,
    0.2,
    120,
  );
  const baseCamPos = new THREE.Vector3();
  const baseLookAt = new THREE.Vector3(0, 1.35, -0.5);
  const curCamPos = new THREE.Vector3(3.4, 4.7, 8.2);
  const curLookAt = new THREE.Vector3(0, 1.3, -1.0);

  const sky = buildSkyDome(initialPalette);
  scene.add(sky.mesh);

  // Vibrant stylized action lighting with crisp contrast
  const hemiLight = new THREE.HemisphereLight(initialPalette.hemiSky, initialPalette.hemiGround, 0.56);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(initialPalette.keyColor, 1.65);
  keyLight.position.set(8, 13, 9);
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

  const rimLight = new THREE.DirectionalLight(initialPalette.rimColor, 1.35);
  rimLight.position.set(-8, 6, -11);
  scene.add(rimLight);

  const flashLight = new THREE.PointLight(initialPalette.heroGlow, 0, 22, 1.35);
  flashLight.position.set(0, 2.4, 0);
  scene.add(flashLight);

  const propLightA = new THREE.PointLight(initialPalette.propLightA, 12, 18, 1.4);
  propLightA.position.set(-6.5, 2.8, -5.0);
  scene.add(propLightA);

  const propLightB = new THREE.PointLight(initialPalette.propLightB, 12, 18, 1.4);
  propLightB.position.set(6.5, 2.8, -5.0);
  scene.add(propLightB);

  // Arena Floor Platform (shared across skins, texture swapped)
  const floorTexCache: Partial<Record<ArenaSkin, THREE.CanvasTexture>> = {
    mecha: createArenaFloorTexture("mecha"),
    fantasy: createArenaFloorTexture("fantasy"),
  };
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTexCache[skin],
    roughness: skin === "mecha" ? 0.48 : 0.84,
    metalness: skin === "mecha" ? 0.42 : 0.08,
  });
  const baseArenaGroup = new THREE.Group();
  const floorGeo = new THREE.CylinderGeometry(11.6, 12.4, 0.8, 48);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -0.4;
  floorMesh.receiveShadow = true;
  baseArenaGroup.add(floorMesh);

  const rimGlowMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: initialPalette.accentColor,
    emissiveIntensity: 1.55,
    roughness: 0.25,
  });
  const rimRingGeo = new THREE.TorusGeometry(11.35, 0.08, 8, 64);
  const rimRing = new THREE.Mesh(rimRingGeo, rimGlowMat);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.04;
  baseArenaGroup.add(rimRing);

  const skyRingGeo = new THREE.TorusGeometry(14.5, 0.06, 6, 48);
  const skyRing = new THREE.Mesh(skyRingGeo, rimGlowMat);
  skyRing.position.y = 6.8;
  skyRing.rotation.x = Math.PI * 0.46;
  baseArenaGroup.add(skyRing);
  scene.add(baseArenaGroup);

  // Active skin's mounted GLB scene root (hero + boss + enemies + modular props)
  const skinRootGroup = new THREE.Group();
  scene.add(skinRootGroup);

  // Local materials & geometries created exclusively for the active skin's VFX decorations
  const torchFlameGeo = new THREE.SphereGeometry(0.11, 8, 8);
  const torchFlameMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });

  // Hero Fever Awakening aura ring (visible only during feverActive)
  const feverAuraGeo = new THREE.RingGeometry(0.95, 1.38, 32);
  feverAuraGeo.rotateX(-Math.PI / 2);
  const feverAuraMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const feverAuraMesh = new THREE.Mesh(feverAuraGeo, feverAuraMat);
  feverAuraMesh.position.set(-0.15, 0.08, 2.0);
  feverAuraMesh.visible = false;
  scene.add(feverAuraMesh);

  // Elite target marker aura (visible only on raid elite wave when boss is inactive)
  const eliteAuraGeo = new THREE.RingGeometry(0.75, 1.08, 28);
  eliteAuraGeo.rotateX(-Math.PI / 2);
  const eliteAuraMat = new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const eliteAuraMesh = new THREE.Mesh(eliteAuraGeo, eliteAuraMat);
  eliteAuraMesh.position.set(0, 0.09, -3.5);
  eliteAuraMesh.visible = false;
  scene.add(eliteAuraMesh);

  // Soft 1-draw-call radial contact shadows under enemies (replaces costly shadow-pass draws)
  const csCanvas = document.createElement("canvas");
  csCanvas.width = 64;
  csCanvas.height = 64;
  const csCtx = csCanvas.getContext("2d");
  if (csCtx) {
    const g = csCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, "rgba(0, 0, 0, 0.52)");
    g.addColorStop(0.55, "rgba(0, 0, 0, 0.24)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    csCtx.fillStyle = g;
    csCtx.fillRect(0, 0, 64, 64);
  }
  const contactShadowTex = new THREE.CanvasTexture(csCanvas);
  const contactShadowGeo = new THREE.PlaneGeometry(1.35, 1.35);
  contactShadowGeo.rotateX(-Math.PI / 2);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
  });
  const contactShadowMesh = new THREE.InstancedMesh(contactShadowGeo, contactShadowMat, activeEnemyCount);
  contactShadowMesh.frustumCulled = false;
  scene.add(contactShadowMesh);

  const bossRingGeo = new THREE.RingGeometry(1.9, 2.35, 40);
  bossRingGeo.rotateX(-Math.PI / 2);
  const bossRingMat = new THREE.MeshBasicMaterial({
    color: initialPalette.bossGlow,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const bossHaloGeo = new THREE.TorusGeometry(2.1, 0.065, 8, 36);
  const bossHaloMat = new THREE.MeshBasicMaterial({
    color: initialPalette.bossGlow,
    transparent: true,
    opacity: 0.65,
  });

  // Ambient floating motes
  const moteGeo = new THREE.OctahedronGeometry(0.07, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: initialPalette.heroGlow,
    transparent: true,
    opacity: 0.68,
  });
  const motesMesh = new THREE.InstancedMesh(moteGeo, moteMat, ARENA_3D_TUNING.MOTE_COUNT);
  const motes: MoteUnit[] = [];
  for (let i = 0; i < ARENA_3D_TUNING.MOTE_COUNT; i++) {
    motes.push({
      angle: Math.random() * Math.PI * 2,
      radius: 3.5 + Math.random() * 9.5,
      y: 0.8 + Math.random() * 6.0,
      speed: 0.08 + Math.random() * 0.14,
      phase: Math.random() * Math.PI * 2,
      scale: 0.5 + Math.random() * 1.1,
    });
  }
  scene.add(motesMesh);

  // Shards Pool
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

  // Pooled arching micro-missiles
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

  // GLB Asset Loader & Cache
  const gltfLoader = new GLTFLoader();
  const packCache = new Map<ArenaSkin, Promise<SkinAssetPack>>();
  const loadedPacks: SkinAssetPack[] = [];

  async function loadTemplate(
    url: string,
    polishKind: Parameters<typeof polishMaterials>[1]["kind"],
    roleMap: Partial<Record<AnimRole, string[]>>,
    optsExtra?: { castShadow?: boolean; hideNodes?: Set<string> },
  ): Promise<ModelTemplate> {
    const gltf = await gltfLoader.loadAsync(url);
    stripLights(gltf.scene);
    if (optsExtra?.hideNodes) {
      gltf.scene.traverse((obj) => {
        if (optsExtra.hideNodes?.has(obj.name)) {
          obj.visible = false;
        }
      });
    }
    polishMaterials(gltf.scene, {
      kind: polishKind,
      castShadow: optsExtra?.castShadow ?? true,
    });
    const roleClips = mapRoleClips(gltf.animations || [], roleMap);
    return { scene: gltf.scene, animations: gltf.animations || [], roleClips };
  }

  const heroTemplateCache = new Map<FantasyHeroClass, Promise<ModelTemplate>>();
  const loadedHeroTemplates: ModelTemplate[] = [];

  function loadFantasyHero(cls: FantasyHeroClass): Promise<ModelTemplate> {
    const existing = heroTemplateCache.get(cls);
    if (existing) return existing;
    const url = `./models/fantasy/${cls}.glb`;
    const p = loadTemplate(url, "knight", HERO_ROLE_MAPS[cls], {
      castShadow: true,
      hideNodes: HERO_HIDDEN_NODES[cls],
    }).then((tpl) => {
      if (disposed) {
        disposeObjectTreeUnique(tpl.scene);
      } else {
        loadedHeroTemplates.push(tpl);
      }
      return tpl;
    });
    heroTemplateCache.set(cls, p);
    return p;
  }

  function loadSkinPack(targetSkin: ArenaSkin): Promise<SkinAssetPack> {
    const existing = packCache.get(targetSkin);
    if (existing) return existing;

    const promise = (async (): Promise<SkinAssetPack> => {
      let pack: SkinAssetPack;
      if (targetSkin === "fantasy") {
        const [
          hero,
          minion,
          skelRogue,
          skelMage,
          boss,
          bossBlade,
          bossShield,
          pillar,
          wall,
          torch,
          banner,
          bannerRed,
          chest,
          barrel,
          rubble,
        ] = await Promise.all([
          loadFantasyHero(heroClass),
          loadTemplate(
            "./models/fantasy/skeleton_minion.glb",
            "minion",
            {
              idle: ["Idle"],
              run: ["Running_A"],
              attack: ["1H_Melee_Attack_Slice_Diagonal"],
              hit: ["Hit_A"],
              death: ["Death_A"],
            },
            { castShadow: false },
          ),
          loadTemplate(
            "./models/fantasy/skeleton_rogue.glb",
            "minion",
            {
              idle: ["Idle"],
              run: ["Running_A"],
              attack: ["1H_Melee_Attack_Slice_Diagonal"],
              hit: ["Hit_A"],
              death: ["Death_A"],
            },
            { castShadow: false },
          ),
          loadTemplate(
            "./models/fantasy/skeleton_mage.glb",
            "minion",
            {
              idle: ["Idle"],
              run: ["Running_A"],
              attack: ["Spellcast_Shoot"],
              hit: ["Hit_A"],
              death: ["Death_A"],
            },
            { castShadow: false },
          ),
          loadTemplate(
            "./models/fantasy/skeleton_boss.glb",
            "skelBoss",
            {
              idle: ["Idle_Combat", "Idle"],
              taunt: ["Taunt"],
              attack: ["2H_Melee_Attack_Spin"],
              hit: ["Hit_A"],
              death: ["Death_A"],
            },
            { castShadow: true },
          ),
          loadTemplate("./models/fantasy/skeleton_blade.glb", "skelBoss", {}, { castShadow: true }),
          loadTemplate("./models/fantasy/skeleton_shield.glb", "skelBoss", {}, { castShadow: true }),
          loadTemplate("./models/fantasy/pillar_decorated.glb", "dungeonProp", {}, { castShadow: false }),
          loadTemplate("./models/fantasy/wall_arched.glb", "dungeonProp", {}, { castShadow: false }),
          loadTemplate("./models/fantasy/torch_lit.glb", "dungeonProp", {}, { castShadow: false }),
          loadTemplate("./models/fantasy/banner_shield_blue.glb", "dungeonProp", {}, { castShadow: false }),
          loadTemplate("./models/fantasy/banner_red.glb", "dungeonProp", {}, { castShadow: false }),
          loadTemplate("./models/fantasy/chest_gold.glb", "dungeonProp", {}, { castShadow: false }),
          loadTemplate("./models/fantasy/barrel_decorated.glb", "dungeonProp", {}, { castShadow: false }),
          loadTemplate("./models/fantasy/rubble_large.glb", "dungeonProp", {}, { castShadow: false }),
        ]);
        pack = {
          skin: "fantasy",
          hero,
          enemies: [minion, skelRogue, skelMage],
          boss,
          props: { pillar, wall, torch, banner, bannerRed, chest, barrel, rubble, bossBlade, bossShield },
        };
      } else {
        const [hero, walker, flying, boss, column, streetLight, turret, teleporter] = await Promise.all([
          loadTemplate(
            "./models/mecha/cyber_hero.glb",
            "cyberHero",
            {
              idle: ["CharacterArmature|Idle_Sword", "Idle_Sword"],
              run: ["CharacterArmature|Run", "Run"],
              attack: ["CharacterArmature|Sword_Slash", "Sword_Slash"],
              crit: ["CharacterArmature|Gun_Shoot", "Gun_Shoot"],
              ult: ["CharacterArmature|Idle_Gun_Shoot", "CharacterArmature|Kick_Right", "CharacterArmature|Sword_Slash"],
              hit: ["CharacterArmature|HitRecieve", "HitRecieve"],
            },
            { castShadow: true },
          ),
          loadTemplate(
            "./models/mecha/drone_walker.glb",
            "drone",
            {
              idle: ["CharacterArmature|Idle", "Idle"],
              run: ["CharacterArmature|Run", "Walk"],
              attack: ["CharacterArmature|Shoot", "Attack"],
              hit: ["CharacterArmature|Death", "Death"],
              death: ["CharacterArmature|Death", "Death"],
            },
            { castShadow: false },
          ),
          loadTemplate(
            "./models/mecha/drone_flying.glb",
            "drone",
            {
              idle: ["CharacterArmature|Idle", "Idle"],
              run: ["CharacterArmature|Run", "Walk", "Idle"],
              attack: ["CharacterArmature|Shoot", "Attack"],
              hit: ["CharacterArmature|Dead", "Dead"],
              death: ["CharacterArmature|Dead", "Dead"],
            },
            { castShadow: false },
          ),
          loadTemplate(
            "./models/mecha/mech_boss.glb",
            "mechBoss",
            {
              idle: ["CharacterArmature|Idle", "Idle"],
              taunt: ["CharacterArmature|Attack.001", "CharacterArmature|Jump"],
              attack: ["CharacterArmature|Shoot", "CharacterArmature|Attack"],
              death: ["CharacterArmature|Death", "Death"],
            },
            { castShadow: true },
          ),
          loadTemplate("./models/mecha/scifi_column.glb", "scifiProp", {}, { castShadow: false }),
          loadTemplate("./models/mecha/street_light.glb", "scifiProp", {}, { castShadow: false }),
          loadTemplate("./models/mecha/turret_cannon.glb", "scifiProp", {}, { castShadow: false }),
          loadTemplate("./models/mecha/teleporter.glb", "scifiProp", {}, { castShadow: false }),
        ]);
        pack = {
          skin: "mecha",
          hero,
          enemies: [walker, flying],
          boss,
          props: { column, streetLight, turret, teleporter },
        };
      }
      if (disposed) {
        disposeSkinPack(pack);
      } else {
        loadedPacks.push(pack);
      }
      return pack;
    })();

    packCache.set(targetSkin, promise);
    return promise;
  }

  // Active actors state
  const HERO_BASE_X = -0.15;
  const HERO_BASE_Z = 2.0;
  const BOSS_BASE_X = 0.15;
  const BOSS_BASE_Z = -4.2;

  let heroPivot: THREE.Group | null = null;
  let heroRig: AnimRig | null = null;
  let heroFacingTarget = Math.PI * 0.86;
  let bossPivot: THREE.Group | null = null;
  let bossRig: AnimRig | null = null;
  let bossDangerRing: THREE.Mesh | null = null;
  let bossHaloRing: THREE.Mesh | null = null;
  let bossMats: ActorFlashMat[] = [];
  let bossHitFlash = 0;
  let mountedActorMaterials: THREE.MeshStandardMaterial[] = [];
  let enemies: EnemyActor[] = [];

  function cloneActorMaterials(root: THREE.Object3D): ActorFlashMat[] {
    const out: ActorFlashMat[] = [];
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const processOne = (m: THREE.Material): THREE.Material => {
        if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const cloned = (m as THREE.MeshStandardMaterial).clone();
          mountedActorMaterials.push(cloned);
          out.push({
            mat: cloned,
            baseEmissiveHex: cloned.emissive.getHex(),
            baseEmissiveIntensity: cloned.emissiveIntensity,
          });
          return cloned;
        }
        return m;
      };
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(processOne);
      } else {
        mesh.material = processOne(mesh.material);
      }
    });
    return out;
  }

  function applyActorHitFlash(mats: ActorFlashMat[], amount: number): void {
    const k = Math.max(0, Math.min(1, amount));
    for (let i = 0; i < mats.length; i++) {
      const item = mats[i];
      if (k <= 0.001) {
        item.mat.emissive.setHex(item.baseEmissiveHex);
        item.mat.emissiveIntensity = item.baseEmissiveIntensity;
      } else {
        item.mat.emissive.setHex(item.baseEmissiveHex).lerp(tmpFlashWhite, k);
        item.mat.emissiveIntensity = THREE.MathUtils.lerp(item.baseEmissiveIntensity, 2.2, k);
      }
    }
  }

  function clearMountedSkin(): void {
    heroRig?.dispose();
    heroRig = null;
    heroPivot = null;
    bossRig?.dispose();
    bossRig = null;
    bossPivot = null;
    bossDangerRing = null;
    bossHaloRing = null;
    bossMats = [];
    bossHitFlash = 0;
    for (const e of enemies) e.rig.dispose();
    enemies = [];
    for (const m of mountedActorMaterials) m.dispose();
    mountedActorMaterials = [];
    // Free Three.js skeleton boneTextures created by SkeletonUtils.clone()
    skinRootGroup.traverse((obj) => {
      const sk = obj as THREE.SkinnedMesh;
      if (sk.isSkinnedMesh && sk.skeleton) {
        sk.skeleton.dispose();
      }
    });
    while (skinRootGroup.children.length > 0) {
      skinRootGroup.remove(skinRootGroup.children[0]);
    }
  }

  function resetEnemy(e: EnemyActor, idx: number, initial: boolean): void {
    const t = enemies.length <= 1 ? 0.5 : idx / (enemies.length - 1);
    e.angle = -Math.PI * 0.86 + t * Math.PI * 0.72;
    e.radius = initial
      ? 3.3 + (idx % 3) * 1.15 + Math.random() * 0.45
      : 7.4 + Math.random() * 1.3;
    e.baseY = e.kind === "flying" ? 1.15 + Math.random() * 0.65 : 0;
    e.bobPhase = Math.random() * Math.PI * 2;
    e.bobSpeed = 2.0 + Math.random() * 1.4;
    e.orbitSpeed = (Math.random() > 0.5 ? 1 : -1) * (0.04 + Math.random() * 0.06);
    e.scale = 0.92 + Math.random() * 0.16;
    e.state = "alive";
    e.hitFlash = 0;
    applyActorHitFlash(e.mats, 0);
    e.vx = 0;
    e.vy = 0;
    e.vz = 0;
    e.px = Math.cos(e.angle) * e.radius;
    e.pz = Math.sin(e.angle) * e.radius + 0.1;
    e.py = e.baseY;
    e.spinX = 0;
    e.spinY = 0;
    e.rotX = 0;
    e.rotY = Math.atan2(HERO_BASE_X - e.px, HERO_BASE_Z - e.pz);
    e.timer = 0;
    e.pivot.visible = true;
    e.pivot.position.set(e.px, e.py, e.pz);
    e.pivot.rotation.set(0, e.rotY, 0);
    e.pivot.scale.setScalar(e.scale);
    e.rig.playLoop("run", 0.95 + Math.random() * 0.25, Math.random() * 1.2);
  }

  function updateZoneTargets(nextSkin: ArenaSkin, nextZone: number, snap: boolean): void {
    const p = zonePalette(nextSkin, nextZone);
    targetPalette = p;
    targetSkyTop.setHex(p.skyTop);
    targetSkyMid.setHex(p.skyMid);
    targetSkyHorizon.setHex(p.skyHorizon);
    targetFog.setHex(p.fog);
    targetHemiSky.setHex(p.hemiSky);
    targetHemiGround.setHex(p.hemiGround);
    targetKeyColor.setHex(p.keyColor);
    targetRimColor.setHex(p.rimColor);
    targetPropA.setHex(p.propLightA);
    targetPropB.setHex(p.propLightB);
    targetMoteColor.setHex(nextSkin === "fantasy" && nextZone === 0 ? 0xfbbf24 : p.heroGlow);
    targetRimEmissive.setHex(nextSkin === "fantasy" ? p.accentColor : p.accentColor);
    torchFlameMat.color.setHex(nextSkin === "fantasy" ? p.propLightA : p.heroGlow);
    if (snap) {
      sky.mat.uniforms.uTop.value.copy(targetSkyTop);
      sky.mat.uniforms.uMid.value.copy(targetSkyMid);
      sky.mat.uniforms.uHorizon.value.copy(targetSkyHorizon);
      fog.color.copy(targetFog);
      hemiLight.color.copy(targetHemiSky);
      hemiLight.groundColor.copy(targetHemiGround);
      keyLight.color.copy(targetKeyColor);
      rimLight.color.copy(targetRimColor);
      propLightA.color.copy(targetPropA);
      propLightB.color.copy(targetPropB);
      moteMat.color.copy(targetMoteColor);
      rimGlowMat.emissive.copy(targetRimEmissive);
    }
  }

  function applyPalette(nextSkin: ArenaSkin): void {
    const p = zonePalette(nextSkin, zoneIndex);
    updateZoneTargets(nextSkin, zoneIndex, true);
    skyRing.visible = nextSkin === "mecha";
    if (nextSkin === "fantasy") {
      rimGlowMat.color.setHex(0x3b2f2a);
      rimGlowMat.emissiveIntensity = 0.45;
      rimGlowMat.roughness = 0.65;
    } else {
      rimGlowMat.color.setHex(0x0f172a);
      rimGlowMat.emissiveIntensity = 1.55;
      rimGlowMat.roughness = 0.25;
    }
    rimGlowMat.needsUpdate = true;
    shardMat.color.setHex(p.heroGlow);
    bossRingMat.color.setHex(p.bossGlow);
    bossHaloMat.color.setHex(p.bossGlow);
    floorMat.map = floorTexCache[nextSkin] ?? null;
    floorMat.roughness = nextSkin === "mecha" ? 0.48 : 0.88;
    floorMat.metalness = nextSkin === "mecha" ? 0.42 : 0.06;
    floorMat.needsUpdate = true;
  }

  function swapHeroModel(template: ModelTemplate, playFlourish = false): void {
    heroRig?.dispose();
    heroRig = null;
    if (heroPivot) {
      heroPivot.traverse((obj) => {
        const sk = obj as THREE.SkinnedMesh;
        if (sk.isSkinnedMesh && sk.skeleton) sk.skeleton.dispose();
      });
      skinRootGroup.remove(heroPivot);
      heroPivot = null;
    }
    const heroClone = cloneSkinned(template.scene);
    heroPivot = wrapAndGroundModel(heroClone, 2.15, 2.45);
    heroPivot.position.set(HERO_BASE_X, 0, HERO_BASE_Z);
    heroFacingTarget = Math.PI * 0.82;
    heroPivot.rotation.y = heroFacingTarget;
    skinRootGroup.add(heroPivot);
    heroRig = createAnimRig(heroClone, template.roleClips);
    if (playFlourish) {
      heroRig.playOnce("crit", "idle", 1.25);
    } else {
      heroRig.playLoop("idle");
    }
  }

  function mountSkinPack(pack: SkinAssetPack, activeHeroTemplate?: ModelTemplate): void {
    clearMountedSkin();
    applyPalette(pack.skin);

    // 1. Modular 3D Props
    if (pack.skin === "fantasy") {
      // Rear Gothic arched colonnade
      const archAngles = [-Math.PI * 0.82, -Math.PI * 0.62, -Math.PI * 0.38, -Math.PI * 0.18];
      for (const a of archAngles) {
        const w = wrapAndGroundModel(pack.props.wall.scene.clone(true), 4.6);
        const x = Math.cos(a) * 10.6;
        const z = Math.sin(a) * 10.6;
        w.position.set(x, 0, z);
        w.rotation.y = Math.atan2(-x, -z);
        skinRootGroup.add(w);
      }
      // 6 Decorated Stone Pillars
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const p = wrapAndGroundModel(pack.props.pillar.scene.clone(true), 4.2);
        const x = Math.cos(a) * 9.8;
        const z = Math.sin(a) * 9.8;
        p.position.set(x, 0, z);
        p.rotation.y = Math.atan2(-x, -z);
        skinRootGroup.add(p);
      }
      // 6 Lit Torches with batched glowing flame InstancedMesh (1 draw call)
      const flames = new THREE.InstancedMesh(torchFlameGeo, torchFlameMat, 6);
      const flameMat4 = new THREE.Matrix4();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const x = Math.cos(a) * 8.6;
        const z = Math.sin(a) * 8.6;
        const t = wrapAndGroundModel(pack.props.torch.scene.clone(true), 1.85);
        t.position.set(x, 0, z);
        skinRootGroup.add(t);
        flameMat4.makeTranslation(x, 1.86, z);
        flames.setMatrixAt(i, flameMat4);
      }
      flames.instanceMatrix.needsUpdate = true;
      skinRootGroup.add(flames);
      // 4 alternating blue/red banners grounded cleanly between the rear arches
      const bannerAngles = [-Math.PI * 0.72, -Math.PI * 0.54, -Math.PI * 0.46, -Math.PI * 0.28];
      bannerAngles.forEach((a, idx) => {
        const src = idx % 2 === 1 && pack.props.bannerRed ? pack.props.bannerRed : pack.props.banner;
        const b = wrapAndGroundModel(src.scene.clone(true), 3.1, 2.2);
        const x = Math.cos(a) * 9.35;
        const z = Math.sin(a) * 9.35;
        b.position.set(x, 0, z);
        b.rotation.y = Math.atan2(-x, -z);
        skinRootGroup.add(b);
      });
      // 2 Gold Chests flanking the rear dungeon alcove
      if (pack.props.chest) {
        for (const [cx, cz] of [[-5.6, -6.2], [5.6, -6.2]]) {
          const ch = wrapAndGroundModel(pack.props.chest.scene.clone(true), 1.15, 1.6);
          ch.position.set(cx, 0, cz);
          ch.rotation.y = Math.atan2(-cx, 2.0 - cz);
          skinRootGroup.add(ch);
        }
      }
      // 2 Decorated Barrels on sides
      if (pack.props.barrel) {
        for (const [bx, bz, ry] of [[-7.5, -2.0, 0.3], [7.5, -2.0, -0.5]]) {
          const ba = wrapAndGroundModel(pack.props.barrel.scene.clone(true), 1.35, 1.45);
          ba.position.set(bx, 0, bz);
          ba.rotation.y = ry;
          skinRootGroup.add(ba);
        }
      }
      // 2 Rubble piles
      for (const [rx, rz, ry] of [
        [-6.8, -5.0, 0.4],
        [6.8, -5.0, 1.9],
      ]) {
        const r = wrapAndGroundModel(pack.props.rubble.scene.clone(true), 0.95, 1.7);
        r.position.set(rx, 0, rz);
        r.rotation.y = ry;
        skinRootGroup.add(r);
      }
    } else {
      // 6 Sci-Fi Columns
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const c = wrapAndGroundModel(pack.props.column.scene.clone(true), 4.3);
        const x = Math.cos(a) * 10.1;
        const z = Math.sin(a) * 10.1;
        c.position.set(x, 0, z);
        c.rotation.y = Math.atan2(-x, -z);
        skinRootGroup.add(c);
      }
      // 4 Street Lights
      for (const a of [-Math.PI * 0.78, -Math.PI * 0.56, -Math.PI * 0.44, -Math.PI * 0.22]) {
        const l = wrapAndGroundModel(pack.props.streetLight.scene.clone(true), 4.4);
        const x = Math.cos(a) * 9.4;
        const z = Math.sin(a) * 9.4;
        l.position.set(x, 0, z);
        l.rotation.y = Math.atan2(-x, -z);
        skinRootGroup.add(l);
      }
      // 2 Turret Cannons flanking the outer back rim
      for (const side of [-1, 1]) {
        const tu = wrapAndGroundModel(pack.props.turret.scene.clone(true), 1.5, 1.9);
        tu.position.set(side * 6.4, 0, -5.4);
        tu.rotation.y = Math.atan2(HERO_BASE_X - side * 6.4, HERO_BASE_Z + 5.4);
        skinRootGroup.add(tu);
      }
      // Wide flat Teleporter pad under Boss position
      const pad = wrapAndGroundModel(pack.props.teleporter.scene.clone(true), 1.0, 3.6);
      pad.scale.y *= 0.42;
      pad.position.set(BOSS_BASE_X, 0, BOSS_BASE_Z);
      skinRootGroup.add(pad);
    }

    // 2. Sculpted Hero Rig
    swapHeroModel(activeHeroTemplate ?? pack.hero, false);

    // 3. Sculpted Grounded Boss Rig (with armed hand slots for Skeleton Warlord!)
    const bossClone = cloneSkinned(pack.boss.scene);
    if (pack.skin === "fantasy") {
      const slotR = bossClone.getObjectByName("handslot.r");
      const slotL = bossClone.getObjectByName("handslot.l");
      if (slotR && pack.props.bossBlade) {
        const blade = pack.props.bossBlade.scene.clone(true);
        blade.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.castShadow = true;
        });
        slotR.add(blade);
      }
      if (slotL && pack.props.bossShield) {
        const shield = pack.props.bossShield.scene.clone(true);
        shield.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.castShadow = true;
        });
        slotL.add(shield);
      }
    }
    bossPivot = wrapAndGroundModel(bossClone, pack.skin === "mecha" ? 3.25 : 3.35, 3.7);
    bossPivot.position.set(BOSS_BASE_X, bossActive ? 0 : 9.0, BOSS_BASE_Z);
    bossPivot.rotation.y = Math.atan2(HERO_BASE_X - BOSS_BASE_X, HERO_BASE_Z - BOSS_BASE_Z);
    bossPivot.visible = bossActive;

    bossDangerRing = new THREE.Mesh(bossRingGeo, bossRingMat);
    bossDangerRing.position.y = 0.08;
    bossPivot.add(bossDangerRing);

    bossHaloRing = new THREE.Mesh(bossHaloGeo, bossHaloMat);
    bossHaloRing.position.set(0, pack.skin === "mecha" ? 1.85 : 1.75, -0.35);
    bossPivot.add(bossHaloRing);

    bossMats = cloneActorMaterials(bossClone);
    skinRootGroup.add(bossPivot);
    bossRig = createAnimRig(bossClone, pack.boss.roleClips);
    bossRig.playLoop("idle");

    // 4. Sculpted Animated Enemy Horde (Skeleton Minion / Rogue / Mage variety in Fantasy!)
    enemies = [];
    const fantasyMix = [0, 1, 2, 0, 1, 2, 0, 0, 1];
    for (let i = 0; i < activeEnemyCount; i++) {
      const isFlying = pack.skin === "mecha" && i % 2 === 1;
      let tpl: ModelTemplate;
      if (pack.skin === "fantasy") {
        const idx = fantasyMix[i % fantasyMix.length];
        tpl = pack.enemies[idx] ?? pack.enemies[0];
      } else {
        tpl = isFlying && pack.enemies[1] ? pack.enemies[1] : pack.enemies[0];
      }
      const eClone = cloneSkinned(tpl.scene);
      const eMats = cloneActorMaterials(eClone);
      const ePivot = wrapAndGroundModel(
        eClone,
        pack.skin === "fantasy" ? 1.52 : isFlying ? 1.3 : 1.45,
        pack.skin === "fantasy" ? 1.7 : isFlying ? 1.65 : 1.55,
      );
      skinRootGroup.add(ePivot);
      const eRig = createAnimRig(eClone, tpl.roleClips);
      const unit: EnemyActor = {
        pivot: ePivot,
        rig: eRig,
        mats: eMats,
        hitFlash: 0,
        kind: isFlying ? "flying" : "walker",
        angle: 0,
        radius: 5,
        baseY: isFlying ? 1.4 : 0,
        bobPhase: 0,
        bobSpeed: 2,
        orbitSpeed: 0.05,
        scale: 1,
        state: "alive",
        vx: 0,
        vy: 0,
        vz: 0,
        px: 0,
        py: 0,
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
  }

  function requestHeroClass(nextHero: FantasyHeroClass): void {
    heroClass = nextHero;
    if (skin !== "fantasy") return;
    const mySeq = ++heroRequestSeq;
    loadFantasyHero(nextHero)
      .then((tpl) => {
        if (disposed || skin !== "fantasy" || mySeq !== heroRequestSeq) return;
        swapHeroModel(tpl, true);
        needsStaticRender = true;
      })
      .catch(() => {
        /* keep current hero if load fails */
      });
  }

  function requestSkinLoad(targetSkin: ArenaSkin): void {
    skin = targetSkin;
    const mySeq = ++skinRequestSeq;
    modelsLoaded = false;
    modelError = null;
    opts.onModelsLoaded?.(false, null);
    applyPalette(targetSkin);
    needsStaticRender = true;

    const heroPromise =
      targetSkin === "fantasy" ? loadFantasyHero(heroClass) : Promise.resolve(undefined);

    Promise.all([loadSkinPack(targetSkin), heroPromise])
      .then(([pack, heroTpl]) => {
        if (disposed || mySeq !== skinRequestSeq) return;
        mountSkinPack(pack, heroTpl);
        modelsLoaded = true;
        modelError = null;
        needsStaticRender = true;
        opts.onModelsLoaded?.(true, null);
      })
      .catch((err) => {
        if (disposed || mySeq !== skinRequestSeq) return;
        modelError = err instanceof Error ? err.message : String(err);
        modelsLoaded = true;
        needsStaticRender = true;
        opts.onModelsLoaded?.(true, modelError);
      });
  }

  // Selective HDR Bloom composer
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
    needsStaticRender = true;
  }

  const ro = new ResizeObserver(handleResize);
  if (canvas.parentElement) ro.observe(canvas.parentElement);
  handleResize();

  // Trigger initial GLB load
  requestSkinLoad(skin);

  // Animation & Combat State
  const timer = new THREE.Timer();
  timer.connect(document);

  let simTime = 0;
  let hitstopRemaining = 0;
  let trauma = 0;
  let fovPunch = 0;
  let heroAtkTimer = 0;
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
    slot.p0.set(HERO_BASE_X + side * 0.55, 2.05, HERO_BASE_Z + 0.1);
    slot.p1.set(HERO_BASE_X + side * (2.4 + Math.random() * 1.3), 4.2 + Math.random() * 1.0, -0.5);
    slot.p2.set(tx, ty, tz);
    slot.mesh.visible = true;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.28 + Math.random() * 0.1;
  }

  function knockbackEnemies(count: number, power: number, burstColor: number): EnemyActor[] {
    const alive = enemies.filter((e) => e.state === "alive");
    alive.sort((a, b) => a.radius - b.radius);
    const targets = alive.slice(0, Math.min(count, alive.length));
    for (const e of targets) {
      tmpDir.set(e.px - HERO_BASE_X, 0, e.pz - HERO_BASE_Z);
      if (tmpDir.lengthSq() < 0.01) tmpDir.set(Math.random() - 0.5, 0, -1);
      tmpDir.normalize();
      e.state = "knockback";
      e.timer = 0.58 + Math.random() * 0.24;
      e.vx = tmpDir.x * power * (0.85 + Math.random() * 0.35);
      e.vy = 3.8 + Math.random() * 3.8;
      e.vz = tmpDir.z * power * (0.85 + Math.random() * 0.35);
      e.spinX = (Math.random() - 0.5) * 10;
      e.spinY = (Math.random() - 0.5) * 10;
      e.hitFlash = 0.14;
      applyActorHitFlash(e.mats, 1);
      e.rig.playOnce("death", "idle", 1.5);
      spawnShards(e.px, e.py + 0.9, e.pz, 6, burstColor);
    }
    return targets;
  }

  function triggerBossHit(remainingHp: number, maxHp: number, isCrit: boolean): void {
    const p = zonePalette(skin, zoneIndex);
    bossHpRatio = Math.max(0, Math.min(1, remainingHp / Math.max(1, maxHp)));
    const hx = HERO_BASE_X;
    const hz = HERO_BASE_Z;
    heroAtkTimer = 0.58;
    hitstopRemaining = reducedMotion ? 0 : 0.044;
    trauma = reducedMotion ? 0.08 : isCrit ? 0.72 : 0.56;
    fovPunch = reducedMotion ? 0 : isCrit ? 4.8 : 3.6;
    const burstColor = bossHpRatio <= 0.35 ? 0xfef08a : isCrit ? 0xfb923c : p.bossGlow;
    flashLight.color.setHex(burstColor);
    flashLight.intensity = 14.5;
    flashLight.position.set(BOSS_BASE_X, 2.2, BOSS_BASE_Z + 0.5);
    heroRig?.playOnce("crit", "idle", 1.38);
    heroFacingTarget = Math.atan2(BOSS_BASE_X - hx, BOSS_BASE_Z - hz);
    bossRig?.playOnce("hit", "idle", 1.25);
    bossHitFlash = 0.18;
    applyActorHitFlash(bossMats, 1);
    spawnBeam(hx, 1.45, hz - 0.35, BOSS_BASE_X, 1.9, BOSS_BASE_Z, isCrit ? 0.28 : 0.18, burstColor, 0.36);
    spawnSlash(BOSS_BASE_X, 1.75, BOSS_BASE_Z + 0.4, burstColor, 0.85, 3.25, Math.PI * 0.38, 0.38, 10.5);
    spawnSlash(BOSS_BASE_X, 1.9, BOSS_BASE_Z + 0.4, 0xffffff, 0.65, 2.4, -Math.PI * 0.38, 0.32, -10.5);
    spawnRing(BOSS_BASE_X, BOSS_BASE_Z, burstColor, 6.8, 0.46);
    spawnShards(BOSS_BASE_X, 1.85, BOSS_BASE_Z, 22, burstColor);
    knockbackEnemies(2, 9.5, burstColor);
  }

  function triggerShieldBlock(): void {
    trauma = reducedMotion ? 0 : 0.2;
    flashLight.color.setHex(0xfde047);
    flashLight.intensity = 9.0;
    flashLight.position.set(HERO_BASE_X, 2.0, HERO_BASE_Z);
    heroRig?.playOnce("taunt", "idle", 1.4);
    spawnRing(HERO_BASE_X, HERO_BASE_Z, 0xfde047, 4.4, 0.44);
    spawnRing(HERO_BASE_X, HERO_BASE_Z, 0x38bdf8, 3.2, 0.38);
    spawnShards(HERO_BASE_X, 1.35, HERO_BASE_Z, 12, 0xfef08a);
  }

  function triggerAttack(
    kind: ArenaAttackKind,
    opts?: { isCrit?: boolean; chargeRatio?: number; extraBurst?: boolean },
  ): void {
    const p = zonePalette(skin, zoneIndex);
    const isCrit = Boolean(opts?.isCrit || kind === "crit");
    const extraBurst = Boolean(opts?.extraBurst);
    const charge = Math.max(0.15, Math.min(1, opts?.chargeRatio ?? 0.5));
    const resolvedKind = kind === "crit" || kind === "hit" ? "heavy" : kind;
    if (resolvedKind === "boss-break") {
      triggerBossHit(Math.max(1, Math.round(bossHpRatio * 3)), 3, isCrit);
      return;
    }
    heroAtkTimer =
      resolvedKind === "ult"
        ? 0.85
        : resolvedKind === "arcane"
          ? 0.72
          : resolvedKind === "iaido"
            ? 0.46
            : resolvedKind === "purify"
              ? 0.4
              : resolvedKind === "basic"
                ? 0.19
                : resolvedKind === "phrase-step"
                  ? 0.24
                  : isCrit
                    ? 0.42
                    : 0.26;

    const hx = HERO_BASE_X;
    const hz = HERO_BASE_Z;

    if (extraBurst) {
      missileMat.color.setHex(heroClass === "rogue" ? 0x6ee7b7 : 0xc084fc);
      spawnRing(hx, hz, heroClass === "rogue" ? 0x34d399 : 0xc084fc, 7.2, 0.44);
      const alive = enemies.filter((e) => e.state === "alive");
      for (let i = 0; i < Math.min(2, alive.length); i++) {
        spawnMissile(alive[i].px, alive[i].py + 0.9, alive[i].pz, i % 2 === 0 ? -1 : 1);
      }
    }

    const fantasyAccent =
      heroClass === "mage"
        ? 0xa855f7
        : heroClass === "barbarian"
          ? 0xf97316
          : heroClass === "rogue"
            ? 0x34d399
            : 0xfde047;
    const fantasySecondary =
      heroClass === "mage"
        ? 0x38bdf8
        : heroClass === "barbarian"
          ? 0xef4444
          : heroClass === "rogue"
            ? 0xa7f3d0
            : 0xfef08a;

    if (resolvedKind === "ult") {
      hitstopRemaining = reducedMotion ? 0 : ARENA_3D_TUNING.HITSTOP_ULT_MS / 1000;
      trauma = reducedMotion ? 0.1 : 1.0;
      fovPunch = reducedMotion ? 0 : 7.0;
      flashLight.color.setHex(skin === "fantasy" ? fantasyAccent : p.ultColor);
      flashLight.intensity = 18;
      flashLight.position.set(hx, 3.0, -1.0);
      heroRig?.playOnce("ult", "idle", 1.25);
      heroFacingTarget = Math.atan2(BOSS_BASE_X - hx, BOSS_BASE_Z - hz);

      const blasted = knockbackEnemies(enemies.length, 16.5, skin === "fantasy" ? fantasyAccent : p.ultColor);
      spawnRing(hx, hz, skin === "fantasy" ? fantasyAccent : p.ultColor, 12.5, 0.65);
      spawnRing(BOSS_BASE_X, BOSS_BASE_Z, skin === "fantasy" ? fantasySecondary : p.ringColor, 10.5, 0.72);
      if (skin === "mecha") {
        missileMat.color.setHex(0xfde047);
        spawnBeam(hx, 1.55, hz - 0.4, BOSS_BASE_X, 2.2, -12.0, 0.68, 0x7ceeff, 0.68);
        spawnBeam(hx, 1.55, hz - 0.4, BOSS_BASE_X, 2.2, -12.0, 0.3, 0xffffff, 0.62);
        for (let i = 0; i < 6; i++) {
          const target = blasted[i % Math.max(1, blasted.length)];
          if (target) spawnMissile(target.px, target.py + 0.9, target.pz, i % 2 === 0 ? -1 : 1);
        }
      } else if (heroClass === "mage") {
        missileMat.color.setHex(0xc084fc);
        spawnBeam(BOSS_BASE_X - 1.2, 12.0, BOSS_BASE_Z + 0.4, BOSS_BASE_X - 1.2, 0.0, BOSS_BASE_Z + 0.4, 0.85, 0xc084fc, 0.75);
        spawnBeam(BOSS_BASE_X + 1.2, 12.0, BOSS_BASE_Z - 0.4, BOSS_BASE_X + 1.2, 0.0, BOSS_BASE_Z - 0.4, 0.85, 0x38bdf8, 0.75);
        for (let i = 0; i < 6; i++) {
          const target = blasted[i % Math.max(1, blasted.length)];
          if (target) spawnMissile(target.px, target.py + 0.9, target.pz, i % 2 === 0 ? -1 : 1);
        }
      } else if (heroClass === "barbarian") {
        spawnBeam(BOSS_BASE_X - 1.0, 10.5, BOSS_BASE_Z, BOSS_BASE_X - 1.0, 0.0, BOSS_BASE_Z, 0.92, 0xf97316, 0.72);
        spawnBeam(BOSS_BASE_X + 1.0, 10.5, BOSS_BASE_Z, BOSS_BASE_X + 1.0, 0.0, BOSS_BASE_Z, 0.78, 0xef4444, 0.72);
        spawnSlash(hx, 1.35, hz - 2.0, 0xf97316, 1.1, 4.9, Math.PI * 0.48, 0.56, 11.0);
        spawnSlash(hx, 1.55, hz - 2.0, 0xef4444, 0.95, 4.5, -Math.PI * 0.46, 0.52, -10.5);
      } else if (heroClass === "rogue") {
        spawnBeam(BOSS_BASE_X, 11.0, BOSS_BASE_Z, BOSS_BASE_X, 0.0, BOSS_BASE_Z, 0.65, 0x34d399, 0.68);
        spawnSlash(hx, 1.35, hz - 2.0, 0x34d399, 0.95, 4.4, Math.PI * 0.36, 0.5, 13.0);
        spawnSlash(hx, 1.65, hz - 2.0, 0xa7f3d0, 0.95, 4.2, -Math.PI * 0.36, 0.5, -13.0);
        spawnSlash(BOSS_BASE_X, 1.5, BOSS_BASE_Z, 0x6ee7b7, 0.8, 3.6, Math.PI * 0.48, 0.54, 12.0);
      } else {
        // Knight: Sky Holy Pillar + golden whirlwind slashes
        spawnBeam(BOSS_BASE_X, 12.5, BOSS_BASE_Z, BOSS_BASE_X, 0.0, BOSS_BASE_Z, 0.85, 0xfde047, 0.78);
        spawnBeam(BOSS_BASE_X, 12.5, BOSS_BASE_Z, BOSS_BASE_X, 0.0, BOSS_BASE_Z, 0.34, 0xffffff, 0.7);
        spawnSlash(hx, 1.45, hz - 2.25, 0xfde047, 0.9, 4.0, Math.PI * 0.46, 0.56, 9.0);
        spawnSlash(hx, 1.7, hz - 2.25, 0xfef08a, 0.85, 3.6, -Math.PI * 0.42, 0.52, -8.0);
      }
      bossRig?.playOnce("attack", "idle", 1.1);
      spawnShards(BOSS_BASE_X, 2.1, BOSS_BASE_Z, 34, skin === "fantasy" ? fantasyAccent : p.ultColor);
      return;
    }

    if (resolvedKind === "arcane") {
      hitstopRemaining = reducedMotion ? 0 : 0.058;
      trauma = reducedMotion ? 0.08 : isCrit ? 0.95 : 0.85;
      fovPunch = reducedMotion ? 0 : isCrit ? 6.6 : 5.8;
      flashLight.color.setHex(0xc084fc);
      flashLight.intensity = 15.5;
      flashLight.position.set(hx, 2.8, -1.6);
      heroRig?.playOnce("ult", "idle", 1.3);

      const blasted = knockbackEnemies(
        Math.max(6, Math.ceil(enemies.length * 0.85)),
        15.5,
        0xc084fc,
      );
      const t0 = blasted[0] ?? { px: -1.1, py: 0.9, pz: -3.2 };
      const t1 = blasted[1] ?? { px: 1.2, py: 0.9, pz: -3.6 };
      heroFacingTarget = Math.atan2(t0.px - hx, t0.pz - hz);
      // Dual elemental star pillars + gold core
      spawnBeam(t0.px, 11.2, t0.pz, t0.px, 0.0, t0.pz, 0.68, 0xc084fc, 0.62);
      spawnBeam(t1.px, 11.2, t1.pz, t1.px, 0.0, t1.pz, 0.68, 0x38bdf8, 0.62);
      spawnBeam(t0.px, 11.2, t0.pz, t0.px, 0.0, t0.pz, 0.28, 0xfde047, 0.56);
      // Wide dual sweeping crescents + homing star missiles + dual shockwaves
      spawnSlash(hx, 1.45, hz - 2.15, 0xc084fc, 0.92, 3.9, Math.PI * 0.46, 0.48, 10.5);
      spawnSlash(hx, 1.65, hz - 2.15, 0x38bdf8, 0.82, 3.5, -Math.PI * 0.44, 0.45, -10.0);
      missileMat.color.setHex(0xfde047);
      const missileCount = Math.min(5, Math.max(4, blasted.length));
      for (let i = 0; i < missileCount; i++) {
        const tgt = blasted[i % Math.max(1, blasted.length)] ?? t0;
        spawnMissile(tgt.px, tgt.py + 0.9, tgt.pz, i % 2 === 0 ? -1 : 1);
      }
      spawnRing(hx, hz, 0xc084fc, 9.5, 0.54);
      spawnRing((t0.px + t1.px) * 0.5, (t0.pz + t1.pz) * 0.5, 0x38bdf8, 7.2, 0.58);
      spawnShards(t0.px, t0.py + 1.1, t0.pz, 26, 0xfde047);
      return;
    }

    if (resolvedKind === "iaido") {
      hitstopRemaining = reducedMotion ? 0 : 0.048;
      trauma = reducedMotion ? 0.06 : isCrit ? 0.78 : 0.62;
      fovPunch = reducedMotion ? 0 : isCrit ? 5.4 : 4.4;
      flashLight.color.setHex(0x38e8ff);
      flashLight.intensity = 13.5;
      flashLight.position.set(hx, 2.1, hz - 2.4);
      heroRig?.playOnce("crit", "idle", 1.55);

      const blasted = knockbackEnemies(
        Math.max(4, Math.floor(enemies.length * 0.65)),
        14.2,
        0x38e8ff,
      );
      const t0 = blasted[0] ?? { px: 0, py: 0.9, pz: -3.2 };
      heroFacingTarget = Math.atan2(t0.px - hx, t0.pz - hz);
      // High-speed crossed X lightning slashes + horizontal blink-cut beam
      spawnSlash(hx, 1.35, hz - 2.2, 0x38e8ff, 0.8, 2.95, Math.PI * 0.34, 0.3, 15.5);
      spawnSlash(hx, 1.5, hz - 2.2, 0xfde047, 0.8, 2.8, -Math.PI * 0.34, 0.3, -15.5);
      spawnBeam(t0.px - 4.2, 1.3, t0.pz, t0.px + 4.2, 1.45, t0.pz, 0.24, 0x38e8ff, 0.32);
      spawnBeam(t0.px - 4.2, 1.3, t0.pz, t0.px + 4.2, 1.45, t0.pz, 0.1, 0xffffff, 0.26);
      spawnRing(hx, hz, 0x38e8ff, 6.8, 0.38);
      spawnRing(t0.px, t0.pz, 0xfde047, 4.6, 0.34);
      spawnShards(t0.px, t0.py + 0.95, t0.pz, 18, 0x38e8ff);
      return;
    }

    if (resolvedKind === "purify") {
      hitstopRemaining = reducedMotion ? 0 : 0.035;
      trauma = reducedMotion ? 0.05 : isCrit ? 0.58 : 0.42;
      fovPunch = reducedMotion ? 0 : isCrit ? 3.8 : 2.6;
      flashLight.color.setHex(0xfef08a);
      flashLight.intensity = 11.5;
      flashLight.position.set(hx, 2.6, hz - 2.2);
      heroRig?.playOnce("crit", "idle", 1.28);

      const blasted = knockbackEnemies(
        Math.min(5, Math.max(4, Math.floor(enemies.length * 0.55))),
        11.5,
        0xfef08a,
      );
      const t0 = blasted[0] ?? { px: 0, py: 0.9, pz: -3.2 };
      heroFacingTarget = Math.atan2(t0.px - hx, t0.pz - hz);
      // Golden purifying pillar + expanding holy seal ring
      spawnBeam(t0.px, 10.2, t0.pz, t0.px, 0.0, t0.pz, 0.52, 0xfef08a, 0.44);
      spawnBeam(t0.px, 10.2, t0.pz, t0.px, 0.0, t0.pz, 0.2, 0xffffff, 0.4);
      spawnRing(t0.px, t0.pz, 0xfde047, 5.6, 0.42);
      spawnSlash(hx, 1.4, hz - 2.1, 0xfef08a, 0.65, 2.2, Math.PI * 0.48, 0.32, 7.0);
      spawnShards(t0.px, t0.py + 1.0, t0.pz, 16, 0xfef08a);
      return;
    }

    if (resolvedKind === "phrase-step") {
      const stepColor = charge >= 0.7 ? 0xfbbf24 : charge >= 0.45 ? 0xa855f7 : 0x38bdf8;
      trauma = reducedMotion ? 0 : 0.16 + charge * 0.16;
      fovPunch = reducedMotion ? 0 : 0.9 + charge * 1.1;
      flashLight.color.setHex(stepColor);
      flashLight.intensity = 6.5 + charge * 3.5;
      flashLight.position.set(hx, 1.9, hz - 1.2);
      heroRig?.playOnce("attack", "idle", 1.38);

      const blasted = knockbackEnemies(isCrit ? 2 : 1, 7.8, stepColor);
      const t0 = blasted[0] ?? { px: 0, py: 0.9, pz: -3.2 };
      heroFacingTarget = Math.atan2(t0.px - hx, t0.pz - hz);
      spawnRing(hx, hz, stepColor, 2.2 + charge * 2.4, 0.34);
      spawnBeam(hx + 0.18, 1.45, hz - 0.35, t0.px, t0.py + 0.9, t0.pz, 0.09 + charge * 0.06, stepColor, 0.22);
      spawnShards(t0.px, t0.py + 0.95, t0.pz, 8 + Math.round(charge * 6), stepColor);
      return;
    }

    if (resolvedKind === "basic") {
      trauma = reducedMotion ? 0 : isCrit ? 0.24 : 0.16;
      fovPunch = reducedMotion ? 0 : isCrit ? 1.4 : 0.8;
      const basicColor = skin === "fantasy" ? fantasySecondary : 0x7dd3fc;
      flashLight.color.setHex(basicColor);
      flashLight.intensity = isCrit ? 5.6 : 4.2;
      flashLight.position.set(hx, 1.8, hz - 1.4);
      heroRig?.playOnce("attack", "idle", 1.5);

      const blasted = knockbackEnemies(isCrit ? 2 : 1, 7.5, basicColor);
      const t0 = blasted[0] ?? { px: 0, py: 0.9, pz: -3.2 };
      heroFacingTarget = Math.atan2(t0.px - hx, t0.pz - hz);
      if (skin === "mecha" || heroClass === "mage") {
        spawnBeam(hx + 0.25, 1.4, hz - 0.35, t0.px, t0.py + 0.9, t0.pz, 0.08, basicColor, 0.17);
      } else {
        spawnSlash(hx, 1.32, hz - 1.9, basicColor, 0.48, 1.55, Math.PI * 0.4, 0.18, 9.5);
      }
      spawnRing(t0.px, t0.pz, basicColor, 1.9, 0.22);
      if (isCrit) spawnShards(t0.px, t0.py + 0.85, t0.pz, 6, basicColor);
      return;
    }

    // Heavy (chars track / full-code short fallback / legacy hit & crit)
    if (isCrit) {
      hitstopRemaining = reducedMotion ? 0 : 0.038;
      trauma = reducedMotion ? 0.05 : 0.52;
      fovPunch = reducedMotion ? 0 : 3.2;
      flashLight.color.setHex(skin === "fantasy" ? fantasyAccent : p.heroGlow);
      flashLight.intensity = 10.0;
      flashLight.position.set(hx, 2.2, hz - 2.0);
      heroRig?.playOnce("crit", "idle", 1.35);

      const blasted = knockbackEnemies(5, 12.0, skin === "fantasy" ? fantasyAccent : p.heroGlow);
      const t0 = blasted[0] ?? { px: 0, py: 0.9, pz: -3.2 };
      heroFacingTarget = Math.atan2(t0.px - hx, t0.pz - hz);
      spawnRing(hx, hz, skin === "fantasy" ? fantasyAccent : p.heroGlow, 5.2, 0.38);
      if (skin === "mecha") {
        missileMat.color.setHex(0xfde047);
        spawnBeam(hx - 0.35, 1.45, hz - 0.3, t0.px, t0.py + 0.9, t0.pz, 0.18, 0x38e8ff, 0.32);
        spawnBeam(hx + 0.35, 1.45, hz - 0.3, t0.px + 0.6, t0.py + 1.0, t0.pz, 0.18, 0x38e8ff, 0.32);
        for (let i = 0; i < Math.min(3, blasted.length); i++) {
          spawnMissile(blasted[i].px, blasted[i].py + 0.9, blasted[i].pz, i % 2 === 0 ? -1 : 1);
        }
      } else if (heroClass === "mage") {
        missileMat.color.setHex(0xc084fc);
        spawnBeam(hx + 0.25, 1.55, hz - 0.4, t0.px, t0.py + 0.9, t0.pz, 0.18, 0xa855f7, 0.34);
        spawnBeam(hx + 0.25, 1.55, hz - 0.4, t0.px + 0.5, t0.py + 1.1, t0.pz, 0.1, 0x38bdf8, 0.3);
        for (let i = 0; i < Math.min(3, blasted.length); i++) {
          spawnMissile(blasted[i].px, blasted[i].py + 0.9, blasted[i].pz, i % 2 === 0 ? -1 : 1);
        }
      } else if (heroClass === "barbarian") {
        spawnSlash(hx, 1.25, hz - 2.15, 0xf97316, 0.82, 2.75, Math.PI * 0.49, 0.36, 9.5);
        spawnSlash(hx, 1.45, hz - 2.15, 0xef4444, 0.68, 2.45, -Math.PI * 0.46, 0.34, -9.0);
        spawnRing(t0.px, t0.pz, 0xf97316, 4.2, 0.34);
      } else if (heroClass === "rogue") {
        spawnSlash(hx, 1.35, hz - 2.15, 0x34d399, 0.72, 2.35, Math.PI * 0.3, 0.28, 12.0);
        spawnSlash(hx, 1.5, hz - 2.15, 0xa7f3d0, 0.72, 2.35, -Math.PI * 0.3, 0.28, -12.0);
        spawnShards(t0.px, t0.py + 0.9, t0.pz, 14, 0x34d399);
      } else {
        spawnSlash(hx, 1.35, hz - 2.3, 0xfde047, 0.68, 2.25, Math.PI * 0.48, 0.34, 7.2);
        spawnSlash(hx, 1.55, hz - 2.3, 0xfef08a, 0.54, 2.0, -Math.PI * 0.38, 0.3, -6.5);
      }
      return;
    }

    hitstopRemaining = reducedMotion ? 0 : 0.016;
    trauma = reducedMotion ? 0 : 0.3;
    fovPunch = reducedMotion ? 0 : 1.8;
    const hitColor = skin === "fantasy" ? fantasyAccent : p.accentColor;
    flashLight.color.setHex(hitColor);
    flashLight.intensity = 6.8;
    flashLight.position.set(hx, 2.0, hz - 1.5);
    heroRig?.playOnce("attack", "idle", 1.35);
    const blasted = knockbackEnemies(3, 9.5, hitColor);
    const tgt = blasted[0] ?? { px: 0, py: 0.9, pz: -3.2 };
    heroFacingTarget = Math.atan2(tgt.px - hx, tgt.pz - hz);
    if (skin === "mecha") {
      spawnBeam(hx + 0.32, 1.35, hz - 0.35, tgt.px, tgt.py + 0.9, tgt.pz, 0.12, 0x38e8ff, 0.24);
    } else if (heroClass === "mage") {
      spawnBeam(hx + 0.25, 1.55, hz - 0.4, tgt.px, tgt.py + 0.9, tgt.pz, 0.14, 0xa855f7, 0.24);
    } else if (heroClass === "barbarian") {
      spawnSlash(hx, 1.3, hz - 2.0, 0xf97316, 0.74, 2.35, Math.PI * 0.46, 0.3, 7.5);
    } else if (heroClass === "rogue") {
      spawnSlash(hx, 1.35, hz - 2.0, 0x34d399, 0.62, 2.0, Math.PI * 0.32, 0.24, 10.5);
    } else {
      spawnSlash(hx, 1.35, hz - 2.1, 0xfef08a, 0.68, 2.1, Math.PI * 0.44, 0.28, 6.0);
    }
    spawnRing(tgt.px, tgt.pz, hitColor, 3.2, 0.3);
  }

  function triggerMiss(): void {
    trauma = reducedMotion ? 0 : 0.4;
    missShake = 0.28;
    flashLight.color.setHex(0xff3355);
    flashLight.intensity = 6.0;
    flashLight.position.set(HERO_BASE_X, 2.0, HERO_BASE_Z);
    heroRig?.playOnce("hit", "idle", 1.25);
  }

  // Main render loop
  renderer.setAnimationLoop((timestamp: number) => {
    if (disposed) return;
    const frozen = paused || document.hidden;
    if (
      frozen &&
      !needsStaticRender &&
      trauma <= 0.001 &&
      fovPunch <= 0.001 &&
      missShake <= 0.001 &&
      flashLight.intensity <= 0.001
    ) {
      return;
    }
    timer.update(timestamp);
    const rawDt = Math.min(0.05, Math.max(0.0001, timer.getDelta()));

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

    // Flicker torch/accent lights subtly
    const flicker = Math.sin(simTime * 11.5) * 1.4 + Math.cos(simTime * 19.0) * 0.7;
    propLightA.intensity = 12 + (skin === "fantasy" ? flicker : 0);
    propLightB.intensity = 12 - (skin === "fantasy" ? flicker * 0.8 : 0);

    // Smooth 4-zone atmospheric palette transition (zero per-frame allocations)
    const zoneLerp = Math.min(1, rawDt * 2.6);
    sky.mat.uniforms.uTop.value.lerp(targetSkyTop, zoneLerp);
    sky.mat.uniforms.uMid.value.lerp(targetSkyMid, zoneLerp);
    sky.mat.uniforms.uHorizon.value.lerp(targetSkyHorizon, zoneLerp);
    fog.color.lerp(targetFog, zoneLerp);
    hemiLight.color.lerp(targetHemiSky, zoneLerp);
    hemiLight.groundColor.lerp(targetHemiGround, zoneLerp);
    keyLight.color.lerp(targetKeyColor, zoneLerp);
    rimLight.color.lerp(targetRimColor, zoneLerp);
    propLightA.color.lerp(targetPropA, zoneLerp);
    propLightB.color.lerp(targetPropB, zoneLerp);
    moteMat.color.lerp(targetMoteColor, zoneLerp);
    rimGlowMat.emissive.lerp(targetRimEmissive, zoneLerp);

    // Fever Awakening aura under hero
    if (feverActive) {
      feverAuraMesh.visible = true;
      feverAuraMesh.position.set(HERO_BASE_X, 0.08, HERO_BASE_Z);
      const feverColor =
        skin === "mecha"
          ? 0x22e8ff
          : heroClass === "mage"
            ? 0xc084fc
            : heroClass === "barbarian"
              ? 0xf97316
              : heroClass === "rogue"
                ? 0x34d399
                : 0xfbbf24;
      feverAuraMat.color.setHex(feverColor);
      feverAuraMat.opacity = 0.56 + Math.sin(simTime * 4.2) * 0.16;
      const scVal = 1.0 + Math.sin(simTime * 3.8) * 0.08;
      feverAuraMesh.scale.setScalar(scVal);
      feverAuraMesh.rotation.z += effectiveDt * 1.4;
    } else if (feverAuraMesh.visible) {
      feverAuraMesh.visible = false;
    }

    // Closer 3/4 heroic action camera framing
    const aspect = viewW / viewH;
    const isNarrow = aspect < 1.35;
    if (isNarrow) {
      baseCamPos.set(2.1 + (bossActive ? 0.5 : 0), 4.5 + (bossActive ? 0.9 : 0), 7.8 + (bossActive ? 1.8 : 0));
      baseLookAt.set(0.0, bossActive ? 1.75 : 1.15, bossActive ? -1.4 : -0.8);
    } else if (bossActive) {
      baseCamPos.set(2.4, 5.1, 10.0);
      baseLookAt.set(0.0, 1.7, -1.5);
    } else {
      baseCamPos.set(1.9, 4.6, 8.4);
      baseLookAt.set(0.0, 1.3, -1.0);
    }
    curCamPos.lerp(baseCamPos, Math.min(1, rawDt * 4.5));
    curLookAt.lerp(baseLookAt, Math.min(1, rawDt * 4.5));

    const shakeAmt = trauma * trauma * (reducedMotion ? 0.08 : 0.42);
    camera.position.set(
      curCamPos.x + (Math.random() - 0.5) * shakeAmt,
      curCamPos.y + (Math.random() - 0.5) * shakeAmt,
      curCamPos.z,
    );
    camera.lookAt(curLookAt);
    const targetFov = (isNarrow ? ARENA_3D_TUNING.FOV_MOBILE : ARENA_3D_TUNING.FOV_DESKTOP) + fovPunch;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }

    skyRing.rotation.z += effectiveDt * 0.1;

    // Hero animation & smooth rotation
    if (heroPivot && heroRig) {
      heroRig.update(effectiveDt);
      if (heroAtkTimer > 0) heroAtkTimer = Math.max(0, heroAtkTimer - effectiveDt);
      // Smooth angle lerp back toward idle 3/4 stance if not attacking
      const goalYaw = heroAtkTimer > 0 ? heroFacingTarget : Math.PI * 0.82;
      const diff = Math.atan2(Math.sin(goalYaw - heroPivot.rotation.y), Math.cos(goalYaw - heroPivot.rotation.y));
      heroPivot.rotation.y += diff * Math.min(1, rawDt * 9);
      heroPivot.position.x = HERO_BASE_X + (missShake > 0 ? Math.sin(simTime * 52) * 0.12 : 0);
      heroPivot.position.z = HERO_BASE_Z;
    }

    // Boss drop-in & menacing animation + hit-flash + HP ring color shift
    if (bossPivot && bossRig) {
      bossRig.update(effectiveDt);
      if (bossHitFlash > 0) {
        bossHitFlash = Math.max(0, bossHitFlash - rawDt);
        applyActorHitFlash(bossMats, bossHitFlash / 0.18);
      }
      if (bossActive) {
        bossPivot.visible = true;
        const wasLow = bossDropProgress < 0.05;
        bossDropProgress = Math.min(1, bossDropProgress + effectiveDt * 2.4);
        if (wasLow) bossRig.playOnce("taunt", "idle", 1.15);
        const easeOut = 1 - Math.pow(1 - bossDropProgress, 3);
        bossPivot.position.y = THREE.MathUtils.lerp(9.0, 0.0, easeOut);
        const hpColor =
          bossHpRatio <= 0.35
            ? 0xfef08a
            : bossHpRatio <= 0.68
              ? 0xef4444
              : targetPalette.bossGlow;
        const pulseRate = bossHpRatio <= 0.35 ? 6.2 : 4.2;
        if (bossDangerRing) {
          bossRingMat.color.setHex(hpColor);
          bossDangerRing.scale.setScalar(1 + Math.sin(simTime * pulseRate) * 0.06);
          bossRingMat.opacity = 0.44 + Math.sin(simTime * (pulseRate + 1.0)) * 0.14;
        }
        if (bossHaloRing) {
          bossHaloMat.color.setHex(hpColor);
          bossHaloRing.rotation.z += effectiveDt * (bossHpRatio <= 0.35 ? 1.55 : 0.85);
        }
      } else if (bossPivot.visible) {
        bossDropProgress = Math.max(0, bossDropProgress - effectiveDt * 3.0);
        bossPivot.position.y = THREE.MathUtils.lerp(9.0, 0.0, bossDropProgress);
        if (bossDropProgress <= 0.01) bossPivot.visible = false;
      }
    }

    // Sculpted animated enemy horde + 1-draw-call soft contact shadows + hit flash + elite marker
    let closestElite: EnemyActor | null = null;
    for (let i = 0; i < activeEnemyCount; i++) {
      const e = enemies[i];
      if (!e) {
        tmpPos.set(0, -30, 0);
        tmpScale.setScalar(0.0001);
        tmpQuat.identity();
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        contactShadowMesh.setMatrixAt(i, tmpMat);
        continue;
      }
      e.rig.update(effectiveDt);
      if (e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - rawDt);
        applyActorHitFlash(e.mats, e.hitFlash / 0.14);
      }
      if (e.state === "alive") {
        if (!closestElite || e.radius < closestElite.radius) closestElite = e;
        const patrolMult = standby ? 0.3 : difficultyScale;
        e.angle += e.orbitSpeed * patrolMult * effectiveDt;
        if (e.angle < -Math.PI * 0.9) {
          e.angle = -Math.PI * 0.9;
          e.orbitSpeed = Math.abs(e.orbitSpeed);
        } else if (e.angle > -Math.PI * 0.1) {
          e.angle = -Math.PI * 0.1;
          e.orbitSpeed = -Math.abs(e.orbitSpeed);
        }
        if (!standby) {
          e.radius = Math.max(3.3 + (i % 3) * 0.95, e.radius - effectiveDt * 0.14 * difficultyScale);
        }
        e.px = Math.cos(e.angle) * e.radius;
        e.pz = Math.sin(e.angle) * e.radius + 0.1;
        e.py = e.kind === "flying" ? e.baseY + Math.sin(simTime * e.bobSpeed + e.bobPhase) * 0.2 : 0;
        e.rotX = 0;
        e.rotY = Math.atan2(HERO_BASE_X - e.px, HERO_BASE_Z - e.pz);
        e.pivot.position.set(e.px, e.py, e.pz);
        e.pivot.rotation.set(0, e.rotY, 0);
        e.pivot.scale.setScalar(e.scale);
        tmpPos.set(e.px, 0.025, e.pz);
        tmpScale.setScalar(e.kind === "flying" ? 0.72 : 1.0);
        tmpQuat.identity();
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        contactShadowMesh.setMatrixAt(i, tmpMat);
      } else if (e.state === "knockback") {
        e.timer -= effectiveDt;
        e.px += e.vx * effectiveDt;
        e.py += e.vy * effectiveDt;
        e.pz += e.vz * effectiveDt;
        e.vy -= 13.5 * effectiveDt;
        e.rotX += e.spinX * effectiveDt;
        e.rotY += e.spinY * effectiveDt;
        e.pivot.position.set(e.px, Math.max(0, e.py), e.pz);
        e.pivot.rotation.set(e.rotX, e.rotY, 0);
        e.pivot.scale.setScalar(Math.max(0.01, e.scale * Math.min(1, e.timer * 2.2)));
        tmpPos.set(0, -30, 0);
        tmpScale.setScalar(0.0001);
        tmpQuat.identity();
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        contactShadowMesh.setMatrixAt(i, tmpMat);
        if (e.timer <= 0 || e.py < -2) {
          e.state = "respawn";
          e.timer = 0.25 + Math.random() * 0.55;
          e.pivot.visible = false;
        }
      } else {
        e.timer -= effectiveDt;
        tmpPos.set(0, -30, 0);
        tmpScale.setScalar(0.0001);
        tmpQuat.identity();
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        contactShadowMesh.setMatrixAt(i, tmpMat);
        if (e.timer <= 0) {
          resetEnemy(e, i, false);
        }
      }
    }
    contactShadowMesh.instanceMatrix.needsUpdate = true;

    if (eliteActive && !bossActive && closestElite) {
      eliteAuraMesh.visible = true;
      eliteAuraMesh.position.set(closestElite.px, 0.09, closestElite.pz);
      eliteAuraMesh.scale.setScalar(1.0 + Math.sin(simTime * 5.0) * 0.09);
      eliteAuraMat.opacity = 0.62 + Math.sin(simTime * 4.6) * 0.18;
      eliteAuraMesh.rotation.z += effectiveDt * 1.8;
    } else if (eliteAuraMesh.visible) {
      eliteAuraMesh.visible = false;
    }

    // Ambient floating motes
    const moteSpeedMult = feverActive ? 1.85 : 1.0;
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      m.angle += m.speed * moteSpeedMult * effectiveDt;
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
        s.mat.opacity = Math.max(0, (1 - t) * 0.58);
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

    // Micro-missiles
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

    renderer.info.autoReset = false;
    renderer.info.reset();
    if (composer && bloomEnabled && !reducedMotion) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
    if (frozen) {
      needsStaticRender = false;
    }
  });

  return {
    setSkin: (nextSkin) => {
      if (disposed || nextSkin === skin) return;
      requestSkinLoad(nextSkin);
    },
    setHeroClass: (nextHero) => {
      if (disposed || nextHero === heroClass) return;
      requestHeroClass(nextHero);
    },
    setBossActive: (active) => {
      if (disposed) return;
      bossActive = active;
      if (active) {
        bossHpRatio = 1;
        if (bossPivot) {
          bossPivot.visible = true;
          bossDropProgress = Math.max(0.05, bossDropProgress);
        }
      }
      needsStaticRender = true;
    },
    setZoneIndex: (nextZone, snap) => {
      if (disposed) return;
      const normalized = ((Math.floor(nextZone) % 4) + 4) % 4;
      zoneIndex = normalized;
      updateZoneTargets(skin, zoneIndex, Boolean(snap));
      needsStaticRender = true;
    },
    setFeverActive: (active) => {
      if (disposed) return;
      feverActive = active;
      feverAuraMesh.visible = active;
      needsStaticRender = true;
    },
    setEliteActive: (active) => {
      if (disposed) return;
      eliteActive = active;
      if (!active) eliteAuraMesh.visible = false;
      needsStaticRender = true;
    },
    setPaused: (p) => {
      paused = p;
      needsStaticRender = true;
    },
    setStandby: (s) => {
      standby = s;
      needsStaticRender = true;
    },
    setReducedMotion: (rm) => {
      reducedMotion = rm;
      needsStaticRender = true;
    },
    setDifficultyScale: (scale) => {
      if (Number.isFinite(scale)) {
        difficultyScale = Math.max(0.7, Math.min(1.8, scale));
      }
    },
    triggerAttack: (kind, _combo, opts) => {
      if (disposed) return;
      needsStaticRender = true;
      triggerAttack(kind, opts);
    },
    triggerBossHit: (remainingHp, maxHp, isCrit) => {
      if (disposed) return;
      needsStaticRender = true;
      triggerBossHit(remainingHp, maxHp, isCrit);
    },
    triggerShieldBlock: () => {
      if (disposed) return;
      needsStaticRender = true;
      triggerShieldBlock();
    },
    triggerMiss: () => {
      if (disposed) return;
      needsStaticRender = true;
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
      heroClass,
      zoneIndex,
      feverActive,
      bloomEnabled,
      modelsLoaded,
      modelError,
    }),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      timer.dispose();
      clearMountedSkin();
      for (const pack of loadedPacks) disposeSkinPack(pack);
      loadedPacks.length = 0;
      packCache.clear();
      for (const tpl of loadedHeroTemplates) disposeObjectTreeUnique(tpl.scene);
      loadedHeroTemplates.length = 0;
      heroTemplateCache.clear();
      if (composer) composer.dispose();
      if (composerRT) composerRT.dispose();
      envRT.dispose();
      pmrem.dispose();
      sky.geo.dispose();
      sky.mat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      rimRingGeo.dispose();
      skyRingGeo.dispose();
      rimGlowMat.dispose();
      torchFlameGeo.dispose();
      torchFlameMat.dispose();
      feverAuraGeo.dispose();
      feverAuraMat.dispose();
      eliteAuraGeo.dispose();
      eliteAuraMat.dispose();
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      contactShadowTex.dispose();
      bossRingGeo.dispose();
      bossRingMat.dispose();
      bossHaloGeo.dispose();
      bossHaloMat.dispose();
      floorTexCache.mecha?.dispose();
      floorTexCache.fantasy?.dispose();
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
