import type { ComboTier } from "./comboLogic";

export interface ComboHudProps {
  combo: number;
  tier: ComboTier;
  feverProgress: number;
  isNewBest: boolean;
  broken: boolean;
  prevCombo: number;
  compact?: boolean;
  visible?: boolean;
}

const TIER_LABEL: Record<Exclude<ComboTier, "idle">, string> = {
  warm: "WARM",
  hot: "HOT",
  fever: "FEVER!",
};

export function ComboHud({
  combo,
  tier,
  feverProgress,
  isNewBest,
  broken,
  prevCombo,
  compact = false,
  visible = true,
}: ComboHudProps) {
  if (visible === false) return null;

  const compactClass = compact ? " combo-hud--compact" : "";

  if (combo === 0 && broken) {
    return (
      <div
        className={`combo-hud combo-hud--break${compactClass}`}
        data-testid="combo-break"
        aria-live="polite"
        style={{ pointerEvents: "none" }}
      >
        <span className="combo-break-label">Combo Break</span>
        {prevCombo > 0 && <span className="combo-break-prev">{prevCombo}</span>}
      </div>
    );
  }

  if (combo < 2) return null;

  const clampedProgress = Number.isFinite(feverProgress)
    ? Math.max(0, Math.min(1, feverProgress))
    : 0;
  const progressPct = Math.round(clampedProgress * 100);
  const badgeText = tier === "idle" ? null : TIER_LABEL[tier];

  return (
    <div
      className={`combo-hud combo-hud--${tier}${compactClass}`}
      data-testid="combo-hud"
      data-tier={tier}
      aria-live="polite"
      style={{ pointerEvents: "none" }}
    >
      <div className="combo-hud-top">
        <div className="combo-main">
          <span key={combo} className="combo-count" data-testid="combo-count">
            {combo}
          </span>
          <span className="combo-label">COMBO</span>
        </div>
        <div className="combo-badges">
          {badgeText && (
            <span className="combo-tier-badge" data-testid="combo-tier-badge">
              {badgeText}
            </span>
          )}
          {isNewBest && combo >= 5 && (
            <span className="combo-new-best" data-testid="combo-new-best">
              NEW BEST
            </span>
          )}
        </div>
      </div>
      <div
        className="combo-fever-bar"
        data-testid="combo-fever-bar"
        data-progress={progressPct}
        aria-hidden="true"
      >
        <div
          className="combo-fever-fill"
          style={{
            transform: `scaleX(${clampedProgress})`,
            transformOrigin: "left",
          }}
        />
      </div>
    </div>
  );
}
