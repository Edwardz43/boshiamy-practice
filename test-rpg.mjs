// Run: node test-rpg.mjs (bundles src/rpgLogic.ts & src/historyLogic.ts with esbuild)
import { build } from "esbuild";
import assert from "node:assert/strict";

await build({
  entryPoints: ["src/rpgLogic.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/rpgLogic.mjs",
  logLevel: "error",
});
await build({
  entryPoints: ["src/historyLogic.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/historyLogicForRpg.mjs",
  logLevel: "error",
});

const R = await import("/tmp/rpgLogic.mjs");
const H = await import("/tmp/historyLogicForRpg.mjs");

// 1) Initial state invariants
{
  const s = R.createInitialRpgState(12345);
  assert.equal(s.level, 1);
  assert.equal(s.chapter, 1);
  assert.equal(s.stage, 1);
  assert.equal(s.bossReady, false);
  assert.equal(s.equipped.weapon?.name, "見習鐵劍");
  assert.deepEqual(s.equippedSkills, ["flame_slash"]);
  assert.equal(R.expToNextLevel(1), 46);
  const st = R.computeHeroStats(s);
  assert.equal(st.hp, 100);
  assert.equal(st.atk, 18); // 14 base + 4 starter weapon
  assert.equal(st.critPct, 8);
}

// 2) Typing hits deal damage, kill mobs, level up, unlock skill, and reach boss door
{
  let s = R.createInitialRpgState(777);
  let sawKill = false;
  let sawStageAdv = false;
  let sawBossDoor = false;
  let sawSkillProc = false;
  for (let i = 0; i < 120 && !s.bossReady; i++) {
    const res = R.applyTypingHit(s, { mode: i % 3 === 0 ? "short" : "chars", comboTier: i > 20 ? "fever" : "idle" });
    s = res.state;
    if (res.event.killed) sawKill = true;
    if (res.event.stageAdvanced) sawStageAdv = true;
    if (res.event.enteredBossDoor) sawBossDoor = true;
    if (res.event.skillTriggered === "flame_slash") sawSkillProc = true;
  }
  assert.ok(sawKill, "should kill mobs via typing");
  assert.ok(sawStageAdv, "should advance stages");
  assert.ok(sawBossDoor && s.bossReady && s.stage === 5, "should stop at boss door");
  assert.ok(sawSkillProc, "flame_slash should proc on cadence");
  assert.ok(s.level >= 2, "should level up within Ch.1");
  assert.ok((s.skillLevels.double_strike ?? 0) >= 1, "Lv.2 should unlock double_strike");
  assert.ok(s.chests.mithril >= 1, "arriving at boss door grants mithril chest");

  // Continuing to type at boss door still farms elites without losing rewards
  const prevHits = s.totalHits;
  const prevExp = s.exp + s.level * 1000;
  const after = R.applyTypingHit(s, { mode: "chars", comboTier: "hot" });
  assert.equal(after.state.totalHits, prevHits + 1);
  assert.ok(after.state.exp + after.state.level * 1000 > prevExp);
  assert.equal(after.state.bossReady, true, "must remain at boss door until challenged");
}

// 3) Weak graduation triggers holy slash & guaranteed mithril chest
{
  const s = R.createInitialRpgState(99);
  const res = R.applyTypingHit(s, { mode: "chars", weakGraduated: true });
  assert.equal(res.event.weakHolySlash, true);
  assert.equal(res.event.weakChest, true);
  assert.equal(res.state.chests.mithril, s.chests.mithril + 1);
  assert.ok(res.event.damage >= R.computeHeroStats(s).atk * 2.5);
}

// 4) Daily challenge gold chest once per date
{
  const s = R.createInitialRpgState(11);
  const r1 = R.grantDailyRewardChest(s, "2026-12-23");
  assert.equal(r1.granted, true);
  assert.equal(r1.state.chests.gold, 1);
  const r2 = R.grantDailyRewardChest(r1.state, "2026-12-23");
  assert.equal(r2.granted, false);
  assert.equal(r2.state.chests.gold, 1);
  const r3 = R.grantDailyRewardChest(r2.state, "2026-12-24");
  assert.equal(r3.granted, true);
  assert.equal(r3.state.chests.gold, 2);
}

// 5) Fever gives higher EXP multiplier than idle
{
  const base = R.createInitialRpgState(55);
  const idle = R.applyTypingHit(base, { mode: "roots", comboTier: "idle" });
  const fever = R.applyTypingHit(base, { mode: "roots", comboTier: "fever" });
  assert.ok(fever.event.expGained > idle.event.expGained, "fever EXP must exceed idle EXP");
}

// 6) Chest tiers respect rarity floors & 24-slot inventory cap
{
  let s = R.createInitialRpgState(2026);
  s.chests = { wood: 5, mithril: 10, gold: 10 };
  for (let i = 0; i < 10; i++) {
    const r = R.openChest(s, "mithril");
    assert.equal(r.ok, true);
    assert.ok(R.RARITY_META[r.item.rarity].rank >= 1, "mithril must be >= uncommon");
    s = r.state;
  }
  for (let i = 0; i < 10; i++) {
    const r = R.openChest(s, "gold");
    assert.equal(r.ok, true);
    assert.ok(R.RARITY_META[r.item.rarity].rank >= 2, "gold must be >= rare");
    s = r.state;
  }
  for (let i = 0; i < 4; i++) {
    const r = R.openChest(s, "wood");
    assert.equal(r.ok, true);
    s = r.state;
  }
  assert.equal(s.inventory.length, R.MAX_INVENTORY);
  const overflow = R.openChest(s, "wood");
  assert.equal(overflow.ok, false);
  assert.equal(overflow.state.chests.wood, 1, "failed open must not consume chest");

  // Equip, enhance, salvage single & bulk
  const firstId = s.inventory[0].id;
  const eqSlot = s.inventory[0].slot;
  s = R.equipItem(s, firstId);
  assert.equal(s.equipped[eqSlot]?.id, firstId);

  s.gold += 500;
  s.dust += 500;
  const beforePow = R.effectiveEquipPower(s.equipped[eqSlot]);
  const enh = R.enhanceEquipped(s, eqSlot);
  assert.equal(enh.ok, true);
  assert.ok(R.effectiveEquipPower(enh.state.equipped[eqSlot]) > beforePow);
  s = enh.state;

  const invBefore = s.inventory.length;
  const salv1 = R.salvageItem(s, s.inventory[0].id);
  assert.equal(salv1.ok, true);
  assert.equal(salv1.state.inventory.length, invBefore - 1);

  const bulk = R.salvageBulk(salv1.state, "uncommon");
  assert.ok(bulk.state.inventory.every((i) => R.RARITY_META[i.rarity].rank > 1));
}

// 7) Skill slot cap (2 until Lv.10, 3 at Lv.10+) and upgrade
{
  let s = R.createInitialRpgState(33);
  s.level = 9;
  s.skillLevels = { flame_slash: 1, double_strike: 1, holy_heal: 1 };
  s.equippedSkills = ["flame_slash", "double_strike"];
  const blocked = R.toggleEquipSkill(s, "holy_heal");
  assert.equal(blocked.ok, false);

  s.level = 10;
  const allowed = R.toggleEquipSkill(s, "holy_heal");
  assert.equal(allowed.ok, true);
  assert.equal(allowed.state.equippedSkills.length, 3);

  s = allowed.state;
  s.gold = 200;
  const up = R.upgradeSkill(s, "flame_slash");
  assert.equal(up.ok, true);
  assert.equal(up.state.skillLevels.flame_slash, 2);
}

// 8) Boss battle loss (zero penalty + tips) & win (chapter advance + endless abyss)
{
  // Weak hero vs Ch.5 boss should lose cleanly with zero penalty
  let weak = R.createInitialRpgState(44);
  weak.chapter = 5;
  weak.stage = 5;
  weak.bossReady = true;
  const loseRes = R.simulateBossBattle(weak, "auto");
  assert.equal(loseRes.result.won, false);
  assert.equal(loseRes.state.bossReady, true);
  assert.equal(loseRes.state.chapter, 5);
  assert.equal(loseRes.state.gold, weak.gold);
  assert.ok(loseRes.result.tips.length > 0);

  // Strong hero vs Ch.5 boss wins and enters Endless Abyss (Ch.6)
  let strong = R.createInitialRpgState(44);
  strong.level = 30;
  strong.chapter = 5;
  strong.stage = 5;
  strong.bossReady = true;
  strong.equipped.weapon = {
    id: "eq_w",
    slot: "weapon",
    name: "神諭雙手刃",
    rarity: "legendary",
    level: 30,
    basePower: 160,
    enhanceLv: 10,
    affixes: [{ type: "bossDmg", value: 40 }, { type: "lifesteal", value: 12 }],
  };
  strong.equipped.armor = {
    id: "eq_a",
    slot: "armor",
    name: "永恆聖袍",
    rarity: "legendary",
    level: 30,
    basePower: 900,
    enhanceLv: 10,
    affixes: [{ type: "thorns", value: 25 }],
  };
  strong.skillLevels = { flame_slash: 5, holy_heal: 5, meteor: 5 };
  strong.equippedSkills = ["flame_slash", "holy_heal", "meteor"];
  const winRes = R.simulateBossBattle(strong, "auto");
  assert.equal(winRes.result.won, true);
  assert.equal(winRes.state.chapter, 6);
  assert.equal(winRes.state.stage, 1);
  assert.equal(winRes.state.bossReady, false);
  assert.equal(winRes.state.bossClearedCount, 1);
  assert.equal(winRes.result.rewards.chest, "gold");
  assert.match(R.getChapterDef(6).name, /無盡深淵/);
}

// 9) Prototype pollution safety & BackupFile idempotent sync compatibility
{
  const polluted = JSON.parse(
    '{"level":5,"chapter":2,"stage":3,"__proto__":{"polluted":true},"skillLevels":{"__proto__":99,"flame_slash":3,"bad_skill":5},"chests":{"wood":2,"mithril":-5,"gold":1}}',
  );
  const clean = R.sanitizeRpgState(polluted);
  assert.equal(({}).polluted, undefined);
  assert.equal(clean.skillLevels.flame_slash, 3);
  assert.equal(clean.skillLevels.bad_skill, undefined);
  assert.equal(clean.chests.mithril, 0);

  // Old backup without rpg still parses cleanly
  const oldBackup = H.makeBackup({
    stats: H.emptyStats(),
    history: H.emptyHistory(),
    settings: { autoNext: false },
  });
  const parsedOld = H.parseBackup(JSON.stringify(oldBackup));
  assert.equal(parsedOld.ok, true);
  assert.equal(parsedOld.data.rpg, undefined);

  // New backup with rpg syncs idempotently (no double-counting)
  const devA = R.createInitialRpgState(1);
  let devB = R.createInitialRpgState(2);
  for (let i = 0; i < 10; i++) devB = R.applyTypingHit(devB, { mode: "chars" }).state;
  const bkB = H.makeBackup({
    stats: H.emptyStats(),
    history: H.emptyHistory(),
    settings: { autoNext: true, rpgCapsule: false },
    rpg: devB,
  });
  const parsedB = H.parseBackup(JSON.stringify(bkB));
  assert.equal(parsedB.ok, true);
  assert.equal(parsedB.data.settings.rpgCapsule, false);
  const sync1 = H.applyBackup(
    { stats: H.emptyStats(), history: H.emptyHistory(), settings: { autoNext: false }, rpg: devA },
    parsedB.data,
    "sync",
  );
  const sync2 = H.applyBackup(
    { stats: H.emptyStats(), history: H.emptyHistory(), settings: { autoNext: false }, rpg: sync1.rpg },
    parsedB.data,
    "sync",
  );
  assert.equal(sync1.rpg.totalHits, devB.totalHits);
  assert.equal(sync2.rpg.gold, sync1.rpg.gold, "repeated sync must not duplicate gold");
  assert.equal(sync2.rpg.chests.wood, sync1.rpg.chests.wood, "repeated sync must not duplicate chests");
}

console.log("RPG LOGIC TESTS PASSED");
