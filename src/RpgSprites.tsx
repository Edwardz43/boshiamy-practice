import type { JSX } from "react";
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

/**
 * Maps each MobSpriteId to its HD-2D WebP asset under ./rpg/.
 * 7 monsters use dedicated bespoke art; remaining 14 temporarily reuse matching
 * HD-2D base sprites with classic JRPG palette variants until extra art is added.
 */
const MONSTER_ART_MAP: Record<MobSpriteId, { file: string; variant?: string }> = {
  // Chapter 1 — bespoke
  slime: { file: "./rpg/slime.webp" },
  goblin: { file: "./rpg/goblin.webp" },
  wolf: { file: "./rpg/wolf.webp" },
  boss_goblin: { file: "./rpg/goblin.webp", variant: "boss-crimson" },
  // Chapter 2 — bespoke mobs, boss variant
  spider: { file: "./rpg/spider.webp" },
  fairy: { file: "./rpg/fairy.webp" },
  treant: { file: "./rpg/treant.webp" },
  boss_treant: { file: "./rpg/treant.webp", variant: "boss-emerald" },
  // Chapter 3 — kobold bespoke, others palette variants
  kobold: { file: "./rpg/kobold.webp" },
  beetle: { file: "./rpg/spider.webp", variant: "clockwork" },
  golem: { file: "./rpg/treant.webp", variant: "granite" },
  boss_mithril: { file: "./rpg/kobold.webp", variant: "boss-mithril" },
  // Chapter 4 — palette variants
  ember: { file: "./rpg/slime.webp", variant: "magma" },
  imp: { file: "./rpg/goblin.webp", variant: "volcanic" },
  drake: { file: "./rpg/kobold.webp", variant: "obsidian" },
  boss_balrog: { file: "./rpg/treant.webp", variant: "boss-balrog" },
  // Chapter 5 & Abyss — palette variants
  skeleton: { file: "./rpg/kobold.webp", variant: "undead" },
  wraith: { file: "./rpg/fairy.webp", variant: "spectral" },
  lich: { file: "./rpg/fairy.webp", variant: "necrotic" },
  boss_dragon: { file: "./rpg/wolf.webp", variant: "boss-dragon" },
  boss_abyss: { file: "./rpg/fairy.webp", variant: "boss-abyss" },
};

export function HeroSprite(props: { level?: number; weaponRarity?: Rarity; size?: number }): JSX.Element {
  const size = props.size ?? 108;
  const tier = heroTierForLevel(props.level ?? 1);
  const rarity = props.weaponRarity ?? "common";
  return (
    <div
      className={`rpg-portrait-frame is-hero rarity-${rarity}`}
      style={{ width: size, height: size }}
      data-hero-tier={tier}
    >
      <img
        src={`./rpg/hero_t${tier}.webp`}
        width={size}
        height={size}
        alt=""
        draggable={false}
        decoding="async"
        className="rpg-sprite-img"
      />
    </div>
  );
}

export function MonsterSprite(props: { sprite: MobSpriteId; isBoss?: boolean; size?: number }): JSX.Element {
  const size = props.size ?? 108;
  const art = MONSTER_ART_MAP[props.sprite];
  const isBoss = !!props.isBoss || props.sprite.startsWith("boss_");
  return (
    <div
      className={"rpg-portrait-frame is-enemy" + (isBoss ? " is-boss" : "")}
      style={{ width: size, height: size }}
    >
      <img
        src={art.file}
        width={size}
        height={size}
        alt=""
        draggable={false}
        decoding="async"
        className={"rpg-sprite-img" + (art.variant ? ` is-var-${art.variant}` : "")}
      />
      {isBoss ? (
        <span className="rpg-portrait-crown" aria-hidden="true">👑</span>
      ) : null}
    </div>
  );
}

export function ChestIcon(props: { tier: ChestTier; size?: number }): JSX.Element {
  const size = props.size ?? 48;
  return (
    <span className={`rpg-chest-frame is-${props.tier}`} style={{ width: size, height: size }}>
      <img
        src={`./rpg/chest_${props.tier}.webp`}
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
