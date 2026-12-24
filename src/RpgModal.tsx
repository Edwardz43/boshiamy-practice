import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import {
  AFFIX_META,
  CHEST_META,
  CHEST_TIERS,
  EQUIP_SLOTS,
  MAX_ENHANCE_LV,
  MAX_FORGE_LV,
  MAX_INVENTORY,
  MAX_SKILL_LV,
  RARITY_META,
  SKILLS,
  SLOT_META,
  TRAINING_META,
  TRAINING_STATS,
  WEAK_CHARGE_TARGET,
  computeHeroStats,
  effectiveEquipPower,
  enhanceCost,
  equipQuickScore,
  expToNextLevel,
  forgeChestOdds,
  forgeUpgradeCost,
  getChapterDef,
  maxSkillSlots,
  reforgeCost,
  salvageReward,
  skillDesc,
  skillUpgradeCost,
  stageMeta,
  trainingUpgradeCost,
  type BossBattleResult,
  type ChestTier,
  type EquipItem,
  type EquipSlot,
  type RpgState,
  type SkillId,
  type TrainingStat,
} from "./rpgLogic";
import { CampfireIcon, ChestIcon, EquipIcon, HeroSprite, MonsterSprite, SlashFxSprite, heroTitleForLevel } from "./RpgSprites";
import {
  playRpgBossHitSound,
  playRpgBossLoseSound,
  playRpgBossWinSound,
  playRpgChestOpenSound,
  playRpgEnhanceSound,
  playRpgLevelUpSound,
} from "./rpgAudio";

type RpgTab = "battle" | "gear" | "skills";

function formatAffixes(item: EquipItem): string {
  if (item.affixes.length === 0) return "無額外詞綴";
  return item.affixes
    .map((a) => {
      const m = AFFIX_META[a.type];
      return `${m.label} +${a.value}${m.unit}`;
    })
    .join(" · ");
}

function statUnitLabel(item: EquipItem): string {
  if (item.slot === "armor") return `生命 +${effectiveEquipPower(item)}`;
  if (item.slot === "accessory") return `暴擊 +${effectiveEquipPower(item)}%`;
  return `攻擊 +${effectiveEquipPower(item)}`;
}

