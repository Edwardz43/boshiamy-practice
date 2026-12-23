import type { JSX } from "react";
import { countRpgBadgeAlerts, expToNextLevel, type RpgState } from "./rpgLogic";

export function RpgCapsule(props: {
  state: RpgState;
  compact?: boolean;
  pulse?: boolean;
  onClick: () => void;
}): JSX.Element {
  const { state, compact = false, pulse = false } = props;
  const need = expToNextLevel(state.level);
  const pct = Math.max(0, Math.min(100, Math.round((state.exp / Math.max(1, need)) * 100)));
  const alerts = countRpgBadgeAlerts(state);

  const badgeLabel = alerts.bossReady
    ? "守關魔王就緒"
    : alerts.chestCount > 0
      ? `有 ${alerts.chestCount} 個寶箱可開`
      : "";

  return (
    <button
      type="button"
      className={
        "rpg-capsule" +
        (compact ? " is-compact" : "") +
        (pulse ? " is-pulse" : "") +
        (alerts.bossReady ? " has-boss" : "")
      }
      data-testid="rpg-capsule"
      aria-label={`冒險者等級 ${state.level}${badgeLabel ? `，${badgeLabel}` : ""}，點擊開啟遠征面板`}
      title={`冒險者遠征（Lv.${state.level}，${state.exp}/${need} EXP）${compact ? "" : " · ⌥A"}`}
      onClick={props.onClick}
    >
      <span className="rpg-capsule-sword" aria-hidden="true">⚔</span>
      <span className="rpg-capsule-lv">Lv.{state.level}</span>
      {alerts.bossReady ? (
        <span className="rpg-capsule-badge is-boss" data-testid="rpg-capsule-boss" aria-hidden="true">
          👑
        </span>
      ) : alerts.chestCount > 0 ? (
        <span className="rpg-capsule-badge is-chest" data-testid="rpg-capsule-chest" aria-hidden="true">
          {compact ? alerts.chestCount : `🎁${alerts.chestCount}`}
        </span>
      ) : null}
      <span className="rpg-capsule-xp-track" aria-hidden="true">
        <span className="rpg-capsule-xp-fill" style={{ width: `${pct}%` }} />
      </span>
    </button>
  );
}
