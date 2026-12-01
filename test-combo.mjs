// Run: node test-combo.mjs (bundles src/comboLogic.ts with esbuild and verifies combo state machine)
import { build } from "esbuild";
import assert from "node:assert/strict";

await build({
  entryPoints: ["src/comboLogic.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/comboLogic.mjs",
  logLevel: "error",
});
const C = await import("/tmp/comboLogic.mjs");

// Constants
assert.equal(C.BEST_COMBO_KEY, "boshiamy-best-combo-v1");
assert.equal(C.COMBO_FX_KEY, "boshiamy-combo-fx-v1");
assert.equal(C.COMBO_WARM_THRESHOLD, 5);
assert.equal(C.COMBO_HOT_THRESHOLD, 15);
assert.equal(C.COMBO_FEVER_THRESHOLD, 30);

// Tier & feverProgress helpers
assert.equal(C.getComboTier(0), "idle");
assert.equal(C.getComboTier(4), "idle");
assert.equal(C.getComboTier(5), "warm");
assert.equal(C.getComboTier(14), "warm");
assert.equal(C.getComboTier(15), "hot");
assert.equal(C.getComboTier(29), "hot");
assert.equal(C.getComboTier(30), "fever");
assert.equal(C.getComboTier(99), "fever");

assert.equal(C.getFeverProgress(0), 0);
assert.equal(C.getFeverProgress(15), 0.5);
assert.equal(C.getFeverProgress(30), 1);
assert.equal(C.getFeverProgress(60), 1);

// 1 -> 5 -> 15 -> 30 -> 31 progression
let state = C.createComboState(0);
assert.deepEqual(state, {
  combo: 0,
  sessionMax: 0,
  bestCombo: 0,
  tier: "idle",
  feverProgress: 0,
});

for (let i = 1; i <= 31; i++) {
  const res = C.applyComboHit(state, true);
  state = res.state;
  assert.equal(state.combo, i);
  assert.equal(state.sessionMax, i);
  assert.equal(state.bestCombo, i);
  assert.equal(res.isNewBest, true);
  assert.equal(res.broken, false);
  assert.equal(res.prevCombo, i - 1);

  if (i === 1) {
    assert.equal(state.tier, "idle");
    assert.equal(res.enteredFever, false);
    assert.equal(res.milestone, null);
  }
  if (i === 5) {
    assert.equal(state.tier, "warm");
    assert.equal(res.enteredFever, false);
    assert.equal(res.milestone, null);
  }
  if (i === 10) {
    assert.equal(res.milestone, 10);
  }
  if (i === 15) {
    assert.equal(state.tier, "hot");
    assert.equal(res.enteredFever, false);
  }
  if (i === 20) {
    assert.equal(res.milestone, 20);
  }
  if (i === 30) {
    assert.equal(state.tier, "fever");
    assert.equal(res.enteredFever, true);
    assert.equal(res.milestone, 30);
    assert.equal(state.feverProgress, 1);
  }
  if (i === 31) {
    assert.equal(state.tier, "fever");
    assert.equal(res.enteredFever, false);
    assert.equal(res.milestone, null);
    assert.equal(state.feverProgress, 1);
  }
}

// Higher milestones (50, 75, 100)
assert.equal(C.getComboMilestone(49), null);
assert.equal(C.getComboMilestone(50), 50);
assert.equal(C.getComboMilestone(60), null);
assert.equal(C.getComboMilestone(75), 75);
assert.equal(C.getComboMilestone(100), 100);

// Break at combo = 3 -> broken: false
let s3 = C.createComboState(0);
for (let i = 0; i < 3; i++) s3 = C.applyComboHit(s3, true).state;
const missAt3 = C.applyComboHit(s3, false);
assert.equal(missAt3.state.combo, 0);
assert.equal(missAt3.state.tier, "idle");
assert.equal(missAt3.state.feverProgress, 0);
assert.equal(missAt3.broken, false);
assert.equal(missAt3.prevCombo, 3);
assert.equal(missAt3.state.sessionMax, 3);
assert.equal(missAt3.state.bestCombo, 3);

// Break at combo = 10 -> broken: true, prevCombo: 10, sessionMax & bestCombo preserved
let s10 = C.createComboState(0);
for (let i = 0; i < 10; i++) s10 = C.applyComboHit(s10, true).state;
const missAt10 = C.applyComboHit(s10, false);
assert.equal(missAt10.state.combo, 0);
assert.equal(missAt10.state.tier, "idle");
assert.equal(missAt10.state.feverProgress, 0);
assert.equal(missAt10.broken, true);
assert.equal(missAt10.prevCombo, 10);
assert.equal(missAt10.state.sessionMax, 10);
assert.equal(missAt10.state.bestCombo, 10);

// resetCurrentCombo preserves bestCombo by default
const afterReset = C.resetCurrentCombo(state);
assert.equal(afterReset.combo, 0);
assert.equal(afterReset.tier, "idle");
assert.equal(afterReset.feverProgress, 0);
assert.equal(afterReset.bestCombo, 31);
assert.equal(afterReset.sessionMax, 31);

// resetCurrentCombo with clearBest = true clears bestCombo & sessionMax
const afterClear = C.resetCurrentCombo(state, true);
assert.equal(afterClear.combo, 0);
assert.equal(afterClear.bestCombo, 0);
assert.equal(afterClear.sessionMax, 0);

console.log("ALL OK");
