import type { CSSProperties, JSX } from "react";
import type { ChestTier, EquipSlot, MobSpriteId, Rarity } from "./rpgLogic";

export function heroTierForLevel(level: number): 1 | 2 | 3 {
  if (level >= 10) return 3;
  if (level >= 5) return 2;
  return 1;
}

export function heroTitleForLevel(level: number): string {
  if (level >= 10) return "聖光勇者";
  if (level >= 5) return "秘銀騎士";
  return "見習冒險者";
}

export type PixelSpriteSpec = {
  file: string;
  frameW: number;
  frameH: number;
  frames: number;
  fps: number;
  baseScale: number;
};

const HERO_SPRITES: Record<1 | 2 | 3, { idle: PixelSpriteSpec; attack: PixelSpriteSpec }> = {
  1: {
    idle: { file: "./rpg/hero_t1.png", frameW: 36, frameH: 40, frames: 8, fps: 7, baseScale: 2.1 },
    attack: { file: "./rpg/hero_t1_atk.png", frameW: 67, frameH: 55, frames: 8, fps: 18, baseScale: 2.1 },
  },
  2: {
    idle: { file: "./rpg/hero_t2.png", frameW: 51, frameH: 46, frames: 8, fps: 7, baseScale: 2.1 },
    attack: { file: "./rpg/hero_t2_atk.png", frameW: 88, frameH: 72, frames: 8, fps: 18, baseScale: 2.1 },
  },
  3: {
    idle: { file: "./rpg/hero_t3.png", frameW: 59, frameH: 73, frames: 8, fps: 7, baseScale: 1.62 },
    attack: { file: "./rpg/hero_t3_atk.png", frameW: 98, frameH: 88, frames: 8, fps: 18, baseScale: 1.62 },
  },
};

const MONSTER_SPRITES: Record<MobSpriteId, PixelSpriteSpec> = {
  // Chapter 1: 翠綠邊境
  slime: { file: "./rpg/slime.png", frameW: 33, frameH: 28, frames: 8, fps: 7, baseScale: 2.25 },
  goblin: { file: "./rpg/goblin.png", frameW: 31, frameH: 31, frames: 8, fps: 7, baseScale: 2.2 },
  wolf: { file: "./rpg/wolf.png", frameW: 65, frameH: 36, frames: 8, fps: 8, baseScale: 2.0 },
  boss_goblin: { file: "./rpg/boss_goblin.png", frameW: 53, frameH: 49, frames: 8, fps: 7, baseScale: 2.9 },
  // Chapter 2: 迷霧幽林
  spider: { file: "./rpg/spider.png", frameW: 55, frameH: 43, frames: 8, fps: 8, baseScale: 1.95 },
  fairy: { file: "./rpg/fairy.png", frameW: 44, frameH: 55, frames: 8, fps: 7, baseScale: 1.75 },
  treant: { file: "./rpg/treant.png", frameW: 47, frameH: 40, frames: 8, fps: 6, baseScale: 2.0 },
  boss_treant: { file: "./rpg/boss_treant.png", frameW: 51, frameH: 49, frames: 8, fps: 6, baseScale: 2.9 },
  // Chapter 3: 矮人廢礦
  kobold: { file: "./rpg/kobold.png", frameW: 42, frameH: 29, frames: 8, fps: 7, baseScale: 2.2 },
  beetle: { file: "./rpg/beetle.png", frameW: 52, frameH: 38, frames: 8, fps: 8, baseScale: 2.0 },
  golem: { file: "./rpg/golem.png", frameW: 45, frameH: 45, frames: 8, fps: 6, baseScale: 2.0 },
  boss_mithril: { file: "./rpg/boss_mithril.png", frameW: 51, frameH: 38, frames: 8, fps: 6, baseScale: 3.1 },
  // Chapter 4: 灰燼火山
  ember: { file: "./rpg/ember.png", frameW: 40, frameH: 62, frames: 8, fps: 9, baseScale: 1.65 },
  imp: { file: "./rpg/imp.png", frameW: 62, frameH: 50, frames: 8, fps: 8, baseScale: 1.85 },
  drake: { file: "./rpg/drake.png", frameW: 80, frameH: 52, frames: 8, fps: 7, baseScale: 1.85 },
  boss_balrog: { file: "./rpg/boss_balrog.png", frameW: 53, frameH: 49, frames: 8, fps: 7, baseScale: 2.95 },
  // Chapter 5 & Endless Abyss
  skeleton: { file: "./rpg/skeleton.png", frameW: 42, frameH: 39, frames: 8, fps: 7, baseScale: 2.0 },
  wraith: { file: "./rpg/wraith.png", frameW: 66, frameH: 74, frames: 8, fps: 7, baseScale: 1.45 },
  lich: { file: "./rpg/lich.png", frameW: 53, frameH: 70, frames: 8, fps: 7, baseScale: 1.55 },
  boss_dragon: { file: "./rpg/boss_dragon.png", frameW: 59, frameH: 61, frames: 8, fps: 6, baseScale: 2.6 },
  boss_abyss: { file: "./rpg/boss_abyss.png", frameW: 65, frameH: 66, frames: 8, fps: 7, baseScale: 2.4 },
};

