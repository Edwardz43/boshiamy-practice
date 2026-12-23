import type { JSX } from "react";
import type { ChestTier, EquipSlot, MobSpriteId, Rarity } from "./rpgLogic";

const BLADE_COLOR: Record<Rarity, string> = {
  common: "#cbd5e1",
  uncommon: "#4ade80",
  rare: "#60a5fa",
  epic: "#c084fc",
  legendary: "#fbbf24",
};

export function HeroSprite(props: { weaponRarity?: Rarity; size?: number }): JSX.Element {
  const size = props.size ?? 88;
  const blade = BLADE_COLOR[props.weaponRarity ?? "common"];
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true" className="rpg-sprite-svg">
      <ellipse cx="46" cy="84" rx="22" ry="6" fill="currentColor" opacity="0.18" />
      {/* Cloak */}
      <path d="M29 42L18 76L44 74L48 44Z" fill="#2563eb" opacity="0.9" />
      {/* Boots */}
      <rect x="35" y="70" width="9" height="12" rx="3" fill="#475569" />
      <rect x="47" y="70" width="9" height="12" rx="3" fill="#334155" />
      {/* Body Armor */}
      <rect x="33" y="42" width="24" height="30" rx="6" fill="#64748b" stroke="#1e293b" strokeWidth="2.5" />
      <path d="M39 48H51V58H39Z" fill="#94a3b8" />
      {/* Belt */}
      <rect x="33" y="61" width="24" height="5" fill="#92400e" />
      <rect x="42" y="60" width="6" height="7" rx="1" fill="#fbbf24" />
      {/* Head & Helmet */}
      <circle cx="45" cy="30" r="13" fill="#fde68a" stroke="#1e293b" strokeWidth="2.5" />
      <path d="M31 28C32 16 58 16 59 28L55 31L45 26L35 31Z" fill="#475569" stroke="#1e293b" strokeWidth="2" />
      <path d="M44 13L50 18L42 20Z" fill="#ef4444" />
      {/* Eyes */}
      <circle cx="48" cy="31" r="2" fill="#1e293b" />
      <circle cx="53" cy="31" r="2" fill="#1e293b" />
      {/* Shield */}
      <path d="M23 48L36 45L36 62C36 69 29.5 73 29.5 73C29.5 73 23 69 23 62Z" fill="#0ea5e9" stroke="#1e293b" strokeWidth="2.2" />
      <path d="M29.5 49V69M25 57H34" stroke="#e0f2fe" strokeWidth="2.2" strokeLinecap="round" />
      {/* Sword */}
      <g transform="rotate(-18 65 48)">
        <path d="M62 12L67 8L70 12L68 50H62Z" fill={blade} stroke="#1e293b" strokeWidth="2" />
        <rect x="56" y="49" width="18" height="5" rx="2" fill="#f59e0b" stroke="#1e293b" strokeWidth="1.6" />
        <rect x="63" y="54" width="4" height="11" rx="1.5" fill="#78350f" />
      </g>
    </svg>
  );
}

