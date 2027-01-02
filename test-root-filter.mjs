// Run: node test-root-filter.mjs
import { build } from "esbuild";
import assert from "node:assert/strict";
import fs from "node:fs";

await build({
  entryPoints: ["src/rootFilterLogic.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/rootFilterLogic.mjs",
  logLevel: "error",
});

const F = await import("/tmp/rootFilterLogic.mjs");

// Parse ROOTS from src/rootData.ts to test against real dataset
const appSrc = fs.readFileSync("src/rootData.ts", "utf8");
const m = appSrc.match(/export const ROOTS: RootItem\[\] = (\[[\s\S]*?\]);/);
assert.ok(m, "must locate ROOTS in src/App.tsx");
const ROOTS = new Function("return " + m[1])();
assert.ok(ROOTS.length >= 150, "expected real ROOTS dataset");

// 1. ROOT_FILTER_CATS & filterRootsByCategory
const required = ["all", "硬背", "搖擺", "形", "音", "義", "數字"];
for (const cat of required) {
  assert.ok(F.ROOT_FILTER_CATS.includes(cat), `missing cat ${cat}`);
  const sub = F.filterRootsByCategory(ROOTS, cat);
  assert.ok(sub.length > 0, `category ${cat} must be non-empty`);
  if (cat === "all") {
    assert.equal(sub.length, ROOTS.length);
  } else {
    assert.ok(sub.every((r) => r.cat === cat), `all filtered items must match ${cat}`);
  }
}
assert.equal(F.rootFilterCatLabel("all"), "全部");
assert.equal(F.rootFilterCatLabel("硬背"), "硬背");

// 2. pickReverseChoices on small category still yields 4 distinct-key choices including target
{
  const smallCat = F.filterRootsByCategory(ROOTS, "硬背");
  assert.ok(smallCat.length > 0);
  for (const target of smallCat) {
    const choices = F.pickReverseChoices(target, ROOTS, 4);
    assert.equal(choices.length, 4, "must return 4 choices");
    assert.ok(
      choices.some((c) => c.key === target.key && c.glyph === target.glyph),
      "choices must include target",
    );
    const keys = new Set(choices.map((c) => c.key));
    assert.equal(keys.size, 4, "all 4 choices must have distinct keys");
  }
}

// 3. Tiny custom list with duplicate keys and `{ k, glyph }` shape
{
  const tiny = [
    { k: "a", glyph: "甲", cat: "硬背" },
    { k: "a", glyph: "乙", cat: "硬背" },
    { k: "b", glyph: "丙", cat: "形" },
    { k: "c", glyph: "丁", cat: "音" },
    { k: "d", glyph: "戊", cat: "義" },
  ];
  const choices = F.pickReverseChoices(tiny[0], tiny, 4);
  assert.equal(choices.length, 4);
  assert.ok(choices.includes(tiny[0]));
  assert.equal(new Set(choices.map((c) => c.k)).size, 4);
}

// 4. Issue 6C: 簡速 (24 items) & 易混 focus filter + confusableTipForRoot + preferConfusable
{
  assert.ok(F.ROOT_FILTER_CATS.includes("簡速"));
  assert.ok(F.ROOT_FILTER_CATS.includes("易混"));
  assert.equal(F.rootFilterCatLabel("簡速"), "簡速字根");
  assert.equal(F.rootFilterCatLabel("易混"), "易混淆");

  const jiansu = F.filterRootsByCategory(ROOTS, "簡速");
  assert.equal(jiansu.length, 24, `expected 24 簡速 roots, got ${jiansu.length}`);
  assert.ok(jiansu.every((r) => r.cat === "簡速"));

  const conf = F.filterRootsByCategory(ROOTS, "易混");
  assert.ok(conf.length >= 20, `expected >=20 confusable roots, got ${conf.length}`);
  for (const target of conf) {
    const tip = F.confusableTipForRoot(target.key, target.glyph);
    assert.ok(typeof tip === "string" && tip.length > 0, `expected confusable tip for ${target.key}:${target.glyph}`);
    const choices = F.pickReverseChoices(target, ROOTS, 4, Math.random, { preferConfusable: true });
    assert.equal(choices.length, 4);
    assert.ok(choices.some((c) => c.key === target.key && c.glyph === target.glyph));
    assert.equal(new Set(choices.map((c) => c.key)).size, 4);
  }
}

console.log("test-root-filter: ALL PASSED");