const SLASH_FX_SPRITE: PixelSpriteSpec = {
  file: "./rpg/fx_slash.png",
  frameW: 164,
  frameH: 144,
  frames: 8,
  fps: 19,
  baseScale: 0.9,
};

function stripVars(spec: PixelSpriteSpec, durSec?: number): CSSProperties {
  const w = Math.round(spec.frameW * spec.baseScale);
  const h = Math.round(spec.frameH * spec.baseScale);
  const dur = durSec ?? Number((spec.frames / Math.max(1, spec.fps)).toFixed(3));
  return {
    "--px-w": `${w}px`,
    "--px-h": `${h}px`,
    "--px-frames": spec.frames,
    "--px-dur": `${dur}s`,
  } as CSSProperties;
}

export function HeroSprite(props: {
  level?: number;
  weaponRarity?: Rarity;
  attacking?: boolean;
}): JSX.Element {
  const tier = heroTierForLevel(props.level ?? 1);
  const rarity = props.weaponRarity ?? "common";
  const spec = props.attacking ? HERO_SPRITES[tier].attack : HERO_SPRITES[tier].idle;
  const dur = props.attacking ? 0.42 : undefined;

  return (
    <div
      className={`rpg-px-actor is-hero rarity-${rarity}` + (props.attacking ? " is-atk-strip" : "")}
      style={stripVars(spec, dur)}
      data-hero-tier={tier}
    >
      <span className={`rpg-ground-shadow is-hero rarity-${rarity}`} aria-hidden="true" />
      <div className="rpg-px-clip">
        <img
          src={spec.file}
          alt=""
          draggable={false}
          decoding="async"
          className={"rpg-sprite-img rpg-px-strip" + (props.attacking ? " is-once" : "")}
        />
      </div>
    </div>
  );
}

export function MonsterSprite(props: {
  sprite: MobSpriteId;
  isBoss?: boolean;
}): JSX.Element {
  const spec = MONSTER_SPRITES[props.sprite];
  const isBoss = !!props.isBoss || props.sprite.startsWith("boss_");
  const effectiveSpec: PixelSpriteSpec = isBoss && !props.sprite.startsWith("boss_")
    ? { ...spec, baseScale: Math.min(2.75, spec.baseScale * 1.32) }
    : spec;

  return (
    <div
      className={"rpg-px-actor is-enemy" + (isBoss ? " is-boss" : "")}
      style={stripVars(effectiveSpec)}
      data-mob-sprite={props.sprite}
    >
      <span className={"rpg-ground-shadow is-enemy" + (isBoss ? " is-boss" : "")} aria-hidden="true" />
      <div className="rpg-px-clip rpg-px-flip">
        <img
          src={effectiveSpec.file}
          alt=""
          draggable={false}
          decoding="async"
          className="rpg-sprite-img rpg-px-strip"
        />
      </div>
    </div>
  );
}

export function SlashFxSprite(): JSX.Element {
  return (
    <div className="rpg-slash-fx" style={stripVars(SLASH_FX_SPRITE, 0.4)} aria-hidden="true">
      <div className="rpg-px-clip">
        <img
          src={SLASH_FX_SPRITE.file}
          alt=""
          draggable={false}
          decoding="async"
          className="rpg-px-strip is-once"
        />
      </div>
    </div>
  );
}

export function ChestIcon(props: { tier: ChestTier; size?: number }): JSX.Element {
  const size = props.size ?? 48;
  return (
    <span className={`rpg-chest-frame is-${props.tier}`} style={{ width: size, height: size }}>
      <img
        src={`./rpg/chest_${props.tier}.png`}
        width={size}
        height={size}
        alt=""
        draggable={false}
        decoding="async"
        className="rpg-chest-img"
      />
    </span>
  );
}

export function EquipIcon(props: { slot: EquipSlot; size?: number }): JSX.Element {
  const size = props.size ?? 22;
  if (props.slot === "weapon") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14.5 17.5L3 6V3h3l11.5 11.5" />
        <path d="M13 19l6-6" />
        <path d="M16 16l4 4" />
        <path d="M19 21l2-2" />
      </svg>
    );
  }
  if (props.slot === "armor") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z" />
      </svg>
    );
  }
  if (props.slot === "accessory") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="14" r="6" />
        <path d="M9 6l3-3 3 3-3 2-3-2z" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      <path d="M12 6l1.5 3 3 .5-2.2 2 .5 3L12 13l-2.8 1.5.5-3-2.2-2 3-.5z" />
    </svg>
  );
}

export function CampfireIcon(props: { size?: number }): JSX.Element {
  const size = props.size ?? 22;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3c2 3 5 5.5 5 9a5 5 0 0 1-10 0c0-2 1-4 2-5.5.5 1.5 1.5 2 2 2C11 6 11.5 4.5 12 3z" fill="#f97316" />
      <path d="M12 9c1 1.5 2.5 2.8 2.5 4.5a2.5 2.5 0 0 1-5 0c0-1.2.6-2.2 1.2-3 .2.7.7 1 1 1 0-1 .1-1.8.3-2.5z" fill="#fde047" />
      <path d="M5 19l14-2M5 17l14 2" stroke="#92400e" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