export function MonsterSprite(props: { sprite: MobSpriteId; size?: number }): JSX.Element {
  const size = props.size ?? 88;
  const s = props.sprite;

  let body: JSX.Element;
  if (s === "slime") {
    body = (
      <>
        <ellipse cx="48" cy="82" rx="24" ry="6" fill="currentColor" opacity="0.18" />
        <path d="M22 66C22 40 34 26 48 26C62 26 74 40 74 66C74 78 62 82 48 82C34 82 22 78 22 66Z" fill="#22c55e" stroke="#14532d" strokeWidth="2.5" />
        <path d="M33 41C37 33 43 32 45 35" stroke="#bbf7d0" strokeWidth="3.5" strokeLinecap="round" opacity="0.8" />
        <circle cx="38" cy="57" r="4" fill="#0f172a" />
        <circle cx="56" cy="57" r="4" fill="#0f172a" />
        <path d="M43 66Q48 70 53 66" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" />
      </>
    );
  } else if (s === "goblin" || s === "boss_goblin") {
    const isBoss = s === "boss_goblin";
    const skin = isBoss ? "#4d7c0f" : "#65a30d";
    body = (
      <>
        <ellipse cx="48" cy="84" rx="24" ry="6" fill="currentColor" opacity="0.18" />
        {/* Club / Axe */}
        <path d="M22 30L16 64" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
        {isBoss ? <path d="M12 24L29 22L28 40L10 35Z" fill="#94a3b8" stroke="#1e293b" strokeWidth="2" /> : <circle cx="21" cy="28" r="8" fill="#a16207" stroke="#451a03" strokeWidth="2" />}
        {/* Body */}
        <rect x="33" y="45" width="30" height="31" rx="8" fill={isBoss ? "#7f1d1d" : "#78350f"} stroke="#1e293b" strokeWidth="2.5" />
        {/* Ears */}
        <path d="M32 32L18 24L29 40Z" fill={skin} stroke="#1a2e05" strokeWidth="2" />
        <path d="M64 32L78 24L67 40Z" fill={skin} stroke="#1a2e05" strokeWidth="2" />
        {/* Head */}
        <circle cx="48" cy="34" r="15" fill={skin} stroke="#1a2e05" strokeWidth="2.5" />
        {isBoss ? <path d="M34 22L40 12L48 19L56 12L62 22Z" fill="#fbbf24" stroke="#78350f" strokeWidth="2" /> : null}
        <circle cx="42" cy="34" r="3" fill="#fef08a" stroke="#1e293b" strokeWidth="1.5" />
        <circle cx="54" cy="34" r="3" fill="#fef08a" stroke="#1e293b" strokeWidth="1.5" />
        <path d="M40 43L44 40L48 43L52 40L56 43" stroke="#1a2e05" strokeWidth="2.2" strokeLinecap="round" />
      </>
    );
  } else if (s === "treant" || s === "boss_treant") {
    const isBoss = s === "boss_treant";
    body = (
      <>
        <ellipse cx="48" cy="84" rx="26" ry="6" fill="currentColor" opacity="0.18" />
        <path d="M24 28C22 14 40 10 48 16C56 10 74 14 72 28C80 34 74 48 64 46H32C22 48 16 34 24 28Z" fill={isBoss ? "#15803d" : "#166534"} stroke="#052e16" strokeWidth="2.5" />
        <rect x="31" y="34" width="34" height="44" rx="8" fill="#78350f" stroke="#451a03" strokeWidth="2.5" />
        <path d="M31 48L18 42M65 48L78 40M31 66L20 78M65 66L76 78" stroke="#78350f" strokeWidth="6" strokeLinecap="round" />
        <circle cx="41" cy="48" r="3.5" fill={isBoss ? "#fbbf24" : "#86efac"} />
        <circle cx="55" cy="48" r="3.5" fill={isBoss ? "#fbbf24" : "#86efac"} />
        <path d="M40 60Q48 55 56 60" stroke="#451a03" strokeWidth="3" strokeLinecap="round" />
      </>
    );
  } else if (s === "golem" || s === "boss_mithril" || s === "beetle") {
    const isBoss = s === "boss_mithril";
    const fill = isBoss ? "#38bdf8" : s === "beetle" ? "#475569" : "#94a3b8";
    body = (
      <>
        <ellipse cx="48" cy="84" rx="26" ry="6" fill="currentColor" opacity="0.18" />
        <rect x="20" y="34" width="14" height="34" rx="5" fill={fill} stroke="#0f172a" strokeWidth="2.5" />
        <rect x="62" y="34" width="14" height="34" rx="5" fill={fill} stroke="#0f172a" strokeWidth="2.5" />
        <path d="M30 24L48 16L66 24L68 62L48 76L28 62Z" fill={fill} stroke="#0f172a" strokeWidth="2.5" />
        <rect x="36" y="30" width="24" height="10" rx="4" fill="#0f172a" />
        <circle cx="42" cy="35" r="2.8" fill={isBoss ? "#fde047" : "#38bdf8"} />
        <circle cx="54" cy="35" r="2.8" fill={isBoss ? "#fde047" : "#38bdf8"} />
        <polygon points="48,47 56,55 48,63 40,55" fill={isBoss ? "#fef08a" : "#e2e8f0"} opacity="0.85" />
      </>
    );
  } else if (s === "ember" || s === "imp" || s === "drake" || s === "boss_balrog") {
    const isBoss = s === "boss_balrog";
    body = (
      <>
        <ellipse cx="48" cy="84" rx="26" ry="6" fill="currentColor" opacity="0.18" />
        {/* Wings/Flames */}
        <path d="M30 42L12 22L24 58Z" fill="#b91c1c" stroke="#450a0a" strokeWidth="2" />
        <path d="M66 42L84 22L72 58Z" fill="#b91c1c" stroke="#450a0a" strokeWidth="2" />
        {/* Horns */}
        <path d="M36 26L26 10L42 20Z" fill="#fef3c7" stroke="#78350f" strokeWidth="2" />
        <path d="M60 26L70 10L54 20Z" fill="#fef3c7" stroke="#78350f" strokeWidth="2" />
        {/* Body */}
        <path d="M26 52C26 28 36 20 48 20C60 20 70 28 70 52C70 72 60 80 48 80C36 80 26 72 26 52Z" fill={isBoss ? "#991b1b" : "#ea580c"} stroke="#431407" strokeWidth="2.5" />
        <path d="M36 52C36 42 42 38 48 38C54 38 60 42 60 52C60 64 54 70 48 70C42 70 36 64 36 52Z" fill="#fbbf24" opacity="0.7" />
        <circle cx="40" cy="36" r="3.2" fill="#fef08a" />
        <circle cx="56" cy="36" r="3.2" fill="#fef08a" />
        <path d="M40 48L48 44L56 48" stroke="#450a0a" strokeWidth="2.5" strokeLinecap="round" />
      </>
    );
  } else if (s === "boss_dragon" || s === "boss_abyss") {
    const abyss = s === "boss_abyss";
    const main = abyss ? "#581c87" : "#334155";
    const glow = abyss ? "#e879f9" : "#38bdf8";
    body = (
      <>
        <ellipse cx="48" cy="84" rx="30" ry="6" fill="currentColor" opacity="0.22" />
        <path d="M30 44L8 18L14 54L30 60Z" fill={main} stroke="#0f172a" strokeWidth="2.2" />
        <path d="M66 44L88 18L82 54L66 60Z" fill={main} stroke="#0f172a" strokeWidth="2.2" />
        <path d="M34 22L28 8L43 16L48 6L53 16L68 8L62 22Z" fill={abyss ? "#a855f7" : "#e2e8f0"} stroke="#0f172a" strokeWidth="2" />
        <path d="M28 42C28 24 38 18 48 18C58 18 68 24 68 42L64 76H32Z" fill={main} stroke="#0f172a" strokeWidth="2.5" />
        <path d="M38 48H58L54 68H42Z" fill={glow} opacity="0.32" />
        <circle cx="40" cy="32" r="3.8" fill={glow} />
        <circle cx="56" cy="32" r="3.8" fill={glow} />
        <path d="M38 42L43 39L48 42L53 39L58 42" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" />
      </>
    );
  } else {
    // wolf, spider, fairy, kobold, skeleton, wraith, lich
    const palette: Record<string, [string, string]> = {
      wolf: ["#64748b", "#e2e8f0"],
      spider: ["#312e81", "#f43f5e"],
      fairy: ["#7e22ce", "#e9d5ff"],
      kobold: ["#b45309", "#fde68a"],
      skeleton: ["#cbd5e1", "#0f172a"],
      wraith: ["#3730a3", "#67e8f9"],
      lich: ["#4c1d95", "#4ade80"],
    };
    const [primary, accent] = palette[s] ?? ["#64748b", "#f8fafc"];
    body = (
      <>
        <ellipse cx="48" cy="83" rx="22" ry="6" fill="currentColor" opacity="0.18" />
        <path d="M26 74L32 32C34 20 62 20 64 32L70 74L58 68L48 76L38 68Z" fill={primary} stroke="#0f172a" strokeWidth="2.5" />
        <circle cx="48" cy="36" r="13" fill={s === "skeleton" || s === "lich" ? "#f1f5f9" : "#1e1b4b"} stroke="#0f172a" strokeWidth="2" />
        <circle cx="42" cy="35" r="3" fill={accent} />
        <circle cx="54" cy="35" r="3" fill={accent} />
        {s === "spider" ? (
          <path d="M26 48L12 36M26 56L10 54M70 48L84 36M70 56L86 54" stroke="#312e81" strokeWidth="4" strokeLinecap="round" />
        ) : (
          <path d="M40 46H56" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
        )}
      </>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true" className="rpg-sprite-svg">
      {body}
    </svg>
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

export function ChestIcon(props: { tier: ChestTier; size?: number }): JSX.Element {
  const size = props.size ?? 28;
  const palette: Record<ChestTier, { body: string; lid: string; trim: string }> = {
    wood: { body: "#92400e", lid: "#b45309", trim: "#d97706" },
    mithril: { body: "#475569", lid: "#64748b", trim: "#38bdf8" },
    gold: { body: "#a16207", lid: "#ca8a04", trim: "#fde047" },
  };
  const c = palette[props.tier];
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="4" y="13" width="24" height="14" rx="2.5" fill={c.body} stroke="#1e293b" strokeWidth="2" />
      <path d="M4 14C4 9.5 7 7 11 7H21C25 7 28 9.5 28 14Z" fill={c.lid} stroke="#1e293b" strokeWidth="2" />
      <rect x="4" y="13.5" width="24" height="2.8" fill={c.trim} />
      <rect x="13.5" y="12" width="5" height="6.5" rx="1.2" fill="#fef08a" stroke="#78350f" strokeWidth="1.5" />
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