export default function RpgModal(props: {
  state: RpgState;
  soundOn: boolean;
  onToggleSound?: () => void;
  onClose: () => void;
  onDismissSession: () => void;
  onOpenChest: (tier: ChestTier) => { ok: boolean; error?: string; item?: EquipItem; gold?: number; dust?: number };
  onEquipItem: (itemId: string) => void;
  onEnhanceSlot: (slot: EquipSlot) => { ok: boolean; error?: string };
  onReforgeSlot: (slot: EquipSlot) => { ok: boolean; error?: string };
  onUpgradeForge: () => { ok: boolean; error?: string };
  onTrainStat: (stat: TrainingStat) => { ok: boolean; error?: string };
  onSalvageItem: (itemId: string) => { ok: boolean; dust: number; gold: number };
  onSalvageBulk: (maxRarity: "common" | "uncommon" | "rare") => { count: number; dust: number; gold: number };
  onUpgradeSkill: (skillId: SkillId) => { ok: boolean; error?: string };
  onToggleSkill: (skillId: SkillId) => { ok: boolean; error?: string };
  onChallengeBoss: () => BossBattleResult;
  onResetRpg: () => void;
}): JSX.Element {
  const { state, soundOn } = props;
  const [tab, setTab] = useState<RpgTab>("battle");
  const [toast, setToast] = useState<string>("");
  const [toastKind, setToastKind] = useState<"ok" | "err">("ok");
  const [lootReveal, setLootReveal] = useState<{ item: EquipItem; gold: number; dust: number } | null>(null);
  const [resetArm, setResetArm] = useState(false);

  // Boss playback state
  const [bossResult, setBossResult] = useState<BossBattleResult | null>(null);
  const [turnIdx, setTurnIdx] = useState(0);
  const [playingBoss, setPlayingBoss] = useState(false);
  const [fastSpeed, setFastSpeed] = useState(false);
  const bossTimerRef = useRef<number | null>(null);
  const reducedMotion = useMemo(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const stats = useMemo(() => computeHeroStats(state), [state]);
  const chDef = useMemo(() => getChapterDef(state.chapter), [state.chapter]);
  const stMeta = useMemo(() => stageMeta(state.chapter, state.stage), [state.chapter, state.stage]);
  const expNeed = expToNextLevel(state.level);
  const expPct = Math.max(0, Math.min(100, Math.round((state.exp / Math.max(1, expNeed)) * 100)));
  const slotCap = maxSkillSlots(state.level);
  const totalChests = state.chests.wood + state.chests.mithril + state.chests.gold;
  const delta = state.sessionDelta;
  const hasSession = delta.hits > 0 || delta.chests > 0 || delta.levelUps > 0 || delta.retreats > 0;

  function showMsg(msg: string, kind: "ok" | "err" = "ok"): void {
    setToast(msg);
    setToastKind(kind);
  }

  function clearBossTimer(): void {
    if (bossTimerRef.current != null) {
      window.clearTimeout(bossTimerRef.current);
      bossTimerRef.current = null;
    }
  }

  useEffect(() => {
    return () => clearBossTimer();
  }, []);

  useEffect(() => {
    if (!playingBoss || !bossResult) return;
    if (turnIdx >= bossResult.turns.length) {
      setPlayingBoss(false);
      if (soundOn) {
        if (bossResult.won) playRpgBossWinSound();
        else playRpgBossLoseSound();
      }
      return;
    }
    const curTurn = bossResult.turns[turnIdx];
    if (soundOn && curTurn.damage > 0) {
      playRpgBossHitSound(curTurn.isCrit || curTurn.isSpecial);
    }
    const delay = reducedMotion ? 160 : fastSpeed ? 210 : 480;
    bossTimerRef.current = window.setTimeout(() => {
      setTurnIdx((n) => n + 1);
    }, delay);
    return () => clearBossTimer();
  }, [playingBoss, bossResult, turnIdx, fastSpeed, reducedMotion, soundOn]);

  function startBossChallenge(): void {
    if (!state.bossReady || playingBoss) return;
    clearBossTimer();
    const res = props.onChallengeBoss();
    setBossResult(res);
    if (reducedMotion || res.turns.length === 0) {
      setTurnIdx(res.turns.length);
      setPlayingBoss(false);
      if (soundOn) {
        if (res.won) playRpgBossWinSound();
        else playRpgBossLoseSound();
      }
    } else {
      setTurnIdx(0);
      setPlayingBoss(true);
    }
    setToast("");
  }

  function skipBossAnim(): void {
    if (!bossResult) return;
    clearBossTimer();
    setTurnIdx(bossResult.turns.length);
    setPlayingBoss(false);
    if (soundOn) {
      if (bossResult.won) playRpgBossWinSound();
      else playRpgBossLoseSound();
    }
  }

  function closeBossSummary(): void {
    clearBossTimer();
    setBossResult(null);
    setPlayingBoss(false);
    setTurnIdx(0);
  }

  function handleOpenChest(tier: ChestTier): void {
    const res = props.onOpenChest(tier);
    if (!res.ok || !res.item) {
      showMsg(res.error ?? "無法開啟寶箱。", "err");
      return;
    }
    setLootReveal({ item: res.item, gold: res.gold ?? 0, dust: res.dust ?? 0 });
    showMsg(`開啟${CHEST_META[tier].label}，獲得【${RARITY_META[res.item.rarity].label}】${res.item.name}！`);
    if (soundOn) playRpgChestOpenSound(res.item.rarity);
  }

  function handleEnhance(slot: EquipSlot): void {
    const res = props.onEnhanceSlot(slot);
    if (!res.ok) {
      showMsg(res.error ?? "強化失敗。", "err");
      return;
    }
    showMsg(`${SLOT_META[slot].label}強化成功！`);
    if (soundOn) playRpgEnhanceSound();
  }

  function handleReforge(slot: EquipSlot): void {
    const res = props.onReforgeSlot(slot);
    if (!res.ok) {
      showMsg(res.error ?? "重鑄失敗。", "err");
      return;
    }
    showMsg(`${SLOT_META[slot].label}詞綴已重鑄刷新！`);
    if (soundOn) playRpgEnhanceSound();
  }

  function handleUpgradeForge(): void {
    const res = props.onUpgradeForge();
    if (!res.ok) {
      showMsg(res.error ?? "鍛造爐升級失敗。", "err");
      return;
    }
    showMsg(`鍛造爐升至 Lv.${state.forgeLevel + 1}！`);
    if (soundOn) playRpgLevelUpSound();
  }

  function handleTrainStat(stat: TrainingStat): void {
    const res = props.onTrainStat(stat);
    if (!res.ok) {
      showMsg(res.error ?? "鍛鍊失敗。", "err");
      return;
    }
    showMsg(`${TRAINING_META[stat].label}提升成功！`);
    if (soundOn) playRpgEnhanceSound();
  }

  function handleUpgradeSkill(skillId: SkillId): void {
    const res = props.onUpgradeSkill(skillId);
    if (!res.ok) {
      showMsg(res.error ?? "升級失敗。", "err");
      return;
    }
    showMsg("技能升級成功！");
    if (soundOn) playRpgLevelUpSound();
  }

  function handleToggleSkill(skillId: SkillId): void {
    const res = props.onToggleSkill(skillId);
    if (!res.ok) {
      showMsg(res.error ?? "無法切換技能。", "err");
      return;
    }
    showMsg("已更新戰鬥技能配置。");
  }

  function handleSalvageBulk(maxRarity: "common" | "uncommon" | "rare"): void {
    const res = props.onSalvageBulk(maxRarity);
    if (res.count === 0) {
      showMsg("目前沒有符合條件的裝備可分解。", "err");
      return;
    }
    showMsg(`已分解 ${res.count} 件裝備，獲得 +${res.dust} 粉塵與 +${res.gold} 金幣。`);
  }

  function handleResetClick(): void {
    if (!resetArm) {
      setResetArm(true);
      showMsg("再次點擊「確認重置」將清空冒險進度（不影響打字紀錄）。", "err");
      return;
    }
    setResetArm(false);
    closeBossSummary();
    setLootReveal(null);
    props.onResetRpg();
    showMsg("冒險進度已重置為 Lv.1 翠綠邊境。");
  }

  // Current visual snapshot for battle stage
  const activeTurn = bossResult && turnIdx > 0 ? bossResult.turns[Math.min(turnIdx - 1, bossResult.turns.length - 1)] : null;
  const heroHpShow = bossResult
    ? (activeTurn ? activeTurn.heroHp : bossResult.heroMaxHp)
    : Math.min(stats.hp, Math.max(0, state.heroHp));
  const heroHpMax = bossResult ? bossResult.heroMaxHp : stats.hp;
  const heroShieldShow = bossResult && activeTurn ? activeTurn.heroShield : 0;
  const enemyHpShow = bossResult ? (activeTurn ? activeTurn.bossHp : bossResult.bossMaxHp) : state.enemy.hp;
  const enemyHpMax = bossResult ? bossResult.bossMaxHp : state.enemy.maxHp;
  const enemyPct = Math.max(0, Math.min(100, Math.round((enemyHpShow / Math.max(1, enemyHpMax)) * 100)));
  const heroPct = Math.max(0, Math.min(100, Math.round((heroHpShow / Math.max(1, heroHpMax)) * 100)));
  const heroHpStateClass = heroPct < 25 ? " is-crit-hp" : heroPct < 50 ? " is-low-hp" : "";
  const bossAnimDone = bossResult != null && !playingBoss && turnIdx >= bossResult.turns.length;

  const revealCmp = useMemo(() => {
    if (!lootReveal) return null;
    const eq = state.equipped[lootReveal.item.slot];
    const diff = equipQuickScore(lootReveal.item) - (eq ? equipQuickScore(eq) : 0);
    return { eq, diff };
  }, [lootReveal, state.equipped]);

  const bulkUncommonCount = useMemo(
    () => state.inventory.filter((i) => RARITY_META[i.rarity].rank <= 1).length,
    [state.inventory],
  );

  return (
    <div
      className="rpg-modal-root"
      data-testid="rpg-modal"
      role="dialog"
      aria-modal="true"
      aria-label="冒險者遠征"
    >
      <button type="button" className="rpg-modal-backdrop" aria-label="關閉冒險面板" onClick={props.onClose} />
      <div className="rpg-modal-card">
        {/* Top bar */}
        <div className="rpg-head">
          <div className="rpg-head-title-wrap">
            <h2 className="rpg-head-title">⚔️ 冒險者遠征</h2>
            <span className="rpg-head-sub">
              Lv.{state.level} · 戰力 {stats.combatPower}
            </span>
          </div>
          <div className="rpg-head-res">
            <span className="rpg-res-pill" title="金幣">💰 {state.gold}</span>
            <span className="rpg-res-pill" title="鍛造粉塵">✨ {state.dust}</span>
            {props.onToggleSound ? (
              <button
                type="button"
                className={"rpg-sound-btn" + (soundOn ? " is-on" : "")}
                data-testid="rpg-sound-toggle"
                aria-pressed={soundOn}
                aria-label={soundOn ? "關閉音效" : "開啟音效"}
                title={soundOn ? "關閉音效（靜音可安心聽音樂）" : "開啟音效"}
                onClick={props.onToggleSound}
              >
                <span aria-hidden="true">{soundOn ? "🔊" : "🔇"}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="rpg-close-btn"
              data-testid="rpg-close"
              aria-label="關閉冒險面板"
              onClick={props.onClose}
            >
              關閉
            </button>
          </div>
        </div>

        {/* XP progress strip */}
        <div className="rpg-xp-row">
          <span className="rpg-xp-label">
            EXP {state.exp} / {expNeed} ({expPct}%)
          </span>
          <div className="rpg-bar-track is-xp">
            <div className="rpg-bar-fill is-xp" style={{ width: `${expPct}%` }} />
          </div>
        </div>

        {/* Session report banner */}
        {hasSession ? (
          <div className="rpg-session-banner" data-testid="rpg-session-banner">
            <div className="rpg-session-copy">
              <strong>🔥 本次練功戰報</strong>
              <span>
                揮劍 {delta.hits} 次 · 擊敗 {delta.kills} 怪 · +{delta.exp} EXP · +{delta.gold} 金幣
                {delta.chests > 0 ? ` · 寶箱 ×${delta.chests}` : ""}
                {delta.levelUps > 0 ? ` · 連升 ${delta.levelUps} 級！` : ""}
                {delta.retreats > 0 ? ` · 營地整補 ${delta.retreats} 次` : ""}
              </span>
            </div>
            <button
              type="button"
              className="rpg-mini-btn"
              data-testid="rpg-session-dismiss"
              onClick={props.onDismissSession}
            >
              收到
            </button>
          </div>
        ) : null}

        {/* Toast feedback */}
        {toast ? (
          <div className={"rpg-toast" + (toastKind === "err" ? " is-err" : "")} role="status" data-testid="rpg-toast">
            {toast}
          </div>
        ) : null}

        {/* Tabs */}
        <div className="rpg-tabs" role="tablist" aria-label="冒險分頁">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "battle"}
            className={"rpg-tab" + (tab === "battle" ? " is-on" : "")}
            data-testid="rpg-tab-battle"
            onClick={() => setTab("battle")}
          >
            戰場遠征{state.bossReady ? " 👑" : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "gear"}
            className={"rpg-tab" + (tab === "gear" ? " is-on" : "")}
            data-testid="rpg-tab-gear"
            onClick={() => setTab("gear")}
          >
            裝備寶箱{totalChests > 0 ? ` (${totalChests})` : ""}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "skills"}
            className={"rpg-tab" + (tab === "skills" ? " is-on" : "")}
            data-testid="rpg-tab-skills"
            onClick={() => setTab("skills")}
          >
            技能與訓練 ({state.equippedSkills.length}/{slotCap})
          </button>
        </div>

        {/* Scrollable body */}
        <div className="rpg-body">
          {tab === "battle" ? (
            <div className="rpg-section" data-testid="rpg-panel-battle">
              {/* Chapter header & 5-stage nodes */}
              <div className="rpg-chapter-card">
                <div className="rpg-chapter-top">
                  <div>
                    <div className="rpg-chapter-kicker">第 {state.chapter} 章</div>
                    <div className="rpg-chapter-name">{chDef.name}</div>
                    <div className="rpg-chapter-sub">{chDef.subtitle}</div>
                  </div>
                  <div className="rpg-stage-nodes" aria-label="章節進度">
                    {[1, 2, 3, 4, 5].map((st) => {
                      const done = st < state.stage;
                      const cur = st === state.stage;
                      return (
                        <span
                          key={st}
                          className={
                            "rpg-stage-node" +
                            (done ? " is-done" : "") +
                            (cur ? " is-cur" : "") +
                            (st === 5 ? " is-boss" : "")
                          }
                          title={st === 5 ? `守關魔王：${chDef.boss.name}` : `關卡 ${state.chapter}-${st}`}
                        >
                          {st === 5 ? "👑" : st}
                        </span>
                      );
                    })}
                  </div>
                </div>
                {!state.bossReady ? (
                  <div className="rpg-stage-prog-text">
                    目前關卡 {stMeta.label}：已討伐 {state.stageKills} / {stMeta.requiredKills} 隻 · 弱點充能 {state.weakCharge}/{WEAK_CHARGE_TARGET}
                  </div>
                ) : (
                  <div className="rpg-stage-prog-text is-boss-ready">
                    👑 守關魔王「{chDef.boss.name}」已在門前！繼續練字仍會刷精英怪 · 弱點充能 {state.weakCharge}/{WEAK_CHARGE_TARGET}
                  </div>
                )}
              </div>

              {/* Unified HD-2D 3D Diorama Battle Stage */}
              <div className="rpg-stage">
                {(() => {
                  const chapterTheme = Math.min(6, Math.max(1, bossResult ? bossResult.chapter : state.chapter));
                  const isBossFight = bossResult != null;
                  const heroAttacking = Boolean(activeTurn?.actor === "hero" && playingBoss);
                  const heroHurt = Boolean(activeTurn?.actor === "boss" && activeTurn.damage > 0 && playingBoss);
                  const enemyAttacking = Boolean(activeTurn?.actor === "boss" && playingBoss);
                  const enemyHurt = Boolean(activeTurn?.actor === "hero" && activeTurn.damage > 0 && playingBoss);
                  return (
                    <div
                      className={
                        `rpg-diorama is-ch-${chapterTheme}` +
                        (isBossFight ? " is-boss-stage" : "")
                      }
                      data-testid="rpg-diorama"
                    >
                      {/* Far scenic backdrop softened by tilt-shift depth-of-field */}
                      <div className="rpg-diorama-sky" aria-hidden="true">
                        <img
                          className="rpg-diorama-bg"
                          src={`./rpg/bg_ch${chapterTheme}.webp`}
                          alt=""
                          draggable={false}
                        />
                        <div className="rpg-diorama-horizon-mist" />
                      </div>

                      {/* True CSS 3D perspective pixel-tiled ground plane */}
                      <div className="rpg-diorama-floor-wrap" aria-hidden="true">
                        <div
                          className="rpg-diorama-floor-plane"
                          style={{ backgroundImage: `url("./rpg/floor_ch${chapterTheme}.png")` }}
                        />
                        <div className="rpg-diorama-floor-light" />
                      </div>

                      {/* Volumetric diagonal god rays */}
                      <div className="rpg-diorama-rays" aria-hidden="true" />

                      {/* Floating HD bokeh / firefly / ember particles */}
                      <div className="rpg-diorama-particles" aria-hidden="true">
                        <span className="rpg-bokeh p1" />
                        <span className="rpg-bokeh p2" />
                        <span className="rpg-bokeh p3" />
                        <span className="rpg-bokeh p4" />
                        <span className="rpg-bokeh p5" />
                        <span className="rpg-bokeh p6" />
                        <span className="rpg-bokeh p7" />
                        <span className="rpg-bokeh p8" />
                      </div>

                      {/* Top status strip inside diorama */}
                      <div className="rpg-diorama-topbar">
                        <div className="rpg-diorama-status">
                          <CampfireIcon size={14} />
                          <span>
                            {bossResult
                              ? playingBoss
                                ? `第 ${activeTurn?.round ?? 1} 回合激戰中…`
                                : bossResult.won
                                  ? "討伐勝利！"
                                  : "整裝再戰！"
                              : "100% 打字驅動：答對 1 字揮劍 1 次"}
                          </span>
                        </div>
                        {isBossFight ? (
                          <span className={"rpg-diorama-boss-tag" + (activeTurn?.bossEnraged ? " is-enraged" : "")}>
                            {activeTurn?.bossEnraged ? "👑 魔王戰 · 💢 狂暴" : "👑 魔王戰"}
                          </span>
                        ) : null}
                      </div>

                      {/* Focal Plane (zero blur): crisp pixel Hero vs Enemy / Giant Boss */}
                      <div className="rpg-diorama-actors">
                        <div
                          className={
                            "rpg-actor-unit is-hero" +
                            (heroAttacking ? " is-attacking" : "") +
                            (heroHurt ? " is-hurt" : "")
                          }
                        >
                          <HeroSprite
                            level={state.level}
                            weaponRarity={state.equipped.weapon?.rarity}
                            attacking={heroAttacking}
                          />
                          {heroHurt ? <SlashFxSprite key={`hslash-${turnIdx}`} /> : null}
                          {activeTurn && playingBoss && activeTurn.actor === "boss" && activeTurn.damage > 0 ? (
                            <span key={`hdmg-${turnIdx}`} className="rpg-float-dmg is-enemy-hit">
                              -{activeTurn.damage}
                            </span>
                          ) : null}
                          {activeTurn && playingBoss && activeTurn.heal > 0 ? (
                            <span key={`hheal-${turnIdx}`} className="rpg-float-dmg is-heal">
                              +{activeTurn.heal}
                            </span>
                          ) : null}
                        </div>

                        <div
                          className={
                            "rpg-actor-unit is-enemy" +
                            (isBossFight ? " is-boss" : "") +
                            (enemyAttacking ? " is-attacking-left" : "") +
                            (enemyHurt ? " is-hurt" : "")
                          }
                        >
                          <MonsterSprite
                            sprite={bossResult ? bossResult.bossSprite : state.enemy.sprite}
                            isBoss={isBossFight}
                          />
                          {enemyHurt ? <SlashFxSprite key={`eslash-${turnIdx}`} /> : null}
                          {activeTurn && playingBoss && activeTurn.actor === "hero" && activeTurn.damage > 0 ? (
                            <span
                              key={`edmg-${turnIdx}`}
                              className={"rpg-float-dmg" + (activeTurn.isCrit ? " is-crit" : "")}
                            >
                              {activeTurn.isCrit ? "暴擊 " : ""}-{activeTurn.damage}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Near-foreground tilt-shift blur lip & cinematic vignette */}
                      <div className="rpg-diorama-near-dof" aria-hidden="true" />
                      <div className="rpg-diorama-vignette" aria-hidden="true" />

                      {/* Bottom translucent JRPG corner HUD plates */}
                      <div className="rpg-diorama-hud">
                        <div className="rpg-hud-plate is-hero">
                          <div className="rpg-hud-name" data-testid="rpg-hero-name">
                            {heroTitleForLevel(state.level)} Lv.{state.level}
                          </div>
                          <div className="rpg-bar-track is-hp is-hud">
                            <div className={"rpg-bar-fill is-hero-hp" + heroHpStateClass} style={{ width: `${heroPct}%` }} />
                          </div>
                          <div className="rpg-hud-hp">
                            HP {heroHpShow}/{heroHpMax}
                            {heroShieldShow > 0 ? ` · 盾 ${heroShieldShow}` : ""}
                          </div>
                        </div>

                        <div className={"rpg-hud-plate is-enemy" + (isBossFight ? " is-boss" : "")}>
                          <div className="rpg-hud-name">
                            {isBossFight ? "👑 " : ""}
                            {bossResult ? bossResult.bossName : state.enemy.name}
                          </div>
                          <div className="rpg-bar-track is-hp is-hud">
                            <div className="rpg-bar-fill is-enemy-hp" style={{ width: `${enemyPct}%` }} />
                          </div>
                          <div className="rpg-hud-hp">
                            HP {enemyHpShow}/{enemyHpMax}
                            {activeTurn && activeTurn.bossDefDownTurns > 0 ? " · 破防" : ""}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Combat caption / controls */}
                {bossResult ? (
                  <div className="rpg-boss-caption">
                    <div className="rpg-boss-note">
                      {activeTurn ? activeTurn.note : `遭遇 ${bossResult.bossName}（${bossResult.bossTitle}）！`}
                    </div>
                    {playingBoss ? (
                      <div className="rpg-boss-ctrl-row">
                        <button
                          type="button"
                          className={"rpg-mini-btn" + (fastSpeed ? " is-on" : "")}
                          onClick={() => setFastSpeed((v) => !v)}
                        >
                          {fastSpeed ? "2× 加速中" : "1× 速度"}
                        </button>
                        <button type="button" className="rpg-mini-btn" onClick={skipBossAnim}>
                          略過動畫
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* Boss Challenge action */}
                {!bossResult ? (
                  <div className="rpg-stage-actions">
                    <button
                      type="button"
                      className={"rpg-primary-btn" + (state.bossReady ? " is-boss-ready" : "")}
                      data-testid="rpg-boss-btn"
                      disabled={!state.bossReady}
                      onClick={startBossChallenge}
                    >
                      {state.bossReady
                        ? `👑 挑戰守關魔王：${chDef.boss.name}`
                        : `再擊敗 ${Math.max(0, stMeta.requiredKills - state.stageKills)} 隻小怪推進關卡`}
                    </button>
                    <button
                      type="button"
                      className="rpg-ghost-btn"
                      onClick={props.onClose}
                    >
                      繼續練字揮劍
                    </button>
                  </div>
                ) : null}

                {/* Post-boss summary */}
                {bossAnimDone && bossResult ? (
                  <div
                    className={"rpg-result-card" + (bossResult.won ? " is-win" : " is-lose")}
                    data-testid="rpg-boss-result"
                  >
                    <div className="rpg-result-title">
                      {bossResult.won
                        ? `🏆 討伐成功！擊敗 ${bossResult.bossName}`
                        : `🛡️ 惜敗於 ${bossResult.bossName}（零懲罰）`}
                    </div>
                    {bossResult.won ? (
                      <p className="rpg-result-body">
                        獲得 +{bossResult.rewards.exp} EXP、+{bossResult.rewards.gold} 金幣、黃金寶箱 ×1
                        {bossResult.rewards.levelUps > 0 ? `，連升 ${bossResult.rewards.levelUps} 級！` : "！"}
                        已解鎖第 {state.chapter} 章。
                      </p>
                    ) : (
                      <ul className="rpg-tips-list">
                        {bossResult.tips.map((tip, idx) => (
                          <li key={idx}>{tip}</li>
                        ))}
                      </ul>
                    )}
                    <div className="rpg-result-actions">
                      <button type="button" className="rpg-primary-btn" onClick={closeBossSummary}>
                        {bossResult.won ? "前往下一章" : "繼續備戰"}
                      </button>
                      {!bossResult.won ? (
                        <button type="button" className="rpg-ghost-btn" onClick={() => { closeBossSummary(); setTab("gear"); }}>
                          前往開箱換裝
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Quick stats summary */}
              <div className="rpg-stat-grid">
                <div className="rpg-stat-chip"><span>生命</span><strong>{stats.hp}</strong></div>
                <div className="rpg-stat-chip"><span>攻擊</span><strong>{stats.atk}</strong></div>
                <div className="rpg-stat-chip"><span>防禦</span><strong>{stats.def}</strong></div>
                <div className="rpg-stat-chip"><span>暴擊</span><strong>{stats.critPct}%</strong></div>
                <div className="rpg-stat-chip"><span>累計揮劍</span><strong>{state.totalHits}</strong></div>
                <div className="rpg-stat-chip"><span>討伐魔王</span><strong>{state.bossClearedCount}</strong></div>
              </div>

              {/* Adventure logs */}
              <div className="rpg-logs-box">
                <div className="rpg-sub-head">
                  <span>冒險日誌</span>
                  <button
                    type="button"
                    className={"rpg-text-danger-btn" + (resetArm ? " is-armed" : "")}
                    data-testid="rpg-reset-btn"
                    onClick={handleResetClick}
                  >
                    {resetArm ? "確認重置冒險" : "重置冒險"}
                  </button>
                </div>
                <ul className="rpg-logs-list">
                  {state.logs.slice(0, 8).map((l) => (
                    <li key={l.id} className={`rpg-log-item is-${l.kind}`}>
                      {l.text}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          {tab === "gear" ? (
            <div className="rpg-section" data-testid="rpg-panel-gear">
              {/* Forge level card (Legend of Mushroom inspired) */}
              {(() => {
                const fCost = state.forgeLevel < MAX_FORGE_LV ? forgeUpgradeCost(state.forgeLevel) : null;
                const canForge = fCost != null && state.gold >= fCost;
                const mOdds = forgeChestOdds("mithril", state.forgeLevel);
                const gOdds = forgeChestOdds("gold", state.forgeLevel);
                const pct = (v: number): number => Math.round(v * 100);
                return (
                  <div className="rpg-forge-card" data-testid="rpg-forge-card">
                    <div className="rpg-forge-info">
                      <div className="rpg-forge-title">
                        <strong>🔥 鍛造爐 Lv.{state.forgeLevel} / {MAX_FORGE_LV}</strong>
                        <span className="rpg-forge-bonus">品質 +{(state.forgeLevel - 1) * 3}%</span>
                      </div>
                      <div className="rpg-forge-odds">
                        秘銀：紫 {pct(mOdds.epic)}% ／ 橘 {pct(mOdds.legendary)}% · 黃金：紫 {pct(gOdds.epic)}% ／ 橘 {pct(gOdds.legendary)}%
                      </div>
                    </div>
                    {fCost != null ? (
                      <button
                        type="button"
                        className="rpg-mini-btn is-on"
                        data-testid="rpg-forge-up"
                        disabled={!canForge}
                        onClick={handleUpgradeForge}
                      >
                        升級（{fCost}金）
                      </button>
                    ) : (
                      <span className="rpg-muted">已滿級</span>
                    )}
                  </div>
                );
              })()}

              {/* Chests row */}
              <div className="rpg-sub-head">
                <span>寶箱庫存</span>
                <span className="rpg-muted">背包 {state.inventory.length}/{MAX_INVENTORY}</span>
              </div>
              <div className="rpg-chest-grid">
                {CHEST_TIERS.map((tier) => {
                  const count = state.chests[tier] ?? 0;
                  return (
                    <button
                      key={tier}
                      type="button"
                      className={"rpg-chest-btn is-" + tier + (count > 0 ? " has-chest" : "")}
                      data-testid={`rpg-open-${tier}`}
                      disabled={count <= 0}
                      onClick={() => handleOpenChest(tier)}
                    >
                      <ChestIcon tier={tier} size={48} />
                      <span className="rpg-chest-name">{CHEST_META[tier].label}</span>
                      <span className="rpg-chest-count">×{count}</span>
                    </button>
                  );
                })}
              </div>

              {/* Loot reveal card */}
              {lootReveal ? (
                <div className={`rpg-loot-reveal rarity-${lootReveal.item.rarity}`} data-testid="rpg-loot-reveal">
                  <div className="rpg-loot-head">
                    <span className={`rpg-rarity-tag rarity-${lootReveal.item.rarity}`}>
                      {RARITY_META[lootReveal.item.rarity].label}
                    </span>
                    <strong>{lootReveal.item.name}</strong>
                    <span className="rpg-muted">
                      {SLOT_META[lootReveal.item.slot].label} · T{lootReveal.item.level}
                    </span>
                  </div>
                  <div className="rpg-loot-stats">
                    <span>{statUnitLabel(lootReveal.item)}</span>
                    <span className="rpg-muted">{formatAffixes(lootReveal.item)}</span>
                    <span className="rpg-muted">附贈 +{lootReveal.gold} 金幣 / +{lootReveal.dust} 粉塵</span>
                  </div>
                  {revealCmp ? (
                    <div className="rpg-loot-actions">
                      <span className={revealCmp.diff >= 0 ? "rpg-diff-up" : "rpg-diff-down"}>
                        戰力比較：{revealCmp.diff >= 0 ? `▲ +${revealCmp.diff}` : `▼ ${revealCmp.diff}`}
                      </span>
                      {state.inventory.some((i) => i.id === lootReveal.item.id) ? (
                        <button
                          type="button"
                          className="rpg-primary-btn is-sm"
                          data-testid="rpg-equip-revealed"
                          onClick={() => {
                            props.onEquipItem(lootReveal.item.id);
                            showMsg(`已裝備 ${lootReveal.item.name}！`);
                            setLootReveal(null);
                          }}
                        >
                          立刻裝備
                        </button>
                      ) : null}
                      <button type="button" className="rpg-mini-btn" onClick={() => setLootReveal(null)}>
                        收起
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Equipped 4 slots */}
              <div className="rpg-sub-head">
                <span>目前裝備</span>
                <span className="rpg-muted">強化上限 +{MAX_ENHANCE_LV}（100% 成功）</span>
              </div>
              <div className="rpg-equip-grid">
                {EQUIP_SLOTS.map((slot) => {
                  const item = state.equipped[slot];
                  const cost = item ? enhanceCost(item) : null;
                  const canEnhance =
                    item != null &&
                    item.enhanceLv < MAX_ENHANCE_LV &&
                    cost != null &&
                    state.gold >= cost.gold &&
                    state.dust >= cost.dust;
                  const rfCost = item && RARITY_META[item.rarity].affixCount > 0 ? reforgeCost(item) : null;
                  const canReforge =
                    rfCost != null && state.gold >= rfCost.gold && state.dust >= rfCost.dust;
                  return (
                    <div
                      key={slot}
                      className={"rpg-equip-card" + (item ? ` rarity-${item.rarity}` : " is-empty")}
                      data-testid={`rpg-slot-${slot}`}
                    >
                      <div className="rpg-equip-top">
                        <span className="rpg-equip-slot-label">
                          <EquipIcon slot={slot} size={16} />
                          {SLOT_META[slot].label}
                        </span>
                        {item ? (
                          <span className={`rpg-rarity-tag rarity-${item.rarity}`}>
                            {RARITY_META[item.rarity].label}
                          </span>
                        ) : null}
                      </div>
                      {item ? (
                        <>
                          <div className="rpg-equip-name">
                            {item.name}
                            {item.enhanceLv > 0 ? <span className="rpg-enh-lv"> +{item.enhanceLv}</span> : null}
                          </div>
                          <div className="rpg-equip-main-stat">{statUnitLabel(item)}</div>
                          <div className="rpg-equip-affix">{formatAffixes(item)}</div>
                          <div className="rpg-equip-actions">
                            {item.enhanceLv < MAX_ENHANCE_LV && cost ? (
                              <button
                                type="button"
                                className="rpg-mini-btn rpg-enh-btn"
                                data-testid={`rpg-enhance-${slot}`}
                                disabled={!canEnhance}
                                onClick={() => handleEnhance(slot)}
                              >
                                強化（{cost.gold}金 / {cost.dust}塵）
                              </button>
                            ) : (
                              <span className="rpg-muted">已強化滿級</span>
                            )}
                            {rfCost ? (
                              <button
                                type="button"
                                className="rpg-mini-btn rpg-enh-btn"
                                data-testid={`rpg-reforge-${slot}`}
                                disabled={!canReforge}
                                onClick={() => handleReforge(slot)}
                              >
                                重鑄詞綴（{rfCost.gold}金 / {rfCost.dust}塵）
                              </button>
                            ) : null}
                          </div>
                        </>
                      ) : (
                        <div className="rpg-empty-slot">尚未裝備（開啟寶箱取得）</div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Detailed hero stats */}
              <div className="rpg-detail-stats">
                <span>暴傷 {stats.critDmgPct}%</span>
                <span>吸血 {stats.lifesteal}%</span>
                <span>對王 +{stats.bossDmg}%</span>
                <span>金幣 +{stats.goldBonus}%</span>
                <span>經驗 +{stats.expBonus}%</span>
                <span>反傷 {stats.thorns}</span>
                <span>回血 {stats.regen}</span>
              </div>

              {/* Inventory */}
              <div className="rpg-sub-head">
                <span>裝備背包（{state.inventory.length}/{MAX_INVENTORY}）</span>
                <button
                  type="button"
                  className="rpg-mini-btn"
                  data-testid="rpg-salvage-bulk"
                  disabled={bulkUncommonCount === 0}
                  onClick={() => handleSalvageBulk("uncommon")}
                >
                  一鍵分解白／綠裝 ({bulkUncommonCount})
                </button>
              </div>
              {state.inventory.length === 0 ? (
                <p className="rpg-empty-msg">背包是空的，練字掉寶箱後打開就能獲得新裝備！</p>
              ) : (
                <div className="rpg-inv-list">
                  {state.inventory.map((item) => {
                    const cur = state.equipped[item.slot];
                    const diff = equipQuickScore(item) - (cur ? equipQuickScore(cur) : 0);
                    const salv = salvageReward(item);
                    return (
                      <div key={item.id} className={`rpg-inv-row rarity-${item.rarity}`}>
                        <div className="rpg-inv-info">
                          <div className="rpg-inv-title">
                            <span className={`rpg-rarity-tag rarity-${item.rarity}`}>
                              {RARITY_META[item.rarity].label}
                            </span>
                            <strong>
                              {item.name}
                              {item.enhanceLv > 0 ? ` +${item.enhanceLv}` : ""}
                            </strong>
                            <span className={diff >= 0 ? "rpg-diff-up" : "rpg-diff-down"}>
                              {diff >= 0 ? `▲+${diff}` : `▼${diff}`}
                            </span>
                          </div>
                          <div className="rpg-inv-sub">
                            {SLOT_META[item.slot].label} · {statUnitLabel(item)} · {formatAffixes(item)}
                          </div>
                        </div>
                        <div className="rpg-inv-actions">
                          <button
                            type="button"
                            className="rpg-mini-btn is-on"
                            onClick={() => {
                              props.onEquipItem(item.id);
                              showMsg(`已裝備 ${item.name}！`);
                            }}
                          >
                            裝備
                          </button>
                          <button
                            type="button"
                            className="rpg-mini-btn"
                            title={`分解可得 ${salv.dust} 粉塵與 ${salv.gold} 金幣`}
                            onClick={() => {
                              const r = props.onSalvageItem(item.id);
                              if (r.ok) showMsg(`分解獲得 +${r.dust} 粉塵 / +${r.gold} 金幣`);
                            }}
                          >
                            分解
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {tab === "skills" ? (
            <div className="rpg-section" data-testid="rpg-panel-skills">
              {/* Adventurer Training Hall (endless gold sink) */}
              <div className="rpg-sub-head">
                <span>冒險者訓練所</span>
                <span className="rpg-muted">永久能力提升</span>
              </div>
              <div className="rpg-training-grid" data-testid="rpg-training-grid">
                {TRAINING_STATS.map((stat) => {
                  const meta = TRAINING_META[stat];
                  const lv = state.training[stat] ?? 0;
                  const cost = trainingUpgradeCost(stat, lv);
                  const canTrain = state.gold >= cost;
                  return (
                    <div key={stat} className="rpg-training-card">
                      <div className="rpg-training-head">
                        <strong>{meta.label}</strong>
                        <span className="rpg-skill-lv">Lv.{lv}</span>
                      </div>
                      <div className="rpg-training-bonus">
                        {meta.unitLabel} +{lv * meta.perLv}{meta.unit}
                      </div>
                      <button
                        type="button"
                        className="rpg-mini-btn is-on"
                        data-testid={`rpg-train-${stat}`}
                        disabled={!canTrain}
                        onClick={() => handleTrainStat(stat)}
                      >
                        鍛鍊（{cost}金）
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="rpg-sub-head">
                <span>戰鬥技能槽（已裝 {state.equippedSkills.length} / {slotCap}）</span>
                <span className="rpg-muted">{state.level >= 10 ? "已解鎖全部 3 槽" : "Lv.10 解鎖第 3 槽"}</span>
              </div>
              <div className="rpg-skills-grid">
                {SKILLS.map((sk) => {
                  const lv = state.skillLevels[sk.id] ?? 0;
                  const unlocked = lv > 0;
                  const equipped = state.equippedSkills.includes(sk.id);
                  const gatedByHero = unlocked && lv < MAX_SKILL_LV && lv >= state.level;
                  const cost = unlocked && lv < MAX_SKILL_LV ? skillUpgradeCost(lv) : null;
                  const canUpgrade =
                    unlocked && lv < MAX_SKILL_LV && !gatedByHero && cost != null && state.gold >= cost;
                  return (
                    <div
                      key={sk.id}
                      className={
                        "rpg-skill-card" +
                        (unlocked ? "" : " is-locked") +
                        (equipped ? " is-equipped" : "")
                      }
                      data-testid={`rpg-skill-${sk.id}`}
                    >
                      <div className="rpg-skill-head">
                        <div>
                          <strong className="rpg-skill-name">{sk.name}</strong>
                          <span className="rpg-skill-cadence">{sk.cadenceLabel}</span>
                        </div>
                        <span className="rpg-skill-lv">
                          {unlocked ? `Lv.${lv}` : `Lv.${sk.unlockLv} 解鎖`}
                        </span>
                      </div>
                      <div className="rpg-skill-desc">
                        {unlocked ? skillDesc(sk.id, lv) : sk.shortDesc}
                      </div>
                      {unlocked ? (
                        <div className="rpg-skill-actions">
                          <button
                            type="button"
                            className={"rpg-mini-btn" + (equipped ? " is-on" : "")}
                            data-testid={`rpg-skill-toggle-${sk.id}`}
                            onClick={() => handleToggleSkill(sk.id)}
                          >
                            {equipped ? "已裝備（卸下）" : "裝備"}
                          </button>
                          {lv < MAX_SKILL_LV && cost != null ? (
                            <button
                              type="button"
                              className="rpg-mini-btn"
                              data-testid={`rpg-skill-up-${sk.id}`}
                              disabled={!canUpgrade}
                              onClick={() => handleUpgradeSkill(sk.id)}
                            >
                              {gatedByHero ? `需 Lv.${lv + 1}` : `升級（${cost}金）`}
                            </button>
                          ) : (
                            <span className="rpg-muted">滿級</span>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
